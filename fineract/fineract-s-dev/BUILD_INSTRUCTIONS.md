# Fineract Credit Scorecard Build Instructions

## 🎯 Overview

The `fineract-credit-scorecard` project contains:
- **`scorecard-client`**: ✅ Standalone Java client for Credit Scoring API (can build independently)
- **`scorecard-plugin`**: ❌ Fineract plugin (MUST be built within Fineract project)

## ⚠️ Important: scorecard-plugin Build Context

The `scorecard-plugin` module **CANNOT be built standalone** because it depends on:
- `org.apache.fineract.infrastructure.core.*` (from fineract-core)
- `org.apache.fineract.portfolio.loanproduct.*` (from fineract-loan)
- `org.apache.fineract.portfolio.creditscorecard.*` (from fineract's credit-scorecard module)

These are **NOT** available as Maven artifacts and must be built as part of the Fineract project.

---

## 🚀 Build Options

### Option 1: Build Scorecard Client Only (✅ Works Standalone)

```powershell
cd C:\Users\pnttm\Desktop\mobile-wallet-1\fineract-credit-scorecard
.\gradlew :scorecard-client:build
```

**Output**: `scorecard-client/build/libs/scorecard-client-<version>.jar`

**Use Case**: Integrate with Python Credit Scoring backend from any Java application.

---

### Option 2: Build Full Plugin within Fineract Project (✅ Recommended)

#### Step 1: Navigate to Fineract Root

```powershell
cd C:\Users\pnttm\Desktop\mobile-wallet-1\fineract
```

#### Step 2: Build Fineract with Credit Scorecard Module

```powershell
# Build everything including credit-scorecard
.\gradlew clean build -x test

# Or build only the credit-scorecard module
.\gradlew :fineract-credit-scorecard:build
```

#### Step 3: Locate Plugin JAR

```powershell
# Plugin JAR location
fineract/fineract-credit-scorecard/build/libs/fineract-credit-scorecard-<version>.jar
```

---

### Option 3: Deploy Plugin to Fineract (Custom Module Pattern)

#### Step 3.1: Build the Plugin

```powershell
cd C:\Users\pnttm\Desktop\mobile-wallet-1\fineract
.\gradlew :fineract-credit-scorecard:scorecard-plugin:build
```

#### Step 3.2: Copy to Fineract libs folder

```powershell
# Create libs directory if not exists
mkdir -p C:\Users\pnttm\Desktop\mobile-wallet-1\fineract\libs

# Copy plugin JAR
copy fineract-credit-scorecard\scorecard-plugin\build\libs\scorecard-plugin*.jar libs\
```

#### Step 3.3: Run Fineract with Custom Module

**Using Docker:**

```yaml
# docker-compose.yml
version: '3.8'
services:
  fineract:
    image: apache/fineract:latest
    volumes:
      - ./libs:/app/libs
    environment:
      - JAVA_TOOL_OPTIONS=-Dloader.path=/app/libs/
    ports:
      - "8080:8080"
```

**Using Gradle:**

```powershell
cd fineract
.\gradlew bootRun -Dloader.path=libs/
```

---

## 📦 Project Structure

```
fineract-credit-scorecard/
├── scorecard-client/          # ✅ Standalone Java SDK
│   ├── src/
│   └── build.gradle
├── scorecard-plugin/          # ❌ Requires Fineract context
│   ├── src/
│   │   └── main/java/org/apache/fineract/portfolio/creditscorecard/
│   │       ├── service/      # Implementation classes
│   │       └── api/          # REST controllers
│   └── build.gradle
├── app/                       # Python Django backend
├── ml/                        # ML models
└── build.gradle
```

---

## 🔧 Development Workflow

### For Plugin Development:

1. **Clone Fineract**:
   ```powershell
   git clone https://github.com/apache/fineract.git
   cd fineract
   ```

2. **Add Credit Scorecard as Submodule** (if not already included):
   ```powershell
   git submodule add https://github.com/apache/fineract-credit-scorecard.git fineract-credit-scorecard
   ```

3. **Include in Fineract settings.gradle**:
   ```groovy
   // fineract/settings.gradle
   include 'fineract-credit-scorecard'
   ```

4. **Build within Fineract**:
   ```powershell
   .\gradlew :fineract-credit-scorecard:build
   ```

### For Client Development:

1. **Standalone Build**:
   ```powershell
   cd fineract-credit-scorecard
   .\gradlew :scorecard-client:build
   ```

2. **Publish to Local Maven**:
   ```powershell
   .\gradlew :scorecard-client:publishToMavenLocal
   ```

3. **Use in Other Projects**:
   ```groovy
   dependencies {
       implementation 'org.apache.fineract:scorecard-client:1.0.0'
   }
   ```

---

## 🐍 Python Backend (Django)

The Python backend is completely independent and can be run standalone:

```powershell
# Navigate to project root
cd C:\Users\pnttm\Desktop\mobile-wallet-1\fineract-credit-scorecard

# Install dependencies
pip install -r requirements.txt

# Run migrations
python manage.py migrate

# Start server
python manage.py runserver 0.0.0.0:8000
```

**API Endpoint**: `http://localhost:8000/api/v1/predict`

---

## 🔍 Dependencies Overview

| Module | Dependencies | Can Build Standalone? |
|--------|-------------|----------------------|
| `scorecard-client` | - Jersey<br>- Gson<br>- OkHttp | ✅ Yes |
| `scorecard-plugin` | - scorecard-client<br>- **fineract-core**<br>- **fineract-loan**<br>- **fineract-credit-scorecard** (parent) | ❌ No - Requires Fineract |
| Python Backend | - Django<br>- scikit-learn<br>- pandas | ✅ Yes |

---

## 📋 Module Responsibilities

### scorecard-client
- HTTP client for Credit Scoring API
- Request/Response models
- API configuration
- **No Fineract dependencies**

### scorecard-plugin
- Fineract integration layer
- Custom loan product scoring features
- REST API controllers for Fineract
- Database entities (JPA)
- **Heavy Fineract dependencies**

### Python Backend
- ML model training
- Credit score prediction
- RESTful API server
- **No Java dependencies**

---

## ✅ Quick Start Guide

### I want to: Use the Credit Scoring API from Java
```powershell
cd fineract-credit-scorecard
.\gradlew :scorecard-client:build
# Use: scorecard-client/build/libs/scorecard-client-*.jar
```

### I want to: Integrate Credit Scoring into Fineract
```powershell
cd fineract
.\gradlew :fineract-credit-scorecard:build
# Deploy: fineract-credit-scorecard/build/libs/*.jar to Fineract
```

### I want to: Run the Credit Scoring Service
```powershell
cd fineract-credit-scorecard
pip install -r requirements.txt
python manage.py runserver
```

---

## 🐛 Troubleshooting

### Error: "package org.apache.fineract.infrastructure.core.api does not exist"

**Cause**: Trying to build `scorecard-plugin` standalone.

**Solution**: Build within Fineract project:
```powershell
cd fineract
.\gradlew :fineract-credit-scorecard:build
```

### Error: "Project with path ':fineract-core' could not be found"

**Cause**: Missing Fineract modules in `settings.gradle`.

**Solution**: Ensure you're building from Fineract root, NOT from `fineract-credit-scorecard` folder.

### Error: Build script errors (spotless, modernizer, etc.)

**Cause**: Fineract modules have plugin dependencies defined at root level.

**Solution**: Always build from Fineract project root.

---

## 📚 Additional Resources

- [Fineract Custom Modules Guide](https://cwiki.apache.org/confluence/display/FINERACT/Custom+Modules)
- [Credit Scorecard GitHub](https://github.com/apache/fineract-credit-scorecard)
- [Fineract Documentation](https://fineract.apache.org/docs/)

---

## 🎓 Summary

| What | Where | How |
|------|-------|-----|
| **Java Client** | `scorecard-client/` | `.\gradlew :scorecard-client:build` |
| **Fineract Plugin** | Build in `fineract/` | `.\gradlew :fineract-credit-scorecard:build` |
| **Python API** | Root directory | `python manage.py runserver` |

**Key Takeaway**: `scorecard-plugin` is a **Fineract extension**, not a standalone library. It must be built and deployed as part of the Fineract ecosystem.

