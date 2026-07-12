# Quick Start Guide

## ⚡ TL;DR

```powershell
# Build Java Client (Standalone) ✅
.\gradlew :scorecard-client:build

# Build Plugin (Requires Fineract) ❌
cd ..\fineract
.\gradlew :fineract-credit-scorecard:build

# Run Python API ✅
# First: python3 -m venv venv && source venv/bin/activate
# Then: pip install -r requirements.txt
python3 manage.py runserver
```

---

## 📦 What Can Build Where?

| Module | Location | Command | Status |
|--------|----------|---------|--------|
| **Java Client** | This folder | `.\gradlew :scorecard-client:build` | ✅ Works |
| **Fineract Plugin** | `../fineract/` | `.\gradlew :fineract-credit-scorecard:build` | ⚠️ Fineract context required |unserver` | ✅ Works |

---

## 🎯 I Want To...

### Use Credit Scoring API from Java

```powershell
.\gradlew :scorecard-client:build
```
| **Python Backend** | This folder | `python manage.py r

**Output**: `scorecard-client/build/libs/scorecard-client-*.jar`

**Usage**:
```java
import org.apache.fineract.credit.scorecard.*;

Configuration config = new Configuration();
config.setBasePath("http://localhost:8000");

AlgorithmsApi api = new AlgorithmsApi();
api.setApiClient(new ApiClient(config));

PredictionResponse response = api.predictPost(requestData);
```

### Integrate with Fineract

```powershell
# Must build from Fineract root
cd C:\Users\pnttm\Desktop\mobile-wallet-1\fineract
.\gradlew :fineract-credit-scorecard:build
```

### Run the ML Service

```bash
# Install system dependencies (Debian/Ubuntu)
sudo apt update
sudo apt install -y python3-venv python3-dev pkg-config default-libmysqlclient-dev build-essential

# Create and activate virtual environment (recommended)
python3 -m venv venv
source venv/bin/activate  # On Linux/Mac
# Or: venv\Scripts\activate  # On Windows

# Install dependencies
pip install --upgrade pip
pip install -r requirements.txt

# Run migrations
python manage.py migrate

# Start server
python manage.py runserver 
```

**Test API**:
```powershell
curl -X POST http://localhost:8000/api/v1/predict `
  -H "Content-Type: application/json" `
  -d '{"features": [...]}'
```

---

## 🚫 Common Errors

### ❌ Error: "The virtual environment was not created successfully because ensurepip is not available"

**Cause**: Missing `python3-venv` package on Debian/Ubuntu systems

**Solution**:
```bash
# Install python3-venv package (replace 3.12 with your Python version)
sudo apt install python3.12-venv

# Or for general Python 3:
sudo apt install python3-venv

# Then create virtual environment
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

### ❌ Error: "pkg-config: not found" or "Can not find valid pkg-config name" when installing mysqlclient

**Cause**: Missing system packages required to build `mysqlclient` Python package

**Solution**:
```bash
# Install required system packages
sudo apt update
sudo apt install -y python3-dev pkg-config default-libmysqlclient-dev build-essential

# If using MariaDB instead of MySQL:
# sudo apt install -y libmariadb-dev

# Then retry installing Python dependencies
source venv/bin/activate  # Activate venv if not already active
pip install --upgrade pip
pip install -r requirements.txt
```

### ❌ Error: "ModuleNotFoundError: No module named 'django'"

**Cause**: Django dependencies not installed or virtual environment not activated

**Solution**:
```bash
# Create virtual environment if not exists
python3 -m venv venv

# Activate virtual environment
source venv/bin/activate  # Linux/Mac
# Or: venv\Scripts\activate  # Windows

# Install dependencies
pip install -r requirements.txt

# Then run server
python3 manage.py runserver
```

### ❌ Error: "Invalid HTTP_HOST header: 'host.docker.internal:8000'. You may need to add 'host.docker.internal' to ALLOWED_HOSTS."

**Cause**: Django server nhận request từ Docker container thông qua hostname `host.docker.internal` nhưng host này chưa được thêm vào ALLOWED_HOSTS

**Solution**:
File `server/settings.py` đã được cấu hình sẵn với `host.docker.internal` trong ALLOWED_HOSTS. Nếu vẫn gặp lỗi, kiểm tra:
- Đảm bảo `host.docker.internal` có trong giá trị mặc định của ALLOWED_HOSTS trong `server/settings.py`
- Hoặc set biến môi trường: `ALLOWED_HOSTS=localhost,127.0.0.1,host.docker.internal`
- Khởi động lại Django server sau khi thay đổi

### ❌ Error: "Value in category 'purpose' not found in LabelEncoder" hoặc "y contains previously unseen labels"

**Cause**: Dữ liệu đầu vào không hợp lệ - giá trị trong các trường categorical không khớp với các giá trị đã được train trong model

**Solution**:
Đảm bảo dữ liệu đầu vào sử dụng đúng các giá trị đã được train:
- **purpose**: phải là một trong: 'business', 'car', 'domestic appliances', 'education', 'furniture/equipment', 'radio/TV', 'repairs', 'vacation/others'
- **housing**: phải có trong request (ví dụ: 'own', 'rent', 'free')
- **sex**: phải có trong request (ví dụ: 'male', 'female')

**Ví dụ request hợp lệ**:
```json
{
  "duration": 12,
  "purpose": "car",
  "credit_amount": 5000,
  "housing": "own",
  "sex": "male"
}
```

### ❌ Error: "package org.apache.fineract.infrastructure does not exist"

**Trying to build**: `scorecard-plugin` standalone  
**Fix**: Build from Fineract project root

### ✅ Solution

```powershell
cd ..\fineract
.\gradlew :fineract-credit-scorecard:scorecard-plugin:build
```

---

## 📖 More Details

See [BUILD_INSTRUCTIONS.md](BUILD_INSTRUCTIONS.md) for comprehensive guide.
