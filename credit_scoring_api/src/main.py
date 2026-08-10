from fastapi import FastAPI, HTTPException

try:
    from .schemas import CreditInput, CreditPredictionOutput
    from .predictor import PredictorService
except ImportError:
    from schemas import CreditInput, CreditPredictionOutput
    from predictor import PredictorService

app = FastAPI(
    title="P2P Lending Credit Scoring API",
    description="API Chấm điểm tín dụng cho vay ngang hàng sử dụng XGBoost",
    version="1.0.0"
)

# Khởi tạo Predictor Service
predictor = PredictorService()

@app.get("/")
def home():
    return {"status": "online", "message": "Credit Scoring Service đang hoạt động!"}

@app.post("/predict", response_model=CreditPredictionOutput)
def predict_credit_score(data: CreditInput):
    try:
        result = predictor.predict(data)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))