"""
QR Code Decoder for New Vietnamese Citizen ID Card (CCCD 2024+)

The QR code on the new CCCD contains encoded personal information
that can be decoded to verify OCR results.
"""
import cv2 as cv
import numpy as np
import json
import logging

logger = logging.getLogger(__name__)


class QRDecoder:
    """
    Decode QR codes from the new Vietnamese Citizen ID Card.
    
    The QR code on CCCD mới contains:
    - Số CCCD (ID Number)
    - Số CMND cũ (Old ID Number, if any)
    - Họ và tên (Full Name)
    - Ngày sinh (Date of Birth)
    - Giới tính (Gender)
    - Nơi thường trú (Residence)
    - Ngày cấp (Issue Date)
    """

    def __init__(self):
        self.qr_detector = cv.QRCodeDetector()
        self._pyzbar_available = False
        try:
            from pyzbar import pyzbar
            self._pyzbar_available = True
        except ImportError:
            logger.warning("pyzbar not available, falling back to OpenCV QR detector only")

    def decode(self, image: np.ndarray) -> dict:
        """
        Decode QR code from an image.
        
        Args:
            image: BGR or RGB image containing a QR code
            
        Returns:
            dict with decoded fields or error message
        """
        # Try OpenCV first
        result = self._decode_opencv(image)
        if result:
            return self._parse_qr_data(result)

        # Fallback to pyzbar
        if self._pyzbar_available:
            result = self._decode_pyzbar(image)
            if result:
                return self._parse_qr_data(result)

        # Try with preprocessing
        preprocessed = self._preprocess_for_qr(image)
        result = self._decode_opencv(preprocessed)
        if result:
            return self._parse_qr_data(result)

        if self._pyzbar_available:
            result = self._decode_pyzbar(preprocessed)
            if result:
                return self._parse_qr_data(result)

        return {"success": False, "error": "Không thể đọc QR code từ ảnh"}

    def _decode_opencv(self, image: np.ndarray) -> str:
        """Decode using OpenCV's built-in QR detector."""
        try:
            data, vertices, _ = self.qr_detector.detectAndDecode(image)
            if data:
                return data
        except Exception as e:
            logger.debug(f"OpenCV QR decode failed: {e}")
        return None

    def _decode_pyzbar(self, image: np.ndarray) -> str:
        """Decode using pyzbar library."""
        try:
            from pyzbar import pyzbar
            
            if len(image.shape) == 3:
                gray = cv.cvtColor(image, cv.COLOR_BGR2GRAY)
            else:
                gray = image

            decoded_objects = pyzbar.decode(gray)
            if decoded_objects:
                return decoded_objects[0].data.decode('utf-8')
        except Exception as e:
            logger.debug(f"pyzbar QR decode failed: {e}")
        return None

    def _preprocess_for_qr(self, image: np.ndarray) -> np.ndarray:
        """Preprocess image to improve QR code detection."""
        if len(image.shape) == 3:
            gray = cv.cvtColor(image, cv.COLOR_BGR2GRAY)
        else:
            gray = image.copy()

        # Increase contrast
        clahe = cv.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)

        # Binarize
        _, binary = cv.threshold(enhanced, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU)

        return binary

    def _parse_qr_data(self, raw_data: str) -> dict:
        """
        Parse the raw QR code data from Vietnamese CCCD.
        
        The QR data format on CCCD mới is typically pipe-separated:
        ID_NUMBER|OLD_ID|FULL_NAME|DOB|GENDER|RESIDENCE|ISSUE_DATE
        
        Or it could be JSON format in newer versions.
        """
        try:
            # Try JSON format first
            try:
                parsed = json.loads(raw_data)
                return {"success": True, "format": "json", "data": parsed}
            except (json.JSONDecodeError, ValueError):
                pass

            # Try pipe-separated format (common on CCCD)
            if '|' in raw_data:
                parts = raw_data.split('|')
                data = {}
                
                field_mapping = [
                    'id_number',        # Số CCCD
                    'old_id_number',    # Số CMND cũ
                    'full_name',        # Họ và tên
                    'date_of_birth',    # Ngày sinh (ddMMyyyy)
                    'gender',           # Giới tính
                    'place_of_residence', # Nơi thường trú
                    'issue_date',       # Ngày cấp (ddMMyyyy)
                ]
                
                for i, field_name in enumerate(field_mapping):
                    if i < len(parts):
                        value = parts[i].strip()
                        if value:
                            # Format dates if applicable
                            if 'date' in field_name and len(value) == 8 and value.isdigit():
                                value = f"{value[:2]}/{value[2:4]}/{value[4:]}"
                            data[field_name] = value

                return {"success": True, "format": "pipe_separated", "data": data}

            # Raw data fallback
            return {
                "success": True,
                "format": "raw",
                "data": {"raw_content": raw_data}
            }

        except Exception as e:
            logger.error(f"QR data parsing error: {e}")
            return {"success": False, "error": f"Lỗi phân tích dữ liệu QR: {str(e)}"}

    def detect_qr_region(self, image: np.ndarray) -> np.ndarray:
        """
        Detect and crop the QR code region from the back of CCCD.
        Useful when the QR code is part of a larger image.
        
        Returns:
            Cropped QR code region or None
        """
        try:
            if len(image.shape) == 3:
                gray = cv.cvtColor(image, cv.COLOR_BGR2GRAY)
            else:
                gray = image

            # Use QR detector to find vertices
            retval, points = self.qr_detector.detect(gray)
            
            if retval and points is not None:
                points = points[0].astype(int)
                x_min = max(0, points[:, 0].min() - 10)
                y_min = max(0, points[:, 1].min() - 10)
                x_max = min(image.shape[1], points[:, 0].max() + 10)
                y_max = min(image.shape[0], points[:, 1].max() + 10)
                
                return image[y_min:y_max, x_min:x_max]
        except Exception as e:
            logger.debug(f"QR region detection failed: {e}")

        return None
