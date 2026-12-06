# QueueX V3 — Adaptive Packet Scheduling & Starvation Prevention Simulator

**Operating Systems Learning & Simulation Platform**
Course: CSE 3632 — Operating Systems Lab · Group: AU-26 BM 04 (Raihan, Rudra, Jewel)

> **Simulation-Only Disclaimer:** All packet traffic, bandwidth tiers, workers, bounded buffer slots, memory frames, and disk tracks are virtual models executed inside the Python simulation engine. QueueX does **not** capture real network packets, modify routers/Wi-Fi, manage physical host RAM, or access real disk sectors/files.

---

## Architecture Overview

```
Visitor / User / Operator / Admin
            |
            v
Next.js 15 App Router + TypeScript + Tailwind CSS (Vercel)
            |                         |
            |                         +---- Supabase Auth (SSR cookies)
            |                         +---- Supabase PostgreSQL (RLS)
            |
            +---- Authenticated REST / WebSocket (HTTPS / WSS)
                                      |
                                      v
                    FastAPI Persistent Service (Docker / Container Host)
                                      |
                                      v
                 Isolated Per-Run Python QueueX Simulation Engine
                                      |
                                      v
                        Supabase PostgreSQL Persistence
```

---

## Folder Structure (`D:\queuex`)

```text
queuex/
  README.md
  BUILD_STATUS.md
  IMPLEMENTATION_NOTES.md
  .gitignore
  .env.example
  backend/
    Dockerfile
    requirements.txt
    .env.example
    app/
      main.py              # FastAPI REST endpoints & CORS
      auth.py              # Supabase JWKS JWT verification & Guest Demo tokens
      authorization.py     # Server-enforced User / Operator / Admin RBAC
      models.py            # Pydantic v2 schemas
      workload.py          # Deterministic seeded workload & slot derivation
      policies.py          # FCFS, SJF, RR (q=4), PRIORITY, ASPS v2
      metrics.py           # Waiting time, turnaround, combined score, fairness
      emergency.py         # Automatic emergency lane (60-tick expiry) & EMG-2026
      banker.py            # Banker's safety check, wait-for graph & recovery
      pager.py             # FIFO, LRU, Clock (ref bits), Optimal
      disk.py              # Virtual Disk Lab (tracks 0-199: FCFS, SSTF, SCAN, C-SCAN)
      protection.py        # Educational OS Protection Access Matrix
      engine.py            # Isolated per-run OS engine (Lock + Semaphore + 7-stage tick)
      engine_manager.py    # Multi-user run isolation, async tick loop, 5x50 Auto Run
      websocket.py         # Handshake-authenticated WS + last_seq resync
      store.py             # Supabase PostgREST (RLS-aware) + local dev fallback
      rate_limits.py       # Sliding-window rate limiter
    tests/
      conftest.py
      test_simulation_core.py
      test_platform_security_and_ws.py
  frontend/
    package.json
    next.config.ts
    tailwind.config.ts
    middleware.ts
    .env.example
    app/
      (marketing)/         # Home, About, Features, How It Works, Algorithms, OS Concepts, Demo, Docs, Contact, Privacy, Terms
      (auth)/              # Sign Up, Login, Forgot Password, Reset Password, Auth Callback, Auth Error
      (protected)/         # Role-aware Dashboards, Simulator, History, Profile, Settings, Operator Labs, Admin Console
    components/
      layout/              # BrandMark, PublicHeader, PublicFooter, AppShell
      simulator/           # SimulatorWorkspace, AnalyticsCharts, AdvancedOsTabs, AuthenticatedSimulatorLoader
      operator/            # OperatorLabManager
      admin/               # AdminConsoleClient
    lib/
      supabase/            # browser.ts, server.ts (@supabase/ssr)
      api/                 # queuex.ts (REST + managed WS resync client)
    types/
      queuex.ts
  supabase/
    migrations/
      202612060001_initial_schema.sql
      202612060002_rls_and_triggers.sql
    seed.sql
```

---

## Local Windows Startup Commands

### 1. Start the Python FastAPI Backend (`http://127.0.0.1:8000`)

```powershell
cd D:\queuex\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- Health check: `http://127.0.0.1:8000/api/health`
- Swagger API Docs: `http://127.0.0.1:8000/docs`

### 2. Start the Next.js Frontend (`http://localhost:3000`)

In a second PowerShell terminal:

```powershell
cd D:\queuex\frontend
npm run dev
```

- Public Website: `http://localhost:3000`
- Live Guest Demo (works immediately without Supabase): `http://localhost:3000/demo`

### 3. Run Tests & Production Build

```powershell
# Backend pytest suite
cd D:\queuex\backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend TypeScript check & Next.js production build
cd D:\queuex\frontend
npm run typecheck
npm run build
```

---

## Supabase Setup & First Admin Bootstrap

1. Create a Supabase project and run the SQL files in `supabase/migrations/` in order (`202612060001_initial_schema.sql`, then `202612060002_rls_and_triggers.sql`).
2. In Supabase Auth → URL Configuration, set Site URL and Redirect URLs for `http://localhost:3000/auth/callback` and your Vercel production domain `https://<your-app>.vercel.app/auth/callback`.
3. Copy `frontend/.env.example` → `frontend/.env.local` and `backend/.env.example` → `backend/.env`, filling in your Supabase project URL, publishable key, and JWKS URL. Never expose `SUPABASE_SECRET_KEY` in `NEXT_PUBLIC_*`.
4. Register your first account via `/sign-up`, verify your email, and promote it to `admin` once via the trusted SQL command in `supabase/seed.sql`. Subsequent Operator promotions are done securely inside `/admin/users` with automatic audit logging.

---

## Deployment Guide

### Frontend on Vercel
- Connect the GitHub repository to Vercel.
- Set **Root Directory** to `frontend`.
- Configure Environment Variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_QUEUEX_API_URL`, `NEXT_PUBLIC_QUEUEX_WS_URL`, `NEXT_PUBLIC_SITE_URL`) using HTTPS/WSS URLs for your deployed backend.

### FastAPI Backend on Persistent Container Host (Render / Fly.io / Railway / Cloud Run)
- Deploy from `backend/Dockerfile` (binds to `0.0.0.0:$PORT` with `/api/health` healthcheck).
- Set server-only env vars (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWKS_URL`, `SUPABASE_SECRET_KEY`, `CORS_ORIGINS=https://<your-vercel-domain>`).
- Note: Active tick loops run in-process on a single persistent backend instance while snapshots, events, and results persist to Supabase PostgreSQL.

---

## 3-Minute Lab Demonstration Path

1. **0:00 — Heavy Flood**: Open `/demo` (or `/app`), click **Heavy Flood**, observe bounded buffer slots filling and individual `DROP` rows in Downside Events.
2. **1:10 — Starvation vs ASPS**: Click **Starvation** (runs `PRIORITY`), observe Fairness Meter turning red (>25 ticks). Switch Policy to **ASPS** without changing seed/workload, click **Start ASPS**, and observe aging rescue on the exact same workload.
3. **2:30 — Emergency Drill**: Click **Emergency Drill** to watch automatic emergency detection, locked `EMG` slots, `Reserved Worker (RW1)`, and the 60-tick countdown.
4. **2:50 — Auto Run (5 × 50)**: On a registered account in `/app`, click **Auto Run (All 5 × 50)** to compare FCFS, SJF, RR, PRIORITY, and ASPS fairly by measured combined score.
