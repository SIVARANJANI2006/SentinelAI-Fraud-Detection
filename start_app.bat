@echo off
title SentinelAI - Fraud Detection System
cd /d "%~dp0"

echo ==============================================
echo   SentinelAI Fraud Detection (Unified Server)
echo ==============================================

if not exist "frontend\dist\index.html" (
    echo Building React frontend...
    call npm --prefix frontend run build
    if errorlevel 1 (
        echo Frontend build failed!
        pause
        exit /b 1
    )
)

echo Starting server at http://127.0.0.1:8000 ...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:8000"

cd backend
..\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
pause
