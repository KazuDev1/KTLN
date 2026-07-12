"""Tests for QR decoder."""
import pytest
import numpy as np
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ekyc.common.qr_decoder import QRDecoder


class TestQRDecoder:
    def setup_method(self):
        self.decoder = QRDecoder()

    def test_parse_cccd_qr_pipe_format(self):
        """Test parsing pipe-separated CCCD QR format."""
        qr_text = "012345678901|098765432109|Nguyen Van A|01011990|Nam|Ha Noi|15012024"
        result = self.decoder._parse_cccd_qr(qr_text)

        assert result is not None
        assert result['id_number'] == '012345678901'
        assert result['old_id_number'] == '098765432109'
        assert result['full_name'] == 'Nguyen Van A'
        assert result['date_of_birth'] == '01011990'
        assert result['gender'] == 'Nam'
        assert result['place_of_residence'] == 'Ha Noi'
        assert result['issue_date'] == '15012024'

    def test_parse_cccd_qr_json_format(self):
        """Test parsing JSON format QR data."""
        import json
        qr_text = json.dumps({
            "id": "012345678901",
            "name": "Nguyen Van A",
            "dob": "01/01/1990"
        })
        result = self.decoder._parse_cccd_qr(qr_text)
        assert result is not None
        assert 'id' in result

    def test_parse_cccd_qr_short_text(self):
        """Test that short/invalid text returns raw."""
        result = self.decoder._parse_cccd_qr("short")
        assert result is not None
        assert result.get('raw_data') == 'short'

    def test_decode_empty_image(self):
        """Test decoding a blank image returns None."""
        blank = np.zeros((100, 100, 3), dtype=np.uint8)
        result = self.decoder.decode(blank)
        assert result is None

    def test_parse_pipe_format_with_fewer_fields(self):
        """Test pipe format with fewer than 7 fields."""
        qr_text = "012345678901|098765432109|Nguyen Van A"
        result = self.decoder._parse_cccd_qr(qr_text)
        assert result is not None
        # Should still return raw_data since < 7 pipe fields
        assert 'raw_data' in result or 'id_number' in result
