import unittest

from src.preprocessing_contract import (
    build_preprocessing_metadata,
    rate_median_from_metadata,
    threshold_from_metadata,
    vnd_per_usd_from_metadata,
)


class PreprocessingContractTests(unittest.TestCase):
    def test_runtime_metadata_keeps_nested_rate_median_and_units(self):
        metadata = build_preprocessing_metadata(
            feature_names=["person_age", "loan_int_rate"],
            rate_median=10.99,
        )

        self.assertEqual(metadata["schema_version"], "1.0")
        self.assertEqual(rate_median_from_metadata(metadata), 10.99)
        self.assertEqual(threshold_from_metadata(metadata), 0.25)
        self.assertEqual(vnd_per_usd_from_metadata(metadata), 25_000)

    def test_legacy_or_incomplete_metadata_is_rejected(self):
        with self.assertRaises(ValueError):
            rate_median_from_metadata({"rate_median": 10.99})


if __name__ == "__main__":
    unittest.main()
