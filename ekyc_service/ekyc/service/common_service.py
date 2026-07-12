class CommonService:
    def __init__(self):
        pass

    def get_status(self):
        return {
            "status": "ok",
            "version": "2.0.0",
            "service": "eKYC Service New (CCCD 2024+)",
            "supported_cards": [
                "CCCD gắn chip mới (2024+)",
                "CCCD gắn chip cũ",
                "CMND cũ (hạn chế)"
            ]
        }
