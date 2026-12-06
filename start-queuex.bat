@echo off
title QueueX V3 Launcher
echo Starting QueueX FastAPI Backend on http://127.0.0.1:8001 ...
start "QueueX Backend (FastAPI)" cmd /k "cd /d D:\queuex\backend && .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload"

echo Starting QueueX Next.js Frontend on http://localhost:3000 ...
start "QueueX Frontend (Next.js)" cmd /k "cd /d D:\queuex\frontend && npm run dev"

timeout /t 4 /nobreak >nul
start http://localhost:3000/demo
echo QueueX launched!
