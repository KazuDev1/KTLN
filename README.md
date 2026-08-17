# Dissertation Monorepo Project (Khóa Luận Tốt Nghiệp)

This repository is a monorepo containing all services and components for the graduation project. It is structured as a **source-only repository** without Git submodules, allowing anyone to clone the repo, set up environment variables, install dependencies, and start each service individually or together.

---

## Project Structure

The project comprises the following services:

*   **`backend`**: NestJS application server written in TypeScript.
*   **`frontend`**: Next.js web application interface written in TypeScript.
*   **`mobile`**: React Native mobile wallet application powered by Expo.
*   **`ekyc_service`**: eKYC Flask-based python microservice for identity verification and OCR, using ONNX/YOLO models.
*   **`fineract`**: Core financial service suite containing:
    *   `fineract-dev`: Core Apache Fineract platform (Java / Spring Boot).
    *   `fineract-s-dev`: Fineract Credit Scorecard extension and predictive service.
*   **MinIO**: Object storage managed by `backend/docker-compose.yml`.
*   **`.git-backups`**: Archived Git metadata directories of individual repositories before merging (ignored by Git).

---

## System Requirements

Before running the services, please make sure you have the following installed on your machine:

*   **Docker & Docker Compose**: Needed for containerized runtimes (MinIO, eKYC, and Fineract database dependencies).
*   **Node.js** (v18+ or v20+ recommended): For `backend`, `frontend`, and `mobile` projects.
*   **Python** (v3.11+): For `ekyc_service` and `fineract-s-dev`.
*   **Java (JDK 17)**: Recommended to build and run the `fineract-dev` project.
*   **Poetry / Pip**: For managing python dependencies.

---

## Getting Started

### 1. Clone the Repository

Clone the monorepo to your local machine:
```bash
git clone <repository-url>
cd KLTN
```

### 2. Configure Environment Variables

Create a root `.env` file from the provided `.env.example`:
```bash
cp .env.example .env
```
Configure backend storage variables in `backend/.env` (see `backend/.env.example`), including `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, and `MINIO_SECRET_KEY`.

### 3. Install Dependencies

You can install dependencies for each service individually:

#### Backend
```bash
cd backend
npm install
```

#### Frontend (`frontend`)
```bash
cd frontend
npm install
```

#### Mobile
```bash
cd mobile
npm install
```

#### eKYC Service
```bash
cd ekyc_service
# Using Poetry
poetry install
```

#### Fineract-s-Dev (Scorecard extension)
```bash
cd fineract/fineract-s-dev
pip install -r requirements.txt
```

---

## Running the Services

### 1. MinIO
MinIO is managed by the backend Docker Compose service:
```bash
docker compose -f backend/docker-compose.yml up -d minio
```
Access the console at `http://localhost:9001` with your configured credentials.

### 2. Backend
Start the NestJS backend in development mode:
```bash
cd backend
npm run start:dev
```

### 3. Frontend (`frontend`)
Start the Next.js frontend application in development mode:
```bash
cd frontend
npm run dev
```
Open your browser and navigate to `http://localhost:3000`.

### 4. Mobile Application
Launch the Expo development server:
```bash
cd mobile
npm run start
```
You can press `a` to run on an Android emulator/device or `i` for iOS.

### 5. eKYC Service
Run the eKYC Python microservice (preconfigured with Docker-Compose and Makefile):
```bash
cd ekyc_service
make dev
```
To run tests:
```bash
make test
```

### 6. Fineract Core (`fineract-dev`)
Compile and run the Spring Boot application using Gradle:
```bash
cd fineract/fineract-dev
./gradlew bootRun
```

### 7. Fineract Scorecard (`fineract-s-dev`)
Run the Django service:
```bash
cd fineract/fineract-s-dev
python manage.py runserver
```
