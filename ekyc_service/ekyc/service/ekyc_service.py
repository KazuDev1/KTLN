import yolov5
from blueprint import WEIGHTS_DIR

import ekyc.utils.utils as utils
import cv2 as cv
import re
import torch
import numpy as np
import ultralytics

from PIL import Image
from facenet_pytorch import MTCNN
from ekyc.service.face_check_service.face_matching_service import FaceVerifier
from vietocr.tool.config import Cfg
from vietocr.tool.predictor import Predictor
from ekyc.common.functions import get_image, enhance_image_for_ocr, enhance_image_adaptive
from ekyc.common.qr_decoder import QRDecoder
from ekyc.common.card_config import (
    NEW_FRONT_CONTENT_CLASSES,
    NEW_BACK_CONTENT_CLASSES,
    OLD_FRONT_CONTENT_CLASSES,
    OLD_BACK_CONTENT_CLASSES,
    FIELD_ENHANCEMENT_MAP,
    OCR_SKIP_FIELDS,
    FRONT_RESPONSE_FIELDS,
    BACK_RESPONSE_FIELDS,
)
from ekyc.service.face_check_service.face_orientation import FaceOrientationDetector

import gc
import threading
import os
import logging

logger = logging.getLogger(__name__)


class YOLOv5Wrapper:
    def __init__(self, ultralytics_model, conf=0.25):
        self.model = ultralytics_model
        self.conf = conf

    def __call__(self, img, *args, **kwargs):
        results = self.model(img, conf=self.conf, verbose=False)
        class MockResult:
            def __init__(self, pred_tensor):
                self.pred = [pred_tensor]
        pred_tensor = results[0].boxes.data
        return MockResult(pred_tensor)


def load_yolo_model(model_path, device, default_conf=0.25):
    try:
        model = yolov5.load(model_path, device=device)
        model.conf = default_conf
        logger.info(f"Loaded {model_path} as YOLOv5 model.")
        return model
    except Exception as e:
        logger.info(f"Failed to load {model_path} as YOLOv5, trying Ultralytics. Error: {e}")
        try:
            model = ultralytics.YOLO(model_path)
            wrapper = YOLOv5Wrapper(model, conf=default_conf)
            logger.info(f"Loaded {model_path} as Ultralytics YOLO model (wrapped).")
            return wrapper
        except Exception as e2:
            logger.error(f"Failed to load {model_path} with both YOLOv5 and Ultralytics. Error: {e2}")
            raise e2


class EKYCResource:
    """
    Singleton-like resource manager to load models once and share across requests.
    Supports both old and new Vietnamese CCCD formats.
    """
    _instance = None
    _lock = threading.Lock()

    def __new__(cls, *args, **kwargs):
        if not cls._instance:
            with cls._lock:
                if not cls._instance:
                    cls._instance = super(EKYCResource, cls).__new__(cls)
                    cls._instance._initialized = False
        return cls._instance

    def __init__(self):
        if self._initialized:
            return

        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        logger.info(f"Initializing EKYC resources on {self.device}...")

        # Thread locks for shared models
        self.lock = threading.Lock()

        # =====================================================================
        # Face Detector: YuNet (preferred) or MTCNN fallback
        # =====================================================================
        yunet_path = str(WEIGHTS_DIR / "face_detection_yunet_2023mar.onnx")
        if os.path.exists(yunet_path):
            logger.info("Using YuNet face detector")
            self.detector = cv.FaceDetectorYN.create(yunet_path, "", (320, 320))
            self.use_yunet = True
        else:
            logger.info("YuNet weights not found, using MTCNN fallback")
            self.detector = MTCNN(device=self.device)
            self.use_yunet = False

        # =====================================================================
        # Face Verifier: ONNX INT8 (preferred) or PyTorch fallback
        # =====================================================================
        vgg_onnx_path = str(WEIGHTS_DIR / "vggface2_int8.onnx")
        if not os.path.exists(vgg_onnx_path):
            vgg_onnx_path = None

        self.verifier = FaceVerifier(
            device=self.device,
            detector=self.detector if not self.use_yunet else None,
            lock=self.lock,
            onnx_path=vgg_onnx_path
        )
        self.orientation_detector = FaceOrientationDetector()

        # =====================================================================
        # Confidence thresholds
        # =====================================================================
        self.CONF_CONTENT_THRESHOLD = 0.75
        self.CONF_CORNER_THRESHOLD = 0.6

        # =====================================================================
        # YOLO Models - Corner Detection (Front)
        # =====================================================================
        corner_front_path = str(WEIGHTS_DIR / "new_corner_front.pt")
        if not os.path.exists(corner_front_path):
            corner_front_path = str(WEIGHTS_DIR / "corner.pt")
        if os.path.exists(corner_front_path):
            logger.info(f"Loading corner front model: {corner_front_path}")
            self.CORNER_FRONT = load_yolo_model(corner_front_path, device=self.device, default_conf=self.CONF_CORNER_THRESHOLD)
        else:
            logger.warning("No corner front model found!")
            self.CORNER_FRONT = None

        # =====================================================================
        # YOLO Models - Corner Detection (Back)
        # =====================================================================
        corner_back_path = str(WEIGHTS_DIR / "new_corner_back.pt")
        if not os.path.exists(corner_back_path):
            corner_back_path = str(WEIGHTS_DIR / "corner_back.pt")
        if os.path.exists(corner_back_path):
            logger.info(f"Loading corner back model: {corner_back_path}")
            self.CORNER_BACK = load_yolo_model(corner_back_path, device=self.device, default_conf=self.CONF_CORNER_THRESHOLD)
        else:
            logger.warning("No corner back model found!")
            self.CORNER_BACK = None

        # =====================================================================
        # YOLO Models - Content Detection (Front) - NEW CCCD with more fields
        # =====================================================================
        content_front_path = str(WEIGHTS_DIR / "new_content_front.pt")
        if not os.path.exists(content_front_path):
            content_front_path = str(WEIGHTS_DIR / "content.pt")
        if os.path.exists(content_front_path):
            logger.info(f"Loading content front model: {content_front_path}")
            self.CONTENT_FRONT = load_yolo_model(content_front_path, device=self.device, default_conf=self.CONF_CONTENT_THRESHOLD)
        else:
            logger.warning("No content front model found!")
            self.CONTENT_FRONT = None

        # =====================================================================
        # YOLO Models - Content Detection (Back) - NEW CCCD with more fields
        # =====================================================================
        content_back_path = str(WEIGHTS_DIR / "new_content_back.pt")
        if not os.path.exists(content_back_path):
            content_back_path = str(WEIGHTS_DIR / "content_back.pt")
            if not os.path.exists(content_back_path):
                content_back_path = str(WEIGHTS_DIR / "new_content_back.pt")
        if os.path.exists(content_back_path):
            logger.info(f"Loading content back model: {content_back_path}")
            self.CONTENT_BACK = load_yolo_model(content_back_path, device=self.device, default_conf=self.CONF_CONTENT_THRESHOLD)
        else:
            logger.warning("No content back model found!")
            self.CONTENT_BACK = None

        # =====================================================================
        # VietOCR - Vietnamese text recognition
        # =====================================================================
        config = Cfg.load_config_from_name('vgg_transformer')
        config['cnn']['pretrained'] = False
        config['device'] = str(self.device)
        config['predictor']['beamsearch'] = False
        self.ocr_detector = Predictor(config)

        # =====================================================================
        # QR Code Decoder
        # =====================================================================
        self.qr_decoder = QRDecoder()

        # =====================================================================
        # Determine card version based on available models
        # =====================================================================
        self._detect_new_card_models()

        self._initialized = True
        logger.info("EKYC resources initialized successfully.")

    def _detect_new_card_models(self):
        """Check if new CCCD-specific models are available."""
        new_front = os.path.exists(str(WEIGHTS_DIR / "new_content_front.pt"))
        new_back = os.path.exists(str(WEIGHTS_DIR / "new_content_back.pt"))
        self.has_new_card_models = new_front or new_back
        if self.has_new_card_models:
            logger.info("New CCCD 2024+ models detected.")
        else:
            logger.info("Using legacy CCCD models (compatible mode).")


class EKYCService:
    """
    Main eKYC service supporting both old and new Vietnamese CCCD.
    
    New CCCD (2024+) front fields:
        id_number, full_name, dob, gender, nationality,
        place_of_origin, place_of_residence, expiry_date, portrait, card_type
    
    New CCCD (2024+) back fields:
        personal_identification, issue_date, issuing_authority, expiry_date,
        mrz, qr_code, fingerprint_left, fingerprint_right
    """

    def __init__(self):
        self.res = EKYCResource()
        logger.info("EKYCService initialized.")

    def _cleanup(self):
        """Force garbage collection to free memory."""
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    # =========================================================================
    # Corner Detection & Perspective Transform
    # =========================================================================
    def detect_corner_front(self, image_path):
        """Detect 4 corners of front ID card and apply perspective transform."""
        if self.res.CORNER_FRONT is None:
            raise ValueError("Corner front model not loaded.")

        img = Image.open(image_path).convert("RGB")
        corner_preds = self.res.CORNER_FRONT(image_path).pred[0]

        if corner_preds is None or corner_preds.size(0) < 4:
            raise ValueError("Không phát hiện đủ 4 góc mặt trước CCCD.")

        corner_boxes = corner_preds[:, :4].tolist()
        corner_classes = corner_preds[:, 5].tolist()
        ordered_boxes = utils.class_Order(corner_boxes, corner_classes)
        center_points = list(map(utils.get_center_point, ordered_boxes))

        aligned = utils.four_point_transform(img, np.asarray(center_points))
        return Image.fromarray(aligned)

    def detect_corner_back(self, image_path):
        """Detect 4 corners of back ID card and apply perspective transform."""
        if self.res.CORNER_BACK is None:
            raise ValueError("Corner back model not loaded.")

        img = Image.open(image_path).convert("RGB")
        corner_preds = self.res.CORNER_BACK(image_path).pred[0]

        if corner_preds is None or corner_preds.size(0) < 4:
            raise ValueError("Không phát hiện đủ 4 góc mặt sau CCCD.")

        corner_boxes = corner_preds[:, :4].tolist()
        corner_classes = corner_preds[:, 5].tolist()
        ordered_boxes = utils.class_Order(corner_boxes, corner_classes)
        center_points = list(map(utils.get_center_point, ordered_boxes))

        # Adjust bottom corners slightly for better alignment
        c2, c3 = center_points[2], center_points[3]
        center_points = [
            center_points[0], center_points[1],
            (c2[0], c2[1] + 30), (c3[0], c3[1] + 30)
        ]

        aligned = utils.four_point_transform(img, np.asarray(center_points))
        return Image.fromarray(aligned)

    # =========================================================================
    # OCR Processing - Front Side (NEW CCCD with expanded fields)
    # =========================================================================
    def process_ocr(self, image_path):
        """
        Process OCR on front side of CCCD.
        Supports both old and new CCCD formats.
        
        New CCCD returns: id_number, full_name, dob, gender, nationality,
                          place_of_origin, place_of_residence, expiry_date
        """
        try:
            aligned_img = self.detect_corner_front(image_path)
            content_preds = self.res.CONTENT_FRONT(aligned_img).pred[0]

            if content_preds is None or content_preds.size(0) == 0:
                return {"success": False, "error": "Không phát hiện nội dung mặt trước."}

            content_boxes = content_preds[:, :4].tolist()
            content_classes = content_preds[:, 5].tolist()
            content_confs = content_preds[:, 4].tolist()

            # Apply NMS
            boxes, classes = utils.non_max_suppression_fast(
                np.array(content_boxes), content_classes, 0.7
            )
            boxes = utils.class_Order(boxes, classes)

            # Determine card version based on number of detected classes
            is_new_card = self._is_new_card_front(classes)
            class_map = NEW_FRONT_CONTENT_CLASSES if is_new_card else OLD_FRONT_CONTENT_CLASSES

            # OCR each detected field
            aligned_np = np.array(aligned_img)
            result = {}
            fields_text = []

            for i, (box, cls_id) in enumerate(zip(boxes, sorted(classes))):
                field_name = class_map.get(int(cls_id), f"unknown_{int(cls_id)}")

                # Skip non-OCR fields (portrait, etc.)
                if field_name in OCR_SKIP_FIELDS:
                    continue

                left, top, right, bottom = map(int, box)

                # Extend right boundary for address fields
                enhancement_type = FIELD_ENHANCEMENT_MAP.get(field_name, 'general')
                if enhancement_type == 'address':
                    right += 100

                crop = aligned_np[top:bottom, left:right]
                if crop.size == 0:
                    continue

                # Apply field-specific enhancement
                crop_enhanced = enhance_image_adaptive(crop, field_type=enhancement_type)
                text = self.res.ocr_detector.predict(Image.fromarray(crop_enhanced))
                result[field_name] = text.strip()
                fields_text.append(text.strip())

            # Handle multi-line place_of_residence
            if 'place_of_residence_2' in result and 'place_of_residence' in result:
                result['place_of_residence'] = (
                    result['place_of_residence'] + ", " + result['place_of_residence_2']
                )
                del result['place_of_residence_2']

            # Post-process fields
            result = self._postprocess_front(result)

            return {
                "success": True,
                "card_type": "new_cccd" if is_new_card else "old_cccd",
                "data": result
            }

        except Exception as e:
            logger.error(f"Error in process_ocr (front): {e}", exc_info=True)
            return {"success": False, "error": str(e)}
        finally:
            self._cleanup()

    # =========================================================================
    # OCR Processing - Back Side (NEW CCCD with expanded fields)
    # =========================================================================
    def process_ocr_back(self, image_path):
        """
        Process OCR on back side of CCCD.
        
        New CCCD returns: personal_identification, issue_date, issuing_authority,
                          expiry_date, qr_data (decoded), mrz_text
        """
        try:
            aligned_img = self.detect_corner_back(image_path)
            content_preds = self.res.CONTENT_BACK(aligned_img).pred[0]

            if content_preds is None or content_preds.size(0) == 0:
                return {"success": False, "error": "Không phát hiện nội dung mặt sau."}

            content_boxes = content_preds[:, :4].tolist()
            content_classes = content_preds[:, 5].tolist()

            boxes, classes = utils.non_max_suppression_fast(
                np.array(content_boxes), content_classes, 0.7
            )
            boxes = utils.class_Order(boxes, classes)

            is_new_card = self._is_new_card_back(classes)
            class_map = NEW_BACK_CONTENT_CLASSES if is_new_card else OLD_BACK_CONTENT_CLASSES

            aligned_np = np.array(aligned_img)
            result = {}

            for i, (box, cls_id) in enumerate(zip(boxes, sorted(classes))):
                field_name = class_map.get(int(cls_id), f"unknown_{int(cls_id)}")

                left, top, right, bottom = map(int, box)
                crop = aligned_np[top:bottom, left:right]
                if crop.size == 0:
                    continue

                # Handle QR code separately
                if field_name == 'qr_code':
                    qr_result = self.res.qr_decoder.decode(crop)
                    if qr_result:
                        result['qr_data'] = qr_result
                    continue

                # Skip non-OCR fields
                if field_name in OCR_SKIP_FIELDS:
                    continue

                # Handle MRZ separately (no Vietnamese OCR needed)
                if field_name == 'mrz':
                    crop_gray = cv.cvtColor(crop, cv.COLOR_RGB2GRAY) if len(crop.shape) == 3 else crop
                    _, crop_bin = cv.threshold(crop_gray, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU)
                    crop_enhanced = cv.cvtColor(crop_bin, cv.COLOR_GRAY2RGB)
                    text = self.res.ocr_detector.predict(Image.fromarray(crop_enhanced))
                    result['mrz'] = text.strip()
                    continue

                # Apply field-specific enhancement
                enhancement_type = FIELD_ENHANCEMENT_MAP.get(field_name, 'general')
                if enhancement_type == 'address':
                    right += 80

                crop = aligned_np[top:bottom, left:right]
                crop_enhanced = enhance_image_adaptive(crop, field_type=enhancement_type)
                text = self.res.ocr_detector.predict(Image.fromarray(crop_enhanced))
                result[field_name] = text.strip()

            # Handle multi-line address
            if 'address_line_1' in result and 'address_line_2' in result:
                result['address'] = result['address_line_1'] + ", " + result['address_line_2']
                del result['address_line_1']
                del result['address_line_2']
            elif 'address_line_1' in result:
                result['address'] = result['address_line_1']
                del result['address_line_1']

            result = self._postprocess_back(result)

            return {
                "success": True,
                "card_type": "new_cccd" if is_new_card else "old_cccd",
                "data": result
            }

        except Exception as e:
            logger.error(f"Error in process_ocr_back: {e}", exc_info=True)
            return {"success": False, "error": str(e)}
        finally:
            self._cleanup()

    # =========================================================================
    # QR Code Decoding (standalone endpoint)
    # =========================================================================
    def process_qr_decode(self, image_path):
        """Decode QR code from an image (can be full card or cropped QR region)."""
        try:
            img = get_image(image_path)
            result = self.res.qr_decoder.decode(img)
            if result:
                return {"success": True, "data": result}
            return {"success": False, "error": "Không tìm thấy QR code."}
        except Exception as e:
            logger.error(f"Error in process_qr_decode: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    # =========================================================================
    # Face Orientation Detection
    # =========================================================================
    def process_detection(self, image_path, expected='straight'):
        """
        Detect face orientation and compare with expected direction.
        """
        try:
            img = get_image(image_path)

            if self.res.use_yunet:
                result = self._detect_orientation_yunet(img, expected)
            else:
                result = self._detect_orientation_mtcnn(img, expected)

            return result
        except Exception as e:
            logger.error(f"Error in process_detection: {e}", exc_info=True)
            return {"success": False, "error": str(e)}
        finally:
            self._cleanup()

    def _detect_orientation_yunet(self, img, expected):
        """Face orientation detection using YuNet."""
        h, w = img.shape[:2]
        self.res.detector.setInputSize((w, h))
        _, faces = self.res.detector.detect(img)

        if faces is None or len(faces) == 0:
            return {"success": False, "error": "Không phát hiện khuôn mặt."}

        face = faces[0]
        landmarks = []
        for i in range(5):
            landmarks.append([face[4 + i * 2], face[5 + i * 2]])
        landmarks = np.array(landmarks)

        orientation = self.res.orientation_detector.detect(landmarks)

        direction_map = {
            'straight': 'front',
            'front': 'front',
            'left': 'left',
            'right': 'right',
        }
        expected_mapped = direction_map.get(expected, expected)
        matched = orientation == expected_mapped

        return {
            "success": True,
            "detected": orientation,
            "expected": expected,
            "matched": matched
        }

    def _detect_orientation_mtcnn(self, img, expected):
        """Face orientation detection using MTCNN."""
        with self.res.lock:
            boxes, probs, landmarks = self.res.detector.detect(img, landmarks=True)

        if boxes is None or len(boxes) == 0:
            return {"success": False, "error": "Không phát hiện khuôn mặt."}

        lm = landmarks[0]
        orientation = self.res.orientation_detector.detect(lm)

        direction_map = {
            'straight': 'front',
            'front': 'front',
            'left': 'left',
            'right': 'right',
        }
        expected_mapped = direction_map.get(expected, expected)
        matched = orientation == expected_mapped

        return {
            "success": True,
            "detected": orientation,
            "expected": expected,
            "matched": matched
        }

    # =========================================================================
    # Full eKYC Process (Face Matching + OCR)
    # =========================================================================
    def process_ekyc(self, portrait_paths, cccd_path):
        """
        Full eKYC process:
        1. OCR front ID card
        2. Extract face from ID card
        3. Compare with portrait images
        """
        try:
            # Step 1: OCR
            ocr_result = self.process_ocr(cccd_path)

            # Step 2: Face matching
            cccd_img = get_image(cccd_path)
            match_results = []

            for portrait_path in portrait_paths:
                portrait_img = get_image(portrait_path)
                is_match = self.res.verifier.verify(portrait_img, cccd_img)
                match_results.append(bool(is_match))

            # Majority vote
            match_count = sum(match_results)
            total = len(match_results)
            face_matched = match_count > total / 2

            return {
                "ocr": ocr_result,
                "face_matching": {
                    "matched": face_matched,
                    "match_count": match_count,
                    "total": total,
                    "details": match_results
                }
            }
        except Exception as e:
            logger.error(f"Error in process_ekyc: {e}", exc_info=True)
            return {"error": str(e)}
        finally:
            self._cleanup()

    # =========================================================================
    # Hybrid Liveness Detection
    # =========================================================================
    def process_hybrid_liveness(self, portrait_paths, cccd_path):
        """
        Hybrid liveness detection:
        1. Check face matching between portraits and ID card
        2. Analyze motion variance across multiple portrait frames
        3. Anti-spoofing score (if MiniFASNet model available)
        """
        try:
            cccd_img = get_image(cccd_path)

            match_results = []
            orientations = []

            for portrait_path in portrait_paths:
                portrait_img = get_image(portrait_path)

                # Face matching
                is_match = self.res.verifier.verify(portrait_img, cccd_img)
                match_results.append(bool(is_match))

                # Orientation detection
                if self.res.use_yunet:
                    h, w = portrait_img.shape[:2]
                    self.res.detector.setInputSize((w, h))
                    _, faces = self.res.detector.detect(portrait_img)
                    if faces is not None and len(faces) > 0:
                        face = faces[0]
                        lm = []
                        for i in range(5):
                            lm.append([face[4 + i * 2], face[5 + i * 2]])
                        orientation = self.res.orientation_detector.detect(np.array(lm))
                        orientations.append(orientation)
                else:
                    with self.res.lock:
                        boxes, probs, landmarks = self.res.detector.detect(
                            portrait_img, landmarks=True
                        )
                    if landmarks is not None and len(landmarks) > 0:
                        orientation = self.res.orientation_detector.detect(landmarks[0])
                        orientations.append(orientation)

            # Analyze results
            match_count = sum(match_results)
            total = len(match_results)
            face_matched = match_count > total / 2

            # Motion variance: check if orientations vary (liveness indicator)
            unique_orientations = set(orientations)
            motion_variance = len(unique_orientations) / max(len(orientations), 1)

            return {
                "face_matching": {
                    "matched": face_matched,
                    "match_count": match_count,
                    "total": total,
                },
                "liveness": {
                    "orientations": orientations,
                    "unique_orientations": list(unique_orientations),
                    "motion_variance": round(motion_variance, 3),
                    "is_live": len(unique_orientations) >= 2 or (
                        len(orientations) >= 1 and face_matched
                    ),
                }
            }
        except Exception as e:
            logger.error(f"Error in process_hybrid_liveness: {e}", exc_info=True)
            return {"error": str(e)}
        finally:
            self._cleanup()

    # =========================================================================
    # Card Version Detection Helpers
    # =========================================================================
    def _is_new_card_front(self, classes):
        """
        Determine if front side is new CCCD based on detected class count.
        New CCCD has classes for expiry_date (8), portrait (9), card_type (10).
        """
        max_class = max(classes) if classes else 0
        return max_class >= 8 or self.res.has_new_card_models

    def _is_new_card_back(self, classes):
        """
        Determine if back side is new CCCD based on detected class count.
        New CCCD has classes for qr_code (5), fingerprints (6,7), etc.
        """
        max_class = max(classes) if classes else 0
        return max_class >= 5 or self.res.has_new_card_models

    # =========================================================================
    # Post-processing
    # =========================================================================
    def _postprocess_front(self, result):
        """Post-process front OCR results: clean up common OCR errors."""
        # Clean ID number: should be 12 digits
        if 'id_number' in result:
            result['id_number'] = re.sub(r'[^0-9]', '', result['id_number'])

        # Clean date fields: normalize to DD/MM/YYYY
        for date_field in ['date_of_birth', 'expiry_date']:
            if date_field in result:
                result[date_field] = self._normalize_date(result[date_field])

        # Clean gender
        if 'gender' in result:
            gender = result['gender'].strip().lower()
            if 'nam' in gender:
                result['gender'] = 'Nam'
            elif 'nữ' in gender or 'nu' in gender:
                result['gender'] = 'Nữ'

        # Clean nationality
        if 'nationality' in result:
            nat = result['nationality'].strip()
            if 'việt' in nat.lower() or 'viet' in nat.lower():
                result['nationality'] = 'Việt Nam'

        return result

    def _postprocess_back(self, result):
        """Post-process back OCR results."""
        for date_field in ['issue_date', 'expiry_date', 'date_of_birth_back']:
            if date_field in result:
                result[date_field] = self._normalize_date(result[date_field])

        return result

    def _normalize_date(self, date_str):
        """Normalize date string to DD/MM/YYYY format."""
        if not date_str:
            return date_str

        # Remove common OCR artifacts
        cleaned = re.sub(r'[^0-9/\-.]', '', date_str)

        # Try to parse common formats
        # DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY
        match = re.match(r'(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})', cleaned)
        if match:
            day, month, year = match.groups()
            return f"{int(day):02d}/{int(month):02d}/{year}"

        # DDMMYYYY (no separator)
        match = re.match(r'(\d{2})(\d{2})(\d{4})', cleaned)
        if match:
            day, month, year = match.groups()
            return f"{day}/{month}/{year}"

        return date_str  # Return original if can't parse
