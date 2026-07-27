from pydantic import BaseModel, Field

class CreditInput(BaseModel):
    person_age: int = Field(..., example=25, description="Tuổi người vay")
    person_income: float = Field(..., example=15000000.0, description="Thu nhập VNĐ/Tháng")
    person_home_ownership: str = Field(..., example="RENT", description="OWN, RENT, MORTGAGE, OTHER")
    person_emp_length: float = Field(..., example=3.0, description="Số năm kinh nghiệm làm việc")
    loan_intent: str = Field(..., example="PERSONAL", description="PERSONAL, EDUCATION, MEDICAL, VENTURE, DEBTCONSOLIDATION, HOMEIMPROVEMENT")
    loan_amnt: float = Field(..., example=50000000.0, description="Khoản vay VNĐ")
    loan_int_rate: float = Field(default=None, example=11.5, description="Lãi suất % (có thể bỏ trống)")
    loan_percent_income: float = Field(..., example=0.2, description="Tỉ lệ khoản vay / Thu nhập năm")
    platform_default_history: str = Field(..., example="N", description="Lịch sử nợ xấu: Y hoặc N")
    onchain_cred_hist_length: int = Field(..., example=3, description="Độ dài lịch sử tín dụng (năm)")

class CreditPredictionOutput(BaseModel):
    predicted_grade: str
    confidence_score: float
    message: str