"""
Configuration for Vietnamese Citizen ID Card (CCCD) field definitions.

Defines the YOLO class mappings and field structures for both
the old and new versions of the Vietnamese CCCD.
"""


# =============================================================================
# FRONT SIDE - Corner Detection Classes (shared between old and new)
# =============================================================================
CORNER_FRONT_CLASSES = {
    0: 'top_left',
    1: 'top_right',
    2: 'bottom_left',
    3: 'bottom_right',
}

# =============================================================================
# FRONT SIDE - Content Detection Classes for NEW CCCD (2024+)
# =============================================================================
# The new CCCD front has more fields than the old version
NEW_FRONT_CONTENT_CLASSES = {
    0: 'id_number',           # Số định danh cá nhân (12 digits)
    1: 'full_name',           # Họ và tên
    2: 'date_of_birth',       # Ngày sinh
    3: 'gender',              # Giới tính
    4: 'nationality',         # Quốc tịch
    5: 'place_of_origin',     # Quê quán
    6: 'place_of_residence',  # Nơi thường trú
    7: 'place_of_residence_2', # Nơi thường trú (dòng 2, nếu dài)
    8: 'expiry_date',         # Có giá trị đến (ngày hết hạn) - NEW on front
    9: 'portrait',            # Vùng ảnh chân dung
    10: 'card_type',          # Loại thẻ: "CĂN CƯỚC" hoặc "CĂN CƯỚC CÔNG DÂN"
}

# =============================================================================
# FRONT SIDE - Content Detection Classes for OLD CCCD
# =============================================================================
OLD_FRONT_CONTENT_CLASSES = {
    0: 'id_number',           # Số
    1: 'full_name',           # Họ và tên
    2: 'date_of_birth',       # Ngày sinh
    3: 'gender',              # Giới tính
    4: 'nationality',         # Quốc tịch
    5: 'place_of_origin',     # Quê quán
    6: 'place_of_residence',  # Nơi thường trú
    7: 'place_of_residence_2', # Nơi thường trú (dòng 2)
}

# =============================================================================
# BACK SIDE - Corner Detection Classes
# =============================================================================
CORNER_BACK_CLASSES = {
    0: 'top_left',
    1: 'top_right',
    2: 'bottom_left',
    3: 'bottom_right',
}

# =============================================================================
# BACK SIDE - Content Detection Classes for NEW CCCD (2024+)
# =============================================================================
NEW_BACK_CONTENT_CLASSES = {
    0: 'personal_identification',  # Đặc điểm nhận dạng
    1: 'issue_date',               # Ngày cấp
    2: 'issuing_authority',        # Nơi cấp / Cơ quan cấp - NEW
    3: 'expiry_date',              # Ngày hết hạn
    4: 'mrz',                      # Machine Readable Zone
    5: 'qr_code',                  # QR Code - NEW
    6: 'fingerprint_left',         # Vân tay trái
    7: 'fingerprint_right',        # Vân tay phải
    8: 'address_line_1',           # Nơi đăng ký khai sinh (dòng 1)
    9: 'address_line_2',           # Nơi đăng ký khai sinh (dòng 2)
    10: 'place_of_birth',          # Nơi sinh
    11: 'date_of_birth_back',      # Ngày sinh (mặt sau, dùng để cross-check)
}

# =============================================================================
# BACK SIDE - Content Detection Classes for OLD CCCD
# =============================================================================
OLD_BACK_CONTENT_CLASSES = {
    0: 'issue_date',
    1: 'issuer',
    2: 'mrz',
    3: 'personal_identification',
    4: 'fingerprint',
}

# =============================================================================
# Field Enhancement Mapping - which OCR enhancement to use per field
# =============================================================================
FIELD_ENHANCEMENT_MAP = {
    'id_number': 'number',
    'date_of_birth': 'date',
    'expiry_date': 'date',
    'issue_date': 'date',
    'date_of_birth_back': 'date',
    'full_name': 'name',
    'place_of_origin': 'address',
    'place_of_residence': 'address',
    'place_of_residence_2': 'address',
    'address_line_1': 'address',
    'address_line_2': 'address',
    'place_of_birth': 'address',
    'issuing_authority': 'address',
    'gender': 'general',
    'nationality': 'general',
    'personal_identification': 'general',
    'card_type': 'general',
}

# =============================================================================
# OCR Skip Fields - fields that don't need OCR (image regions)
# =============================================================================
OCR_SKIP_FIELDS = {
    'portrait',
    'qr_code',
    'fingerprint_left',
    'fingerprint_right',
    'top_left',
    'top_right',
    'bottom_left',
    'bottom_right',
}

# =============================================================================
# API Response Field Names (Vietnamese -> English mapping for API)
# =============================================================================
FRONT_RESPONSE_FIELDS = [
    'id_number',
    'full_name',
    'date_of_birth',
    'gender',
    'nationality',
    'place_of_origin',
    'place_of_residence',
    'expiry_date',
]

BACK_RESPONSE_FIELDS = [
    'personal_identification',
    'issue_date',
    'issuing_authority',
    'expiry_date',
    'place_of_birth',
    'address',
]
