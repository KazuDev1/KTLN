"""Tests for card configuration."""
import pytest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ekyc.common.card_config import (
    NEW_FRONT_CONTENT_CLASSES,
    NEW_BACK_CONTENT_CLASSES,
    OLD_FRONT_CONTENT_CLASSES,
    OLD_BACK_CONTENT_CLASSES,
    CORNER_FRONT_CLASSES,
    CORNER_BACK_CLASSES,
    FIELD_ENHANCEMENT_MAP,
    OCR_SKIP_FIELDS,
    FRONT_RESPONSE_FIELDS,
    BACK_RESPONSE_FIELDS,
)


class TestCardConfig:
    """Test card configuration constants."""

    def test_corner_classes_have_4_corners(self):
        assert len(CORNER_FRONT_CLASSES) == 4
        assert len(CORNER_BACK_CLASSES) == 4

    def test_corner_classes_contain_all_corners(self):
        expected = {'top_left', 'top_right', 'bottom_left', 'bottom_right'}
        assert set(CORNER_FRONT_CLASSES.values()) == expected
        assert set(CORNER_BACK_CLASSES.values()) == expected

    def test_new_front_has_more_classes_than_old(self):
        assert len(NEW_FRONT_CONTENT_CLASSES) > len(OLD_FRONT_CONTENT_CLASSES)

    def test_new_front_has_expiry_date(self):
        assert 'expiry_date' in NEW_FRONT_CONTENT_CLASSES.values()

    def test_new_front_has_portrait(self):
        assert 'portrait' in NEW_FRONT_CONTENT_CLASSES.values()

    def test_new_front_has_card_type(self):
        assert 'card_type' in NEW_FRONT_CONTENT_CLASSES.values()

    def test_new_back_has_qr_code(self):
        assert 'qr_code' in NEW_BACK_CONTENT_CLASSES.values()

    def test_new_back_has_issuing_authority(self):
        assert 'issuing_authority' in NEW_BACK_CONTENT_CLASSES.values()

    def test_new_back_has_fingerprints(self):
        values = set(NEW_BACK_CONTENT_CLASSES.values())
        assert 'fingerprint_left' in values
        assert 'fingerprint_right' in values

    def test_new_front_class_ids_are_sequential(self):
        keys = sorted(NEW_FRONT_CONTENT_CLASSES.keys())
        assert keys == list(range(len(keys)))

    def test_new_back_class_ids_are_sequential(self):
        keys = sorted(NEW_BACK_CONTENT_CLASSES.keys())
        assert keys == list(range(len(keys)))

    def test_ocr_skip_fields_include_non_text(self):
        assert 'portrait' in OCR_SKIP_FIELDS
        assert 'qr_code' in OCR_SKIP_FIELDS
        assert 'fingerprint_left' in OCR_SKIP_FIELDS
        assert 'fingerprint_right' in OCR_SKIP_FIELDS

    def test_field_enhancement_map_covers_text_fields(self):
        # All text fields in new front should have enhancement mapping
        for cls_id, field_name in NEW_FRONT_CONTENT_CLASSES.items():
            if field_name not in OCR_SKIP_FIELDS:
                assert field_name in FIELD_ENHANCEMENT_MAP, \
                    f"Missing enhancement mapping for front field: {field_name}"

    def test_field_enhancement_types_are_valid(self):
        valid_types = {'number', 'date', 'name', 'address', 'general'}
        for field, etype in FIELD_ENHANCEMENT_MAP.items():
            assert etype in valid_types, \
                f"Invalid enhancement type '{etype}' for field '{field}'"

    def test_front_response_fields_are_subset_of_new_classes(self):
        new_values = set(NEW_FRONT_CONTENT_CLASSES.values())
        for field in FRONT_RESPONSE_FIELDS:
            assert field in new_values or field in {'place_of_residence'}, \
                f"Response field '{field}' not in new front classes"

    def test_new_front_has_11_classes(self):
        assert len(NEW_FRONT_CONTENT_CLASSES) == 11

    def test_new_back_has_12_classes(self):
        assert len(NEW_BACK_CONTENT_CLASSES) == 12
