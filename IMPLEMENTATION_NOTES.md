# QueueX V3 — Implementation Notes

## Architecture Decisions
1. **Workspace Location**: Created at `D:\queuex` per user instruction to use Local Disk D.
2. **Frontend Framework**: Next.js (App Router) + React + TypeScript + Tailwind CSS + Recharts, deployed to Vercel (`frontend/` root directory).
3. **Backend Service**: Python FastAPI + Uvicorn persistent service (`backend/`), containerized via `backend/Dockerfile` for persistent container hosts supporting long-running tick loops and WebSockets.
4. **Authentication & Persistence**:
   - Supabase Auth with `@supabase/ssr` cookie-based sessions in Next.js.
   - FastAPI verifies Supabase JWTs via JWKS (`SUPABASE_JWKS_URL`) and issuer (`SUPABASE_JWT_ISSUER`), never decoding unverified tokens and never trusting client-supplied roles or owner IDs.
   - Normal user-scoped persistence targets Supabase PostgREST/Data API with the caller's verified access token so PostgreSQL Row Level Security (RLS) evaluates the caller.
   - When `SUPABASE_URL` is not configured (e.g., offline local development or unit tests), the backend runs in an isolated local-dev/guest-demo mode with an in-memory multi-tenant store and clearly reports `supabase_configured: false` in `/api/health`. Production deployments require Supabase credentials.
5. **Multi-User Engine Isolation**:
   - Replaced the legacy global singleton engine with `EngineManager` keyed by `simulation_id` and `run_id`, each bound to an `owner_id` (and optional `shared_lab_session_id`).
   - Single-instance process topology is documented: active tick loops live in the FastAPI worker process while snapshots, events, and results persist to PostgreSQL. Multi-instance horizontal scaling would require a shared pub/sub broker (e.g., Redis).
6. **Legacy Simulation Fidelity**:
   - Exact ASPS v2 formula: `Score = 0.10*P + 0.30*U + 0.10*A + 0.50*B`, with `slack_span` anchored to original `deadline - arrival - burst`, tie-break `<= 2` favoring smaller burst, then earliest arrival, then packet ID.
   - Exact slot derivation: `total = bw // 5`, `reserved = max(1, round(0.20 * total))`, `normal = total - reserved`.
   - Exact tick order: ARRIVALS -> DETECT -> EXPIRE -> PICK -> RUN -> COMPLETE -> EMIT/PERSIST.
   - Real `threading.Lock` and `threading.Semaphore` inside each isolated run instance.
   - Emergency detection (`type in {hospital, fire, police, emergency_search}` AND `deadline - now <= 5`) set strictly in DETECT, never in generator; manual override token `EMG-2026` is Admin-only.
   - Banker's Algorithm tracks virtual `worker_slot` and `buffer_slot` resources with automatic wait-for graph cycle detection and recovery.
   - Logical memory frames map 1:1 to virtual buffer slots using first-fit allocation; Page Replacement runs FIFO, LRU, Clock (Second Chance), and Optimal on admitted packet IDs; Disk Lab runs FCFS, SSTF, SCAN, and C-SCAN on virtual tracks 0–199 (default direction: `"right"` / increasing, user-selectable).
7. **Platform Access & Educational Demo Roles (V3.1)**:
   - Public website and simulator open directly without login using server-issued anonymous visitor session tokens (`/api/demo/session`), stored only in browser `sessionStorage`.
   - The educational OS Protection Access Matrix and Demo Role views (`User`, `Operator`, `Admin`) are interactive teaching tools and never grant production account privileges.
   - `GET /api/simulations/{id}/export.csv` and `GET /api/simulations/{id}/report.pdf` use authenticated `fetch(..., { headers: { Authorization: Bearer ... } })` blob downloads so anonymous sessions can export their own reports.
