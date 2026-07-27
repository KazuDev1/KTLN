# 🚀 P2P Lending Credit Scoring API

Hệ thống AI chấm điểm và phân hạng tín dụng người vay (Credit Scoring) cho nền tảng Cho vay ngang hàng (P2P Lending), xây dựng bằng **FastAPI** và **XGBoost**.

---

## 📌 Tính năng chính

* **Dự đoán hạng tín dụng (`loan_grade`):** Phân loại rủi ro khách hàng thành 7 hạng (A, B, C, D, E, F, G).
* **Mô hình XGBoost Multi-class:** Đạt độ chính xác **~95%** trên tập dữ liệu kiểm thử.
* **RESTful API với FastAPI:** Cung cấp endpoint chấm điểm thời gian thực với Pydantic Validation.
* **Tiền xử lý tự động:** Quy đổi tiền tệ (USD -> VNĐ), One-Hot Encoding, xử lý missing data và loại bỏ dữ liệu rò rỉ (`loan_status`).

---

## 📁 Cấu trúc thư mục

```text
credit_scoring_api/
├── app/                        # Mã nguồn FastAPI
│   ├── main.py                 # Entry point khởi chạy FastAPI server
│   ├── predictor.py            # Service load model và thực hiện dự đoán
│   ├── schemas.py              # Schema Pydantic cho dữ liệu đầu vào/đầu ra
│   └── config.py               # Cấu hình ứng dụng
├── data/
│   ├── raw/                    # Chứa dataset gốc (credit_risk_dataset.csv)
│   └── processed/              # Chứa dữ liệu sau khi làm sạch & mã hóa
├── models/                     # Lưu trữ Model & Artifacts
│   ├── xgb_credit_model.json   # Model XGBoost đã huấn luyện
│   ├── ohe_encoder.joblib      # Encoder cho One-Hot Encoding
│   └── model_metadata.json     # Metadata cấu hình tính toán
├── src/                        # Pipeline Machine Learning
│   ├── preprocess.py           # Script làm sạch, biến đổi dữ liệu & chia tập Train/Test
│   └── train.py                # Script huấn luyện mô hình XGBoost
├── requirements.txt            # Thư viện phụ thuộc
└── README.md                   # Tài liệu hướng dẫn dự án

# Tạo và kích hoạt môi trường ảo (Python 3.12+)
python -m venv .venv
.venv\Scripts\activate

# Cài đặt các thư viện cần thiết
pip install -r requirements.txt

# 1. Làm sạch và biến đổi dữ liệu
python src/preprocess.py

# 2. Huấn luyện mô hình XGBoost
python src/train.py

# 3. Khởi chạy FastAPI Server
uvicorn app.main:app --reload
Server sẽ chạy tại địa chỉ: http://127.0.0.1:8000