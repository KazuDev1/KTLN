# 🇻🇳 Vietnam Credit Scoring Model

## Mục Lục
1. [Giới Thiệu](#giới-thiệu)
2. [Khám Phá Dữ Liệu](#khám-phá-dữ-liệu)
3. [Pipeline Training Model](#pipeline-training-model)
4. [Hướng Dẫn Sử Dụng](#hướng-dẫn-sử-dụng)
5. [Test Cases Postman](#test-cases-postman)

---

## Giới Thiệu

Model đánh giá tín dụng dựa trên dữ liệu P2P Lending (LendingClub 2007-2018), được tùy chỉnh cho ngữ cảnh Việt Nam.

| Thông tin | Giá trị |
|-----------|---------|
| Dataset gốc | LendingClub P2P Lending |
| Số records | 100,000+ |
| Số features | 24 (lọc từ 151) |
| Target | loan_status (Good/Bad) |
| Models | Random Forest, Gradient Boosting |
| ROC-AUC | 0.73 |

---

## Khám Phá Dữ Liệu

### 1. Dataset Ban Đầu

```
📊 Raw Dataset: 151 columns, 2M+ rows
📍 Path: zoo/data/p2p/accepted_2007_to_2018Q4.csv
```

### 2. Target Variable (Biến Mục Tiêu)

| Status | Count | Percentage | Label |
|--------|-------|------------|-------|
| Fully Paid | 70,288 | 80% | ✅ Good (1) |
| Charged Off | 17,603 | 20% | ❌ Bad (0) |
| Current/Late | - | - | ⏳ Loại bỏ |

> **Imbalanced Dataset**: Tỷ lệ Good/Bad = 80/20

### 3. Feature Selection (Chọn Đặc Trưng)

#### 🔴 Required Fields (4 fields - Bắt buộc)
| Field | Mô tả | Type | Ví dụ |
|-------|-------|------|-------|
| `loan_amnt` | Số tiền vay (USD) | number | 15000 |
| `annual_inc` | Thu nhập năm (USD) | number | 60000 |
| `dti` | Tỷ lệ nợ/thu nhập (%) | number | 20.0 |
| `purpose` | Mục đích vay | string | "debt_consolidation" |

#### 🟡 Recommended Fields (5 fields - Nên có)
| Field | Mô tả | Default | Ví dụ |
|-------|-------|---------|-------|
| `term` | Kỳ hạn vay | " 36 months" | " 60 months" |
| `emp_length` | Thâm niên việc làm | "< 1 year" | "10+ years" |
| `home_ownership` | Sở hữu nhà | "RENT" | "OWN", "MORTGAGE" |
| `delinq_2yrs` | Số lần nợ xấu 2 năm | 0 | 0, 1, 2 |
| `verification_status` | Trạng thái xác minh | "Not Verified" | "Verified" |

#### 🟢 Optional Fields (15 fields - Tùy chọn)
| Field | Mô tả | Default |
|-------|-------|---------|
| `int_rate` | Lãi suất (%) | 12.0 |
| `installment` | Số tiền trả/tháng | 0 |
| `open_acc` | Số tài khoản đang mở | 5 |
| `pub_rec` | Hồ sơ công khai (phá sản) | 0 |
| `revol_util` | Tỷ lệ sử dụng hạn mức thẻ (%) | 30.0 |
| `total_acc` | Tổng TK từng mở | 10 |
| `inq_last_6mths` | Số lần hỏi vay 6 tháng | 1 |
| `revol_bal` | Dư nợ thẻ tín dụng | 0 |
| `mort_acc` | Số khoản vay thế chấp | 0 |
| `acc_open_past_24mths` | Số TK mở 24 tháng qua | 2 |
| `pct_tl_nvr_dlq` | % TK chưa nợ xấu | 95.0 |
| `num_accts_ever_120_pd` | Số TK từng nợ >120 ngày | 0 |
| `tot_cur_bal` | Tổng dư nợ hiện tại | 0 |
| `total_rev_hi_lim` | Tổng hạn mức thẻ | 0 |
| `collections_12_mths_ex_med` | Số lần bị đòi nợ 12 tháng | 0 |

---

## Hướng Dẫn Nhập Liệu Chi Tiết

### 🔢 Các Trường Số (Numeric Fields)

| Field | Mô tả | Đơn vị | Range hợp lệ | Ví dụ |
|-------|-------|--------|--------------|-------|
| `loan_amnt` | Số tiền muốn vay | USD | 1,000 - 40,000 | 15000 |
| `annual_inc` | Thu nhập năm (trước thuế) | USD/năm | 10,000 - 500,000 | 60000 |
| `dti` | Tỷ lệ nợ trên thu nhập | % | 0 - 100 | 20.5 |
| `int_rate` | Lãi suất khoản vay | % | 5 - 30 | 12.5 |
| `installment` | Số tiền trả hàng tháng | USD/tháng | 30 - 1,500 | 450 |
| `open_acc` | Số tài khoản tín dụng đang mở | số lượng | 0 - 50 | 5 |
| `pub_rec` | Số hồ sơ công khai (phá sản) | số lượng | 0 - 10 | 0 |
| `revol_util` | % sử dụng hạn mức thẻ tín dụng | % | 0 - 100 | 35.5 |
| `total_acc` | Tổng số tài khoản từng mở | số lượng | 1 - 100 | 15 |
| `inq_last_6mths` | Số lần hỏi vay trong 6 tháng | số lượng | 0 - 20 | 2 |
| `delinq_2yrs` | Số lần nợ xấu trong 2 năm | số lượng | 0 - 15 | 0 |
| `revol_bal` | Dư nợ thẻ tín dụng hiện tại | USD | 0 - 500,000 | 5000 |
| `mort_acc` | Số khoản vay thế chấp | số lượng | 0 - 20 | 1 |
| `acc_open_past_24mths` | Số TK mở trong 24 tháng qua | số lượng | 0 - 50 | 3 |
| `pct_tl_nvr_dlq` | % tài khoản chưa bao giờ nợ xấu | % | 0 - 100 | 95.0 |
| `num_accts_ever_120_pd` | Số TK từng quá hạn >120 ngày | số lượng | 0 - 30 | 0 |
| `tot_cur_bal` | Tổng dư nợ hiện tại tất cả TK | USD | 0 - 3,000,000 | 50000 |
| `total_rev_hi_lim` | Tổng hạn mức thẻ tín dụng | USD | 0 - 1,000,000 | 20000 |
| `collections_12_mths_ex_med` | Số lần bị đòi nợ trong 12 tháng | số lượng | 0 - 10 | 0 |

---

### 📝 Các Trường Chữ (Categorical Fields)

#### 1. `term` - Kỳ hạn vay
| Giá trị hợp lệ | Ý nghĩa |
|----------------|---------|
| `" 36 months"` | Vay 3 năm (có dấu cách ở đầu!) |
| `" 60 months"` | Vay 5 năm (có dấu cách ở đầu!) |

> ⚠️ **Lưu ý**: Giá trị phải có dấu cách ở đầu như trong dataset gốc

---

#### 2. `emp_length` - Thâm niên làm việc
| Giá trị hợp lệ | Ý nghĩa |
|----------------|---------|
| `"< 1 year"` | Dưới 1 năm |
| `"1 year"` | 1 năm |
| `"2 years"` | 2 năm |
| `"3 years"` | 3 năm |
| `"4 years"` | 4 năm |
| `"5 years"` | 5 năm |
| `"6 years"` | 6 năm |
| `"7 years"` | 7 năm |
| `"8 years"` | 8 năm |
| `"9 years"` | 9 năm |
| `"10+ years"` | 10 năm trở lên |

---

#### 3. `home_ownership` - Tình trạng sở hữu nhà
| Giá trị hợp lệ | Ý nghĩa | Mô tả |
|----------------|---------|-------|
| `"RENT"` | Thuê nhà | Đang thuê, không sở hữu |
| `"OWN"` | Sở hữu | Có nhà riêng, đã trả hết |
| `"MORTGAGE"` | Thế chấp | Có nhà đang trả góp |

---

#### 4. `purpose` - Mục đích vay
| Giá trị hợp lệ | Ý nghĩa | Rủi ro |
|----------------|---------|--------|
| `"debt_consolidation"` | Hợp nhất nợ | Thấp ⬇️ |
| `"credit_card"` | Trả nợ thẻ tín dụng | Thấp ⬇️ |
| `"home_improvement"` | Sửa chữa nhà | Thấp ⬇️ |
| `"major_purchase"` | Mua sắm lớn | Trung bình |
| `"car"` | Mua xe | Trung bình |
| `"medical"` | Chi phí y tế | Trung bình |
| `"moving"` | Chi phí chuyển nhà | Trung bình |
| `"vacation"` | Du lịch | Cao ⬆️ |
| `"house"` | Mua nhà | Cao ⬆️ |
| `"wedding"` | Đám cưới | Cao ⬆️ |
| `"small_business"` | Kinh doanh nhỏ | Rất cao ⬆️⬆️ |
| `"renewable_energy"` | Năng lượng tái tạo | Cao ⬆️ |
| `"other"` | Mục đích khác | Cao ⬆️ |

---

#### 5. `verification_status` - Trạng thái xác minh thu nhập
| Giá trị hợp lệ | Ý nghĩa | Điểm rủi ro |
|----------------|---------|-------------|
| `"Verified"` | Đã xác minh | Tốt nhất ✅ |
| `"Source Verified"` | Nguồn đã xác minh | Tốt ✅ |
| `"Not Verified"` | Chưa xác minh | Rủi ro hơn ⚠️ |

---

### 📊 Bảng Tóm Tắt Tất Cả Fields

| # | Field | Type | Bắt buộc | Giá trị mẫu |
|---|-------|------|----------|-------------|
| 1 | `loan_amnt` | number | ✅ Bắt buộc | `15000` |
| 2 | `annual_inc` | number | ✅ Bắt buộc | `60000` |
| 3 | `dti` | number | ✅ Bắt buộc | `20.0` |
| 4 | `purpose` | string | ✅ Bắt buộc | `"debt_consolidation"` |
| 5 | `term` | string | 🟡 Nên có | `" 36 months"` |
| 6 | `emp_length` | string | 🟡 Nên có | `"5 years"` |
| 7 | `home_ownership` | string | 🟡 Nên có | `"RENT"` |
| 8 | `delinq_2yrs` | number | 🟡 Nên có | `0` |
| 9 | `verification_status` | string | 🟡 Nên có | `"Verified"` |
| 10 | `int_rate` | number | 🟢 Tùy chọn | `12.5` |
| 11 | `installment` | number | 🟢 Tùy chọn | `450` |
| 12 | `open_acc` | number | 🟢 Tùy chọn | `5` |
| 13 | `pub_rec` | number | 🟢 Tùy chọn | `0` |
| 14 | `revol_util` | number | 🟢 Tùy chọn | `30.0` |
| 15 | `total_acc` | number | 🟢 Tùy chọn | `10` |
| 16 | `inq_last_6mths` | number | 🟢 Tùy chọn | `1` |
| 17 | `revol_bal` | number | 🟢 Tùy chọn | `5000` |
| 18 | `mort_acc` | number | 🟢 Tùy chọn | `0` |
| 19 | `acc_open_past_24mths` | number | 🟢 Tùy chọn | `2` |
| 20 | `pct_tl_nvr_dlq` | number | 🟢 Tùy chọn | `95.0` |
| 21 | `num_accts_ever_120_pd` | number | 🟢 Tùy chọn | `0` |
| 22 | `tot_cur_bal` | number | 🟢 Tùy chọn | `50000` |
| 23 | `total_rev_hi_lim` | number | 🟢 Tùy chọn | `20000` |
| 24 | `collections_12_mths_ex_med` | number | 🟢 Tùy chọn | `0` |

---

### 🔍 Ví Dụ JSON Hoàn Chỉnh

```json
{
    "loan_amnt": 15000,
    "annual_inc": 60000,
    "dti": 20.0,
    "purpose": "debt_consolidation",
    "term": " 36 months",
    "emp_length": "5 years",
    "home_ownership": "RENT",
    "delinq_2yrs": 0,
    "verification_status": "Verified",
    "int_rate": 12.5,
    "installment": 450,
    "open_acc": 5,
    "pub_rec": 0,
    "revol_util": 30.0,
    "total_acc": 10,
    "inq_last_6mths": 1,
    "revol_bal": 5000,
    "mort_acc": 0,
    "acc_open_past_24mths": 2,
    "pct_tl_nvr_dlq": 95.0,
    "num_accts_ever_120_pd": 0,
    "tot_cur_bal": 50000,
    "total_rev_hi_lim": 20000,
    "collections_12_mths_ex_med": 0
}
```

### 4. Feature Importance (Top 10)

| Rank | Feature | Importance | Giải thích |
|------|---------|------------|------------|
| 1 | `int_rate` | 27.2% | Lãi suất cao = Rủi ro cao |
| 2 | `term` | 16.0% | Vay dài hạn = Rủi ro cao hơn |
| 3 | `dti` | 5.9% | Nợ/thu nhập cao = Khó trả |
| 4 | `acc_open_past_24mths` | 5.8% | Mở nhiều TK = Cần tiền |
| 5 | `tot_cur_bal` | 4.6% | Tổng nợ hiện tại |
| 6 | `total_rev_hi_lim` | 4.3% | Hạn mức thẻ |
| 7 | `installment` | 4.3% | Số tiền trả hàng tháng |
| 8 | `loan_amnt` | 4.0% | Vay lớn = Rủi ro |
| 9 | `annual_inc` | 3.7% | Thu nhập cao = Ít rủi ro |
| 10 | `revol_util` | 3.6% | Sử dụng nhiều hạn mức |

---

## Pipeline Training Model

```
┌─────────────────────────────────────────────────────────────────────┐
│                    TRAINING PIPELINE                                │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐     │
│  │  1.LOAD  │───▶│ 2.FILTER │───▶│3.PREPROC │───▶│ 4.TRAIN  │     │
│  │   DATA   │    │   DATA   │    │   DATA   │    │  MODELS  │     │
│  └──────────┘    └──────────┘    └──────────┘    └──────────┘     │
│       │               │               │               │            │
│       ▼               ▼               ▼               ▼            │
│  100K rows       87K rows        Scaled &       RF & GB           │
│  151 cols        24 cols         Encoded        Classifiers       │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

### Step 1: Load Data
```python
# Load 100K rows từ CSV
df_raw = pd.read_csv('zoo/data/p2p/accepted_2007_to_2018Q4.csv', nrows=100000)
# Output: 100,000 rows x 151 columns
```

### Step 2: Filter Data
```python
# Chọn 24 columns phù hợp Việt Nam
SELECTED_COLUMNS = ['loan_amnt', 'term', 'annual_inc', ...]

# Lọc chỉ Fully Paid + Charged Off
df = df[df['loan_status'].isin(['Fully Paid', 'Charged Off'])]

# Tạo binary target
df['target'] = (df['loan_status'] == 'Fully Paid').astype(int)
# Output: 87,891 rows x 24 columns
```

### Step 3: Preprocessing
```python
# 3.1 Fill missing values
df['emp_length'].fillna('< 1 year')
df['home_ownership'].fillna('RENT')
df[numeric_cols].fillna(median)

# 3.2 Encode categorical
label_encoders = {}
for col in ['term', 'emp_length', 'home_ownership', 'purpose', 'verification_status']:
    le = LabelEncoder()
    df[col] = le.fit_transform(df[col])
    label_encoders[col] = le

# 3.3 Scale numeric
scaler = StandardScaler()
df[numeric_cols] = scaler.fit_transform(df[numeric_cols])

# Save stats for prediction
numeric_stats = {col: {'mean': mean, 'std': std}}
```

### Step 4: Train Models
```python
# Split data
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2)

# Train Random Forest
rf_model = RandomForestClassifier(n_estimators=100, max_depth=10)
rf_model.fit(X_train, y_train)
# ROC-AUC: 0.7305

# Train Gradient Boosting
gb_model = GradientBoostingClassifier(n_estimators=100, max_depth=5)
gb_model.fit(X_train, y_train)
# ROC-AUC: 0.7325
```

### Step 5: Save Artifacts
```
zoo/models/vietnam/
├── rf_classifier_vietnam.joblib      # Random Forest model
├── gb_classifier_vietnam.joblib      # Gradient Boosting model
├── label_encoders_vietnam.joblib     # Encoders cho categorical
├── categorical_vietnam.joblib        # Danh sách categorical columns
├── columns_vietnam.joblib            # Thứ tự columns
└── numeric_stats_vietnam.joblib      # Mean/std cho scaling
```

---

## Hướng Dẫn Sử Dụng

### 1. Docker Deployment

```bash
# Build và start
cd c:\pj\fullstack-wallet\fineract-s-dev
docker-compose build
docker-compose up -d

# Xem logs
docker-compose logs -f app
```

### 2. API Endpoints

| Method | Endpoint | Mô tả |
|--------|----------|-------|
| GET | `/api/v1/algorithms` | List algorithms |
| GET | `/api/v1/datasets` | List datasets |
| POST | `/api/v1/algorithms/predict` | Dự đoán |

### 3. Swagger UI

```
http://localhost:8000/api-docs/swagger-ui
```

### 4. Python SDK

```python
from ml.vietnam_classifier import VietnamRandomForestClassifier

clf = VietnamRandomForestClassifier()
result = clf.compute_prediction({
    'loan_amnt': 15000,
    'annual_inc': 60000,
    'dti': 20.0,
    'purpose': 'credit_card'
})

print(result)
# {'probability': 0.77, 'label': 'good', 'color': '#2ecc71'}
```

---

## Test Cases Postman

> **Import file**: `Vietnam-Credit-Scoring.postman_collection.json`

### Test Case 1: Khách Hàng Tốt (Full 24 Fields)

**Scenario**: Nhân viên văn phòng, thu nhập ổn định, lịch sử tín dụng tốt

```json
POST /api/v1/algorithms/predict?classifier=VietnamRandomForestClassifier&dataset=vietnam&version=1.0.0

{
    "loan_amnt": 15000,
    "annual_inc": 80000,
    "dti": 10.0,
    "purpose": "debt_consolidation",
    "term": " 36 months",
    "emp_length": "10+ years",
    "home_ownership": "OWN",
    "delinq_2yrs": 0,
    "verification_status": "Verified",
    "int_rate": 8.0,
    "installment": 470,
    "open_acc": 8,
    "pub_rec": 0,
    "revol_util": 15.0,
    "total_acc": 20,
    "inq_last_6mths": 0,
    "revol_bal": 3000,
    "mort_acc": 1,
    "acc_open_past_24mths": 1,
    "pct_tl_nvr_dlq": 100.0,
    "num_accts_ever_120_pd": 0,
    "tot_cur_bal": 80000,
    "total_rev_hi_lim": 25000,
    "collections_12_mths_ex_med": 0
}

// Expected: probability > 0.85, label = "good"
```

---

### Test Case 2: Khách Hàng Rủi Ro Cao (Full 24 Fields)

**Scenario**: Mới đi làm, nợ nhiều, lịch sử xấu

```json
POST /api/v1/algorithms/predict?classifier=VietnamGradientBoostingClassifier&dataset=vietnam&version=1.0.0

{
    "loan_amnt": 35000,
    "annual_inc": 35000,
    "dti": 40.0,
    "purpose": "small_business",
    "term": " 60 months",
    "emp_length": "< 1 year",
    "home_ownership": "RENT",
    "delinq_2yrs": 4,
    "verification_status": "Not Verified",
    "int_rate": 28.0,
    "installment": 1100,
    "open_acc": 2,
    "pub_rec": 2,
    "revol_util": 95.0,
    "total_acc": 4,
    "inq_last_6mths": 6,
    "revol_bal": 20000,
    "mort_acc": 0,
    "acc_open_past_24mths": 4,
    "pct_tl_nvr_dlq": 50.0,
    "num_accts_ever_120_pd": 3,
    "tot_cur_bal": 25000,
    "total_rev_hi_lim": 21000,
    "collections_12_mths_ex_med": 2
}

// Expected: probability < 0.3, label = "bad"
```

---

### Test Case 3: Khách Hàng Trung Bình (Full 24 Fields)

**Scenario**: Có việc làm, một ít nợ, lịch sử bình thường

```json
POST /api/v1/algorithms/predict?classifier=VietnamRandomForestClassifier&dataset=vietnam&version=1.0.0

{
    "loan_amnt": 20000,
    "annual_inc": 55000,
    "dti": 25.0,
    "purpose": "credit_card",
    "term": " 36 months",
    "emp_length": "3 years",
    "home_ownership": "RENT",
    "delinq_2yrs": 1,
    "verification_status": "Source Verified",
    "int_rate": 15.0,
    "installment": 700,
    "open_acc": 5,
    "pub_rec": 0,
    "revol_util": 50.0,
    "total_acc": 12,
    "inq_last_6mths": 2,
    "revol_bal": 8000,
    "mort_acc": 0,
    "acc_open_past_24mths": 3,
    "pct_tl_nvr_dlq": 85.0,
    "num_accts_ever_120_pd": 0,
    "tot_cur_bal": 30000,
    "total_rev_hi_lim": 16000,
    "collections_12_mths_ex_med": 0
}

// Expected: probability 0.6-0.75, label = "good" or "moderate"
```

---

### Test Case 4: Sinh Viên Mới Ra Trường

**Scenario**: Ít lịch sử tín dụng, thu nhập thấp

```json
POST /api/v1/algorithms/predict?classifier=VietnamGradientBoostingClassifier&dataset=vietnam&version=1.0.0

{
    "loan_amnt": 5000,
    "annual_inc": 30000,
    "dti": 15.0,
    "purpose": "car",
    "term": " 36 months",
    "emp_length": "< 1 year",
    "home_ownership": "RENT",
    "delinq_2yrs": 0,
    "verification_status": "Not Verified",
    "int_rate": 18.0,
    "installment": 180,
    "open_acc": 1,
    "pub_rec": 0,
    "revol_util": 10.0,
    "total_acc": 2,
    "inq_last_6mths": 3,
    "revol_bal": 500,
    "mort_acc": 0,
    "acc_open_past_24mths": 2,
    "pct_tl_nvr_dlq": 100.0,
    "num_accts_ever_120_pd": 0,
    "tot_cur_bal": 1000,
    "total_rev_hi_lim": 2000,
    "collections_12_mths_ex_med": 0
}

// Expected: probability 0.5-0.7, label = "moderate" or "good"
```

---

### Test Case 5: Chủ Doanh Nghiệp Nhỏ

**Scenario**: Thu nhập cao nhưng mục đích vay rủi ro

```json
POST /api/v1/algorithms/predict?classifier=VietnamRandomForestClassifier&dataset=vietnam&version=1.0.0

{
    "loan_amnt": 30000,
    "annual_inc": 120000,
    "dti": 20.0,
    "purpose": "small_business",
    "term": " 60 months",
    "emp_length": "5 years",
    "home_ownership": "MORTGAGE",
    "delinq_2yrs": 0,
    "verification_status": "Verified",
    "int_rate": 12.0,
    "installment": 670,
    "open_acc": 10,
    "pub_rec": 0,
    "revol_util": 35.0,
    "total_acc": 25,
    "inq_last_6mths": 1,
    "revol_bal": 15000,
    "mort_acc": 2,
    "acc_open_past_24mths": 2,
    "pct_tl_nvr_dlq": 95.0,
    "num_accts_ever_120_pd": 0,
    "tot_cur_bal": 200000,
    "total_rev_hi_lim": 50000,
    "collections_12_mths_ex_med": 0
}

// Expected: probability > 0.75, label = "good"
```

---

### Test Case 6: Vay Sửa Nhà (Có Thế Chấp)

**Scenario**: Có nhà thế chấp, lịch sử tốt

```json
POST /api/v1/algorithms/predict?classifier=VietnamGradientBoostingClassifier&dataset=vietnam&version=1.0.0

{
    "loan_amnt": 25000,
    "annual_inc": 90000,
    "dti": 18.0,
    "purpose": "home_improvement",
    "term": " 36 months",
    "emp_length": "8 years",
    "home_ownership": "MORTGAGE",
    "delinq_2yrs": 0,
    "verification_status": "Verified",
    "int_rate": 9.5,
    "installment": 800,
    "open_acc": 7,
    "pub_rec": 0,
    "revol_util": 20.0,
    "total_acc": 18,
    "inq_last_6mths": 0,
    "revol_bal": 4000,
    "mort_acc": 1,
    "acc_open_past_24mths": 1,
    "pct_tl_nvr_dlq": 100.0,
    "num_accts_ever_120_pd": 0,
    "tot_cur_bal": 180000,
    "total_rev_hi_lim": 30000,
    "collections_12_mths_ex_med": 0
}

// Expected: probability > 0.9, label = "good"
```

---

## Response Format

```json
{
    "probability": 0.85,        // Xác suất "good" (0-1)
    "probability_bad": 0.15,    // Xác suất "bad" (0-1)
    "label": "good",            // "good" | "moderate" | "bad"
    "color": "#2ecc71",         // Green | Orange | Red
    "method": "VietnamRandomForestClassifier",
    "request_id": 123
}
```

| Probability | Label | Color | Ý nghĩa |
|-------------|-------|-------|---------|
| > 0.7 | good | 🟢 #2ecc71 | Duyệt |
| 0.5 - 0.7 | moderate | 🟡 #f39c12 | Cần xem xét |
| < 0.5 | bad | 🔴 #e74c3c | Từ chối |

---

## Files Quan Trọng

| File | Mô tả |
|------|-------|
| `ml/vietnam_credit_scoring.ipynb` | Jupyter notebook khám phá data |
| `ml/train_vietnam_model.py` | Script training |
| `ml/vietnam_classifier.py` | Classifier classes |
| `Vietnam-Credit-Scoring.postman_collection.json` | Postman collection |
| `VIETNAM_DOCKER_GUIDE.md` | Hướng dẫn Docker |
