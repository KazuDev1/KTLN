import unittest

from pydantic import ValidationError

from src.schemas import CreditInput


class CreditInputSchemaTests(unittest.TestCase):
    def test_accepts_canonical_vnd_request(self):
        request = CreditInput(
            person_age=32,
            person_income=12_000_000,
            person_home_ownership="RENT",
            person_emp_length=5,
            loan_intent="EDUCATION",
            loan_amnt=10_000_000,
            loan_int_rate=18,
            loan_percent_income=10_000_000 / (12_000_000 * 12),
            cb_person_default_on_file="N",
            cb_person_cred_hist_length=6,
        )
        self.assertEqual(request.person_income, 12_000_000)

    def test_rejects_out_of_contract_categories_and_ratios(self):
        with self.assertRaises(ValidationError):
            CreditInput(
                person_age=32,
                person_income=12_000_000,
                person_home_ownership="UNKNOWN",
                person_emp_length=5,
                loan_intent="OTHER",
                loan_amnt=10_000_000,
                loan_int_rate=18,
                loan_percent_income=1.1,
                cb_person_default_on_file="N",
                cb_person_cred_hist_length=6,
            )


if __name__ == "__main__":
    unittest.main()
