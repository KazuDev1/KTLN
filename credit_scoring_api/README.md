# 🚀 P2P Lending Credit Scoring API

Hệ thống AI chấm điểm và phân hạng tín dụng người vay (Credit Scoring) cho nền tảng Cho vay ngang hàng (P2P Lending), xây dựng bằng **FastAPI** và **XGBoost**.

---

## 📌 Tính năng chính

* **Dự đoán hạng tín dụng (`loan_grade`):** Quy đổi PD thành điểm 300-850 và phân loại thành 7 hạng (A, B, C, D, E, F, G).
* **Mô hình XGBoost binary:** Dự đoán xác suất vỡ nợ (`default_probability`) từ `loan_status`.
* **RESTful API với FastAPI:** Cung cấp endpoint chấm điểm thời gian thực với Pydantic Validation.
* **Tiền xử lý tự động:** API nhận VNĐ và đổi về USD theo đơn vị dataset; train đọc raw USD, One-Hot Encoding, xử lý missing data và loại bỏ dữ liệu rò rỉ (`loan_status`).

---

## 📁 Cấu trúc thư mục

```text
credit_scoring_api/
├── src/                        # Mã nguồn FastAPI và pipeline ML
│   ├── main.py                 # Entry point khởi chạy FastAPI server
│   ├── predictor.py            # Service load model và thực hiện dự đoán
│   ├── schemas.py              # Schema Pydantic cho dữ liệu đầu vào/đầu ra
│   ├── preprocess.py           # Script tham khảo preprocessing
│   ├── generate_charts.py      # Tạo và lưu biểu đồ từ model đã huấn luyện
│   └── train.py                # Huấn luyện XGBoost từ raw data
├── charts/                     # Lưu các biểu đồ sinh ra khi huấn luyện
├── data/
│   ├── raw/                    # Chứa dataset gốc (credit_risk_dataset.csv)
│   └── processed/              # Chứa dữ liệu sau khi làm sạch & mã hóa
├── models/                     # Lưu trữ Model & Artifacts
│   ├── model.joblib            # Model XGBoost đã huấn luyện
│   ├── ohe_encoder.joblib      # Encoder cho One-Hot Encoding
│   └── preprocessing_metadata.json # Feature names, median và threshold
├── requirements.txt            # Thư viện phụ thuộc
└── README.md                   # Tài liệu hướng dẫn dự án

# Tạo và kích hoạt môi trường ảo (Python 3.12+)
python -m venv .venv
.venv\Scripts\activate

# Cài đặt các thư viện cần thiết
pip install -r requirements.txt

# Huấn luyện mô hình: train.py tự đọc và xử lý dữ liệu raw
python src/train.py

# Tùy chọn: chạy riêng để tham khảo/lưu dữ liệu sau tiền xử lý
python src/preprocess.py

# Quy ước tiền tệ
# - Dataset/model: person_income là USD/năm, loan_amnt là USD
# - API: person_income là VNĐ/tháng, loan_amnt là VNĐ

# Khởi chạy FastAPI Server từ thư mục gốc project
uvicorn src.main:app --reload
Server sẽ chạy tại địa chỉ: http://127.0.0.1:8000

# Tỷ giá
# PredictorService lấy tỷ giá USD/VND từ ExchangeRate-API khi khởi động.
# Nếu API tỷ giá không khả dụng, hệ thống dùng tỷ giá dự phòng 25000 VND/USD.
# Có thể thay endpoint bằng biến môi trường EXCHANGE_RATE_API_URL.