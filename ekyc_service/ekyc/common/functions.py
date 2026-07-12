import cv2 as cv
import numpy as np
from facenet_pytorch import MTCNN
import torch
from PIL import Image


def padding_face(box: np.ndarray, padding=None):
    """
    Pad the given bounding box.
    Parameters:
        box (np.ndarray): A bounding box in the format [x1, y1, x2, y2].
        padding (float or int, optional): Padding value.
    Returns:
        np.ndarray: Padded bounding box.
    """
    x1, y1, x2, y2 = box
    cx = (x1 + x2) // 2
    cy = (y1 + y2) // 2
    w = x2 - x1
    h = y2 - y1
    if padding:
        if isinstance(padding, float):
            w = w * padding
            h = h * padding
        else:
            w = w + padding
            h = h + padding

    x1 = cx - w // 2
    x2 = cx + w // 2
    y1 = cy - h // 2
    y2 = cy + h // 2

    box = np.clip([x1, y1, x2, y2], 0, np.inf).astype(np.uint32)
    return box


def extract_face(img: np.ndarray, model: MTCNN, padding=None, min_prob=0.9):
    boxes, prob, landmarks = model.detect(img, landmarks=True)

    if boxes is not None:
        boxes = boxes[prob > min_prob]

        max_area = 0
        max_box = [0, 0, 0, 0]
        max_landmarks = []

        for i, box in enumerate(boxes):
            box = np.clip(box, 0, np.inf).astype(np.uint32)
            x1, y1, x2, y2 = box
            if (x2 - x1) * (y2 - y1) > max_area:
                max_box = padding_face(box, padding)
                max_area = (x2 - x1) * (y2 - y1)
                max_landmarks = landmarks[i]

        x1, y1, x2, y2 = max_box
        face = img[y1:y2, x1:x2, ...]
        return face, max_box, max_landmarks

    return None, None, None


def normalize_contrast(img: np.ndarray) -> np.ndarray:
    lab = cv.cvtColor(img, cv.COLOR_RGB2LAB)
    l, a, b = cv.split(lab)
    l = cv.equalizeHist(l)
    lab = cv.merge((l, a, b))
    return cv.cvtColor(lab, cv.COLOR_LAB2RGB)


def align_face(img: np.ndarray, landmarks: np.ndarray) -> np.ndarray:
    """
    Align face so that eyes are horizontal.
    landmarks: array of 5 facial landmarks (left_eye, right_eye, nose, left_mouth, right_mouth)
    """
    if landmarks is None or len(landmarks) < 2:
        return img

    left_eye = np.array(landmarks[0])
    right_eye = np.array(landmarks[1])

    dx = right_eye[0] - left_eye[0]
    dy = right_eye[1] - left_eye[1]
    angle = np.degrees(np.arctan2(dy, dx))

    center_x = float((left_eye[0] + right_eye[0]) / 2)
    center_y = float((left_eye[1] + right_eye[1]) / 2)
    center = (center_x, center_y)

    M = cv.getRotationMatrix2D(center, angle, 1.0)
    aligned = cv.warpAffine(img, M, (img.shape[1], img.shape[0]),
                            flags=cv.INTER_LINEAR, borderMode=cv.BORDER_REPLICATE)
    return aligned


def face_transform(face: np.ndarray, model_name="base", device="cpu"):
    """
    Preprocesses a face image for deep learning models.
    """
    if isinstance(device, str):
        if (device == "cuda" or device == "gpu") and torch.cuda.is_available():
            device = torch.device(device)
        else:
            device = torch.device("cpu")

    if model_name == "base":
        mean = (127.5, 127.5, 127.5)
        std = 1
        size = (64, 64)
    elif model_name == "VGG-Face2":
        mean = (127.5, 127.5, 127.5)
        size = (160, 160)
        std = 128

    face = cv.resize(face, size)
    face = (face.astype(np.float32) - mean) / std
    face = torch.from_numpy(face)
    face = face.permute(2, 0, 1)

    if len(face.shape) == 3:
        face = face[None, ...]
    face = face.to(device)
    return face.float()


def enhance_image_for_ocr(img: np.ndarray) -> np.ndarray:
    """
    Enhance image quality for OCR using CLAHE, denoising, and sharpening.
    Optimized to improve Vietnamese diacritics recognition.
    """
    if len(img.shape) == 3:
        denoised = cv.fastNlMeansDenoisingColored(
            img, None, h=6, hColor=6,
            templateWindowSize=7, searchWindowSize=21
        )
        gray = cv.cvtColor(denoised, cv.COLOR_RGB2GRAY)
    else:
        gray = cv.fastNlMeansDenoising(
            img, None, h=6,
            templateWindowSize=7, searchWindowSize=21
        )

    # CLAHE for contrast enhancement
    clahe = cv.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)

    # Unsharp Mask for sharpening diacritics
    gaussian = cv.GaussianBlur(enhanced, (0, 0), sigmaX=2.0)
    sharpened = cv.addWeighted(enhanced, 1.5, gaussian, -0.5, 0)

    sharpened = np.clip(sharpened, 0, 255).astype(np.uint8)

    # Return RGB as VietOCR expects 3 channels
    return cv.cvtColor(sharpened, cv.COLOR_GRAY2RGB)


def enhance_image_adaptive(img: np.ndarray, target_field: str = "general") -> np.ndarray:
    """
    Enhanced image preprocessing with field-specific optimization.
    Different fields on CCCD may need different enhancement strategies.
    
    Args:
        img: Input image (BGR or RGB)
        target_field: Type of field - 'date', 'name', 'number', 'address', 'general'
    """
    if len(img.shape) == 3:
        denoised = cv.fastNlMeansDenoisingColored(
            img, None, h=6, hColor=6,
            templateWindowSize=7, searchWindowSize=21
        )
        gray = cv.cvtColor(denoised, cv.COLOR_RGB2GRAY)
    else:
        gray = cv.fastNlMeansDenoising(
            img, None, h=6,
            templateWindowSize=7, searchWindowSize=21
        )

    if target_field == "number":
        # For ID numbers - higher contrast, binary-like
        clahe = cv.createCLAHE(clipLimit=3.0, tileGridSize=(4, 4))
        enhanced = clahe.apply(gray)
        # Stronger sharpening for digits
        gaussian = cv.GaussianBlur(enhanced, (0, 0), sigmaX=1.5)
        sharpened = cv.addWeighted(enhanced, 2.0, gaussian, -1.0, 0)
    elif target_field == "date":
        # For dates - moderate enhancement
        clahe = cv.createCLAHE(clipLimit=2.5, tileGridSize=(4, 4))
        enhanced = clahe.apply(gray)
        gaussian = cv.GaussianBlur(enhanced, (0, 0), sigmaX=1.5)
        sharpened = cv.addWeighted(enhanced, 1.8, gaussian, -0.8, 0)
    elif target_field == "name":
        # For Vietnamese names - preserve diacritics
        clahe = cv.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        gaussian = cv.GaussianBlur(enhanced, (0, 0), sigmaX=2.0)
        sharpened = cv.addWeighted(enhanced, 1.5, gaussian, -0.5, 0)
    elif target_field == "address":
        # For addresses - wider tile for longer text
        clahe = cv.createCLAHE(clipLimit=2.0, tileGridSize=(16, 8))
        enhanced = clahe.apply(gray)
        gaussian = cv.GaussianBlur(enhanced, (0, 0), sigmaX=2.0)
        sharpened = cv.addWeighted(enhanced, 1.5, gaussian, -0.5, 0)
    else:
        # General enhancement
        clahe = cv.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        gaussian = cv.GaussianBlur(enhanced, (0, 0), sigmaX=2.0)
        sharpened = cv.addWeighted(enhanced, 1.5, gaussian, -0.5, 0)

    sharpened = np.clip(sharpened, 0, 255).astype(np.uint8)
    return cv.cvtColor(sharpened, cv.COLOR_GRAY2RGB)


def get_image(filename: str) -> np.ndarray:
    """Load an image from the specified filename using OpenCV's imread function"""
    img = cv.imread(filename)
    img = cv.cvtColor(img, cv.COLOR_BGR2RGB)
    return img
