# SentinelAI — AI-Powered Fraud Detection & Transaction Monitoring System

A full-stack, production-style fraud detection and transaction monitoring web application built with **React + Vite + Tailwind CSS + Recharts**, **FastAPI + SQLAlchemy + SQLite**, and a genuine **Scikit-learn ensemble ML pipeline** (**Random Forest Classifier + Isolation Forest**).

> **Educational Disclaimer:** The included dataset and seeded transactions are **synthetically generated** for educational demonstration, final-year project presentation, and software testing. Model predictions **do not** represent real-world banking fraud determinations.

---

## Key Features

- **Authentication & Role-Based Security**:
  - JWT authentication (`HS256`) with configurable expiration (`JWT_EXPIRE_MINUTES`).
  - Bcrypt password hashing (no plain-text passwords stored).
  - Real logout token revocation (`revoked_tokens` table in SQLite).
  - User registration, login, forgot password & single-use hashed reset token workflow, profile update, and change password.
  - Strict backend RBAC (`admin` vs `user`) and user data isolation (normal users only view/analyze/export their own records).
  - Rate limiting (`slowapi`), CORS allowlist, security headers, and upload validation.
- **Interactive Fintech Dashboard**:
  - Live database-driven KPIs: Total Transactions, Normal, Suspicious, Fraud Detection Rate, Total Amount Analyzed, and Open Alerts.
  - Daily & Monthly interactive trend charts, Transaction Type Distribution donut chart, Channel Risk Exposure bar chart, and clickable Recent Transactions table.
- **AI Fraud Detection Engine (Dual ML Ensemble)**:
  - Automated preprocessing (`SimpleImputer` for missing numeric/categorical values, `OneHotEncoder`, `StandardScaler`).
  - Engineered features: `log_amount`, `amount_to_avg_ratio`, `is_night_tx`, `is_weekend`, `high_risk_merchant`, `velocity_risk`, `international_new_device`, `distance_log`, cyclical hour encodings (`hour_sin`, `hour_cos`).
  - **Random Forest Classifier (70% weight)** + **Isolation Forest Anomaly Detector (30% weight)** producing a 0–100 risk score and **human-readable explainability reasons**.
  - Versioned artifacts saved under `models/<version>/` with full metrics (Accuracy, Precision, Recall, F1-Score, ROC-AUC, Confusion Matrix, Feature Importances).
- **Transaction Analysis & Batch CSV Forensics**:
  - Individual transaction analysis with quick presets (Normal, Borderline, High Risk).
  - Drag-and-drop CSV batch upload with validation, downloadable sample CSV template, summary stats, and row-level results preview.
  - Full searchable, filterable, sortable, paginated transactions ledger + CSV report export.
- **Fraud Alert System**:
  - Automatic alert creation based on configurable DB-backed thresholds (`suspicious_threshold`, `high_risk_threshold`).
  - Severity levels (`Medium`, `High`, `Critical`), status workflow (`Open`, `Reviewing`, `Resolved`, `False Positive`), and admin investigation notes.
- **Analytics & ML Performance Reports**:
  - Weekly & monthly fraud trends, transaction volume, risk score histogram, hourly fraud pattern, merchant category risk breakdown, and active ML model evaluation report with Confusion Matrix and Feature Importances.
- **Admin Console** (backend-protected):
  - Manage user accounts (activate/deactivate, change role).
  - Update configurable risk thresholds.
  - Monitor highest-risk suspicious transactions across all accounts.
  - Train new versioned ML models with custom hyperparameters and switch/rollback active versions.
  - Inspect chronological security audit logs.

---

## Project Structure

```text
AI_Fraud_Detection/
├── backend/
│   ├── app/
│   │   ├── main.py                # FastAPI entrypoint, middleware, lifespan seeding
│   │   ├── config.py              # Pydantic environment settings
│   │   ├── auth/                  # Bcrypt, JWT, RBAC guards, rate limiter
│   │   ├── database/              # SQLAlchemy SQLite engine & session
│   │   ├── models/                # ORM entities (User, Transaction, Alert, ModelVersion, etc.)
│   │   ├── schemas/               # Pydantic request/response validators
│   │   ├── routes/                # auth, transactions, alerts, analytics, admin APIs
│   │   ├── services/              # Seeding, serialization, thresholds, audit logging
│   │   └── ml/                    # Synthetic generator, features, trainer, predictor
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/            # Layout, ProtectedRoute, reusable UI & modals
│   │   ├── context/               # AuthContext, ToastContext
│   │   ├── pages/                 # Login, Dashboard, Analyze, Transactions, Alerts, Analytics, Admin, Profile
│   │   ├── services/              # Axios client with JWT interceptor
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   ├── package.json
│   ├── vite.config.js
│   ├── tailwind.config.js
│   └── postcss.config.js
├── dataset/                       # Generated synthetic labeled CSV dataset
├── models/                        # Versioned joblib artifacts + metadata.json + active_model.json
├── legacy_streamlit/              # Original Streamlit prototype preserved for reference
├── .env.example
├── .gitignore
└── README.md
```

---

## Baseline ML Evaluation (Model `v1.0.0` on Synthetic Holdout Split)

Trained on `dataset/transactions_synthetic.csv` (6,000 rows, 7.5% fraud rate, 80/20 stratified split, missing-value imputation active):

| Metric | Ensemble (Active) | Random Forest (70%) | Isolation Forest (30%) |
| --- | ---: | ---: | ---: |
| Accuracy | **99.50%** | 99.42% | 96.00% |
| Precision | **95.65%** | 93.68% | 71.00% |
| Recall | **97.78%** | 98.89% | 78.89% |
| F1-Score | **96.70%** | 96.22% | 74.74% |
| ROC-AUC | **99.98%** | 99.99% | 97.65% |

*Ensemble Confusion Matrix (1,200 test samples):* TN = 1,106, FP = 4, FN = 2, TP = 88.

---

## Setup & Exact Run Commands

### 1. Environment Configuration (Optional)
Copy `.env.example` to `.env` if you want to customize secrets, CORS origins, or demo credentials:
```powershell
Copy-Item .env.example .env
```

### Single-Server Mode (Recommended — Backend + Frontend Combined!)
The built React app (`frontend/dist/`) is mounted directly inside FastAPI, so you can run **both** frontend and backend from **one single server**:

```powershell
# Double-click start_app.bat, OR run:
cd C:\Users\HP\OneDrive\Desktop\AI_Fraud_Detection\backend
..\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
- Unified App URL: `http://127.0.0.1:8000`
- Interactive Swagger Docs: `http://127.0.0.1:8000/docs`
- Rebuild frontend after UI edits: `cd frontend && npm run build`

### Development Mode (2 Separate Terminals)
### 2. Backend Setup & Run (Terminal 1)
From the project root (`AI_Fraud_Detection`):
```powershell
# Activate virtual environment
.\venv\Scripts\Activate.ps1

# Install backend dependencies (if not already installed)
# Note: SQLAlchemy 2.0.x is recommended on Windows environments with strict DLL policies
pip install -r backend\requirements.txt

# Start the FastAPI server (auto-creates SQLite DB, trains/loads ML model, seeds demo data)
cd backend
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
- API Base URL: `http://127.0.0.1:8000`
- Interactive Swagger Docs: `http://127.0.0.1:8000/docs`

### 3. Frontend Setup & Run (Terminal 2)
From the project root (`AI_Fraud_Detection`):
```powershell
cd frontend
npm install
npm run dev
```
- Frontend App URL: `http://localhost:5173`
- Vite automatically proxies `/api` requests to `http://127.0.0.1:8000`.

### 4. Production Frontend Build
```powershell
cd frontend
npm run build
```

---

## Demo Accounts (Seeded Automatically)

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@sentinelai.demo` | `Admin@12345` |
| **Normal User (Analyst)** | `analyst@sentinelai.demo` | `User@12345` |

*For local testing without an SMTP server, `ENABLE_DEMO_RESET_TOKEN=true` displays the generated single-use password reset token directly in the Forgot Password flow. Disable this in production.*

---

## Retraining the Model via CLI (Optional)

You can also train and activate a new model version from the command line (or use **Admin Console → Models** in the UI):
```powershell
.\venv\Scripts\python.exe -c "import sys; sys.path.insert(0, 'backend'); from app.ml.trainer import train_and_save_model; print(train_and_save_model(version='v1.1.0', n_estimators=250, set_active=True)['metrics'])"
```

---

## Legacy Prototype

The original Streamlit prototype files (`app.py`, `database.py`, `fraud_model.py`, `train_model.py`, `requiremets.txt`) are preserved under `legacy_streamlit/` for reference.
