import os
import time

from blueprint import api_bp
from flask import request, jsonify

from container import Container
from ekyc.service.ekyc_service import EKYCService
import tempfile
from dependency_injector.wiring import Provide, inject


def safe_remove_file(file_path, max_attempts=3, delay=0.1):
    """
    Safely remove file with retry mechanism to avoid PermissionError.
    """
    for attempt in range(max_attempts):
        try:
            if os.path.exists(file_path):
                os.remove(file_path)
            return True
        except PermissionError:
            if attempt < max_attempts - 1:
                time.sleep(delay)
                continue
            else:
                print(f"Warning: Could not delete {file_path} after {max_attempts} attempts")
                return False
        except Exception as e:
            print(f"Error removing file {file_path}: {e}")
            return False
    return False


# =============================================================================
# Front ID OCR - Supports new CCCD with expanded fields
# =============================================================================
@api_bp.route("/ekyc/frontID", methods=["POST"])
@inject
def front_verify(ekyc_service: EKYCService = Provide[Container.ekyc_service]):
    """
    OCR mặt trước CCCD.
    
    New CCCD (2024+) returns:
        id_number, full_name, date_of_birth, gender, nationality,
        place_of_origin, place_of_residence, expiry_date
    
    Old CCCD returns:
        id_number, full_name, date_of_birth, gender, nationality,
        place_of_origin, place_of_residence
    """
    cccd_front = request.files.get("frontID")

    if not cccd_front:
        return jsonify({"error": "Thiếu file frontID"}), 400

    tmp_cccd = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
    tmp_cccd_path = tmp_cccd.name
    cccd_front.save(tmp_cccd_path)
    tmp_cccd.close()

    try:
        result = ekyc_service.process_ocr(tmp_cccd_path)
        return jsonify({"result": result})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        safe_remove_file(tmp_cccd_path)


# =============================================================================
# Back ID OCR - Supports new CCCD with expanded fields
# =============================================================================
@api_bp.route("/ekyc/backID", methods=["POST"])
@inject
def back_verify(ekyc_service: EKYCService = Provide[Container.ekyc_service]):
    """
    OCR mặt sau CCCD.
    
    New CCCD (2024+) returns:
        personal_identification, issue_date, issuing_authority,
        expiry_date, qr_data (decoded), mrz
    
    Old CCCD returns:
        issue_date, issuer, personal_identification
    """
    cccd_back = request.files.get("backID")

    if not cccd_back:
        return jsonify({"error": "Thiếu file backID"}), 400

    tmp_cccd = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
    tmp_cccd_path = tmp_cccd.name
    cccd_back.save(tmp_cccd_path)
    tmp_cccd.close()

    try:
        result = ekyc_service.process_ocr_back(tmp_cccd_path)
        return jsonify({"result": result})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        safe_remove_file(tmp_cccd_path)


# =============================================================================
# Face Orientation Detection
# =============================================================================
@api_bp.route("/ekyc/detection", methods=["POST"])
@inject
def orientation_detection(ekyc_service: EKYCService = Provide[Container.ekyc_service]):
    """
    Detect face orientation.
    Input: frame (image), expected (straight/left/right/up/down)
    """
    frame = request.files.get("frame")
    expected = request.form.get("expected", "straight")

    if not frame:
        return jsonify({"error": "Thiếu file frame"}), 400

    tmp_frame = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
    tmp_frame_path = tmp_frame.name
    frame.save(tmp_frame_path)
    tmp_frame.close()

    try:
        result = ekyc_service.process_detection(tmp_frame_path, expected)
        return jsonify({"result": result})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        safe_remove_file(tmp_frame_path)


# =============================================================================
# Full eKYC Process (OCR + Face Matching)
# =============================================================================
@api_bp.route("/ekyc-process", methods=["POST"])
@inject
def ekyc_process(ekyc_service: EKYCService = Provide[Container.ekyc_service]):
    """
    Full eKYC process:
    Input: frontID (CCCD front image), portraitImages (7 face images)
    Output: OCR results + face matching results
    """
    portrait_images = request.files.getlist("portraitImages")
    cccd_front = request.files.get("frontID")

    if len(portrait_images) < 1:
        return jsonify({"error": "Cần ít nhất 1 ảnh khuôn mặt"}), 400

    if not cccd_front:
        return jsonify({"error": "Thiếu file frontID"}), 400

    portrait_paths = []
    tmp_cccd = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
    tmp_cccd_path = tmp_cccd.name
    tmp_cccd.close()

    try:
        for image_file in portrait_images:
            if not image_file.mimetype.startswith("image/"):
                continue
            tmp_img = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
            tmp_img_path = tmp_img.name
            image_file.save(tmp_img_path)
            tmp_img.close()
            portrait_paths.append(tmp_img_path)

        cccd_front.save(tmp_cccd_path)

        ekyc_check = ekyc_service.process_ekyc(portrait_paths, tmp_cccd_path)

        return jsonify({"results": ekyc_check})

    except Exception as e:
        return jsonify({"error": str(e)}), 500

    finally:
        for path in portrait_paths:
            safe_remove_file(path)
        safe_remove_file(tmp_cccd_path)


# =============================================================================
# Hybrid Liveness Detection
# =============================================================================
@api_bp.route("/ekyc/liveness", methods=["POST"])
@inject
def hybrid_liveness(ekyc_service: EKYCService = Provide[Container.ekyc_service]):
    """
    Hybrid Liveness Detection Endpoint.
    Input: portraitImages (1-10 images), frontID (CCCD front image)
    Output: liveness, face_matching, motion_variance
    """
    portrait_images = request.files.getlist("portraitImages")
    cccd_front = request.files.get("frontID")

    if len(portrait_images) < 1:
        return jsonify({"error": "Cần ít nhất 1 ảnh khuôn mặt"}), 400

    if not cccd_front:
        return jsonify({"error": "Thiếu file frontID"}), 400

    portrait_paths = []
    tmp_cccd = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
    tmp_cccd_path = tmp_cccd.name
    tmp_cccd.close()

    try:
        for image_file in portrait_images:
            if not image_file.mimetype.startswith("image/"):
                continue
            tmp_img = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
            tmp_img_path = tmp_img.name
            image_file.save(tmp_img_path)
            tmp_img.close()
            portrait_paths.append(tmp_img_path)

        if len(portrait_paths) == 0:
            return jsonify({"error": "Không có ảnh hợp lệ"}), 400

        cccd_front.save(tmp_cccd_path)

        result = ekyc_service.process_hybrid_liveness(portrait_paths, tmp_cccd_path)
        return jsonify({"results": result})

    except Exception as e:
        return jsonify({"error": str(e)}), 500

    finally:
        for path in portrait_paths:
            safe_remove_file(path)
        safe_remove_file(tmp_cccd_path)


# =============================================================================
# QR Code Decoding (NEW - for new CCCD)
# =============================================================================
@api_bp.route("/ekyc/qr-decode", methods=["POST"])
@inject
def qr_decode(ekyc_service: EKYCService = Provide[Container.ekyc_service]):
    """
    Decode QR code from CCCD image.
    Input: image (full card or cropped QR region)
    Output: decoded QR data with parsed CCCD fields
    """
    image_file = request.files.get("image")

    if not image_file:
        return jsonify({"error": "Thiếu file image"}), 400

    tmp_img = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
    tmp_img_path = tmp_img.name
    image_file.save(tmp_img_path)
    tmp_img.close()

    try:
        result = ekyc_service.process_qr_decode(tmp_img_path)
        return jsonify({"result": result})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        safe_remove_file(tmp_img_path)
