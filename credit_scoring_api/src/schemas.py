from pydantic import BaseModel, Field

class CreditInput(BaseModel):
    person_age: int = Field(..., example=25, description="Tuổi người vay")
    person_income: float = Field(..., example=122916666.67, description="Thu nhập VNĐ/tháng")
    person_home_ownership: str = Field(..., example="RENT", description="OWN, RENT, MORTGAGE, OTHER")
    person_emp_length: float = Field(..., example=3.0, description="Số năm kinh nghiệm làm việc")
    loan_intent: str = Field(..., example="PERSONAL", description="PERSONAL, EDUCATION, MEDICAL, VENTURE, DEBTCONSOLIDATION, HOMEIMPROVEMENT")
    loan_amnt: float = Field(..., example=875000000.0, description="Khoản vay VNĐ")
    loan_int_rate: float = Field(default=None, example=11.5, description="Lãi suất % (có thể bỏ trống)")
    loan_percent_income: float = Field(..., example=0.2, description="Tỉ lệ khoản vay / Thu nhập năm")
    cb_person_default_on_file: str = Field(..., example="N", description="Lịch sử nợ xấu: Y hoặc N")
    cb_person_cred_hist_length: int = Field(..., example=3, description="Độ dài lịch sử tín dụng (năm)")

class CreditPredictionOutput(BaseModel):
    predicted_status: int           # 1: Cảnh báo nguy cơ cao, 0: Bình thường
    default_probability: float      # Xác suất nợ xấu P
    credit_score: int               # Điểm tín dụng (300 - 850)
    loan_grade: str                 # Phân hạng (A - G)
    risk_level: str                 # "LOW", "MEDIUM", "HIGH"
    recommendation: str             # Gợi ý hành động cho Thẩm định viên
    message: str