import type {
  AblationStudyResult,
  AutoRunProgress,
  BenchmarkSuiteResult,
  DiskDirection,
  EmergencyWalkthroughResult,
  ExperimentTemplate,
  LeaderboardEntry,
  PacketTraceItem,
  PolicyType,
  PresetType,
  ProtectionDemoCheckResult,
  RecommendationResult,
  RunMode,
  RunResultSummary,
  SchedulerDecision,
  SimConfig,
  SimulationEvent,
  SimulationSnapshot,
  SpeedType,
} from "@/types/queuex";

export const QUEUEX_API_URL =
  process.env.NEXT_PUBLIC_QUEUEX_API_URL || "http://127.0.0.1:8000";

export const QUEUEX_WS_URL =
  process.env.NEXT_PUBLIC_QUEUEX_WS_URL || "ws://127.0.0.1:8000";

export type WsConnectionState = "Connected" | "Reconnecting" | "Disconnected";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }

  let resp: Response;
  try {
    resp = await fetch(`${QUEUEX_API_URL}${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      `Cannot reach QueueX backend at ${QUEUEX_API_URL}. Ensure FastAPI is running.`,
      0
    );
  }

  const text = await resp.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!resp.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `Request failed with status ${resp.status}`;
    throw new ApiError(detail, resp.status);
  }

  return data as T;
}

export const queuexApi = {
  health: () => apiRequest<Record<string, unknown>>("/api/health"),

  createGuestDemoSession: () =>
    apiRequest<{
      token: string;
      guest_id: string;
      expires_at: number;
      simulation_id: string;
      run_id: string;
      snapshot: SimulationSnapshot;
      limits: { max_workload_size: number; persistent_history: boolean; note: string };
    }>("/api/demo/session", { method: "POST" }),

  submitFeedback: (payload: { name: string; email: string; topic: string; message: string }) =>
    apiRequest<{ id: string; status: string }>("/api/feedback", {
      method: "POST",
      body: payload,
    }),

  createSimulation: (token: string, title?: string, config?: Partial<SimConfig>) =>
    apiRequest<{ simulation_id: string; run_id: string; snapshot: SimulationSnapshot }>(
      "/api/simulations",
      { method: "POST", token, body: { title, config } }
    ),

  listSimulations: (token: string) =>
    apiRequest<{ items: Record<string, unknown>[]; total: number }>("/api/simulations", { token }),

  getSimulation: (token: string, simulationId: string) =>
    apiRequest<{
      simulation_id: string;
      run_id: string;
      snapshot: SimulationSnapshot;
      results: RunResultSummary[];
      autorun: AutoRunProgress | null;
    }>(`/api/simulations/${simulationId}`, { token }),

  updateConfig: (token: string, simulationId: string, config: SimConfig) =>
    apiRequest<{
      config: SimConfig;
      workload_regenerated: boolean;
      snapshot: SimulationSnapshot;
    }>(`/api/simulations/${simulationId}/config`, {
      method: "POST",
      token,
      body: config,
    }),

  startRun: (
    token: string,
    simulationId: string,
    body: { policy?: PolicyType; mode?: RunMode; speed?: SpeedType; preset?: PresetType }
  ) =>
    apiRequest<{ run_id: string; snapshot: SimulationSnapshot }>(
      `/api/simulations/${simulationId}/runs/start`,
      { method: "POST", token, body }
    ),

  pauseRun: (token: string, runId: string) =>
    apiRequest<{ snapshot: SimulationSnapshot }>(`/api/runs/${runId}/pause`, {
      method: "POST",
      token,
    }),

  resumeRun: (token: string, runId: string) =>
    apiRequest<{ snapshot: SimulationSnapshot }>(`/api/runs/${runId}/resume`, {
      method: "POST",
      token,
    }),

  resetRun: (token: string, runId: string) =>
    apiRequest<{ run_id: string; snapshot: SimulationSnapshot }>(`/api/runs/${runId}/reset`, {
      method: "POST",
      token,
    }),

  stepRun: (token: string, runId: string) =>
    apiRequest<{ run_id: string; snapshot: SimulationSnapshot }>(`/api/runs/${runId}/step`, {
      method: "POST",
      token,
    }),

  addResult: (token: string, runId: string) =>
    apiRequest<{
      result: RunResultSummary;
      results: RunResultSummary[];
      snapshot: SimulationSnapshot;
    }>(`/api/runs/${runId}/add-result`, { method: "POST", token }),

  launchAutoRun: (token: string, simulationId: string) =>
    apiRequest<AutoRunProgress>(`/api/simulations/${simulationId}/autorun`, {
      method: "POST",
      token,
    }),

  getAudit: (token: string, simulationId: string) =>
    apiRequest<{ items: SimulationEvent[] }>(`/api/simulations/${simulationId}/audit`, { token }),

  getPager: (token: string, simulationId: string, frames: number) =>
    apiRequest<Record<string, unknown>>(
      `/api/simulations/${simulationId}/pager?frames=${frames}`,
      { token }
    ),

  runDiskLab: (token: string, queue: number[], head: number, direction: DiskDirection) =>
    apiRequest<Record<string, unknown>>("/api/lab/disk", {
      method: "POST",
      token,
      body: { queue, head, direction },
    }),

  runBenchmark: (
    token: string,
    body: { workload: PresetType; seeds?: number[]; workload_size?: number; bandwidth_mbps?: number; workers?: number }
  ) =>
    apiRequest<BenchmarkSuiteResult>("/api/benchmarks/run", {
      method: "POST",
      token,
      body,
    }),

  runAblation: (
    token: string,
    body: { workload: PresetType; seeds?: number[]; workload_size?: number; bandwidth_mbps?: number; workers?: number }
  ) =>
    apiRequest<AblationStudyResult>("/api/benchmarks/ablation", {
      method: "POST",
      token,
      body,
    }),

  getDecisions: (token: string, simulationId: string, packetId?: string) =>
    apiRequest<{ items: SchedulerDecision[] }>(
      `/api/simulations/${simulationId}/decisions${packetId ? `?packet_id=${encodeURIComponent(packetId)}` : ""}`,
      { token }
    ),

  getTraces: (
    token: string,
    simulationId: string,
    params: Record<string, string | number | boolean | undefined> = {}
  ) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "" && v !== false) {
        qs.set(k, String(v));
      }
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<{ total: number; items: PacketTraceItem[] }>(
      `/api/simulations/${simulationId}/traces${suffix}`,
      { token }
    );
  },

  downloadPdfReport: async (token: string, simulationId: string) => {
    const resp = await fetch(`${QUEUEX_API_URL}/api/simulations/${simulationId}/report.pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      throw new ApiError("Could not generate PDF report.", resp.status);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `queuex-report-${simulationId.slice(0, 8)}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  downloadCsvAudit: async (token: string, simulationId: string) => {
    const resp = await fetch(`${QUEUEX_API_URL}/api/simulations/${simulationId}/export.csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      throw new ApiError("Could not export CSV audit.", resp.status);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `queuex-audit-${simulationId.slice(0, 8)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  runEmergencyWalkthrough: (
    token: string,
    simulationId: string,
    scenario: "reserved_access" | "all_busy_fallback",
    bandwidthMbps: number
  ) =>
    apiRequest<EmergencyWalkthroughResult>(
      `/api/simulations/${simulationId}/emergency/walkthrough`,
      {
        method: "POST",
        token,
        body: { scenario, bandwidth_mbps: bandwidthMbps },
      }
    ),

  checkProtectionDemo: (token: string, demoRole: string, action: string) =>
    apiRequest<ProtectionDemoCheckResult>("/api/protection/demo-check", {
      method: "POST",
      token,
      body: { demo_role: demoRole, action },
    }),

  runRecommendation: (
    token: string,
    body: { objective: string; simulation_id?: string; config?: SimConfig; include_asps_v3?: boolean }
  ) =>
    apiRequest<RecommendationResult>("/api/recommendations/run", {
      method: "POST",
      token,
      body,
    }),

  listTemplates: () => apiRequest<{ total: number; items: ExperimentTemplate[] }>("/api/templates"),

  launchTemplate: (
    token: string,
    templateId: string,
    body: { shared_lab_session_id?: string; custom_title?: string } = {}
  ) =>
    apiRequest<{
      template: ExperimentTemplate;
      simulation_id: string;
      run_id: string;
      snapshot: SimulationSnapshot;
    }>(`/api/templates/${templateId}/launch`, {
      method: "POST",
      token,
      body,
    }),

  listLeaderboard: (
    token: string,
    params: Record<string, string | number | undefined> = {}
  ) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
    return apiRequest<{ scope: string; sample_size: number; items: LeaderboardEntry[] }>(
      `/api/leaderboard${qs.toString() ? `?${qs.toString()}` : ""}`,
      { token }
    );
  },

  setLeaderboardVisibility: (token: string, entryId: string, isPublic: boolean) =>
    apiRequest<{ entry: LeaderboardEntry }>(`/api/leaderboard/${entryId}/visibility`, {
      method: "POST",
      token,
      body: { is_public: isPublic },
    }),

  getProtection: (token: string) =>
    apiRequest<Record<string, unknown>>("/api/protection", { token }),

  revokeProtection: (
    token: string,
    role: "Admin" | "Operator" | "User",
    action: string,
    allowed: boolean
  ) =>
    apiRequest<Record<string, unknown>>("/api/protection/revoke", {
      method: "POST",
      token,
      body: { role, action, allowed },
    }),

  triggerEmergencyTest: (token: string, simulationId: string, emergencyToken: string) =>
    apiRequest<{ activated: boolean; snapshot: SimulationSnapshot }>(
      `/api/simulations/${simulationId}/emergency/test`,
      { method: "POST", token, body: { token: emergencyToken } }
    ),

  revokeEmergencyEarly: (token: string, simulationId: string) =>
    apiRequest<{ revoked: boolean; snapshot: SimulationSnapshot }>(
      `/api/simulations/${simulationId}/emergency/revoke`,
      { method: "POST", token }
    ),

  // Shared Lab Sessions
  createLabSession: (
    token: string,
    body: { title: string; description: string; expires_hours: number; allow_guest_observers: boolean }
  ) =>
    apiRequest<{ session: Record<string, unknown>; join_code: string; simulation_id: string }>(
      "/api/lab-sessions",
      { method: "POST", token, body }
    ),

  listLabSessions: (token: string) =>
    apiRequest<{ items: Record<string, unknown>[]; total: number }>("/api/lab-sessions", { token }),

  joinLabSession: (token: string, joinCode: string) =>
    apiRequest<{ session: Record<string, unknown> }>("/api/lab-sessions/join", {
      method: "POST",
      token,
      body: { join_code: joinCode },
    }),

  rotateLabCode: (token: string, sessionId: string) =>
    apiRequest<{ join_code: string }>(`/api/lab-sessions/${sessionId}/rotate-code`, {
      method: "POST",
      token,
    }),

  revokeLabCode: (token: string, sessionId: string) =>
    apiRequest<{ code_revoked: boolean }>(`/api/lab-sessions/${sessionId}/revoke-code`, {
      method: "POST",
      token,
    }),

  endLabSession: (token: string, sessionId: string) =>
    apiRequest<{ session: Record<string, unknown> }>(`/api/lab-sessions/${sessionId}/end`, {
      method: "POST",
      token,
    }),

  // Admin
  adminOverview: (token: string) =>
    apiRequest<Record<string, unknown>>("/api/admin/overview", { token }),

  adminUsers: (token: string, search = "", page = 1) =>
    apiRequest<{ items: Record<string, unknown>[]; total: number }>(
      `/api/admin/users?search=${encodeURIComponent(search)}&page=${page}`,
      { token }
    ),

  adminChangeRole: (
    token: string,
    targetUserId: string,
    role: "user" | "operator" | "admin",
    reason: string
  ) =>
    apiRequest<{ user: Record<string, unknown> }>(`/api/admin/users/${targetUserId}/role`, {
      method: "POST",
      token,
      body: { role, reason },
    }),

  adminChangeStatus: (
    token: string,
    targetUserId: string,
    account_status: "active" | "suspended",
    reason: string
  ) =>
    apiRequest<{ user: Record<string, unknown> }>(`/api/admin/users/${targetUserId}/status`, {
      method: "POST",
      token,
      body: { account_status, reason },
    }),

  adminAuditLogs: (token: string, page = 1) =>
    apiRequest<{ items: Record<string, unknown>[]; total: number }>(
      `/api/admin/audit-logs?page=${page}`,
      { token }
    ),

  adminSystemHealth: (token: string) =>
    apiRequest<Record<string, unknown>>("/api/admin/system-health", { token }),
};

export interface QueueXSocketOptions {
  simulationId: string;
  token: string;
  onSnapshot: (snap: SimulationSnapshot) => void;
  onAutoRun?: (prog: AutoRunProgress) => void;
  onResyncEvents?: (events: SimulationEvent[]) => void;
  onStatusChange: (state: WsConnectionState) => void;
}

/**
 * Managed WebSocket client with handshake auth (never JWT in URL),
 * exponential backoff reconnect, and automatic last_seq resync.
 */
export class QueueXWebSocketClient {
  private ws: WebSocket | null = null;
  private closedManually = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSeq = 0;
  private opts: QueueXSocketOptions;

  constructor(opts: QueueXSocketOptions) {
    this.opts = opts;
  }

  connect() {
    this.closedManually = false;
    this.openSocket();
  }

  private openSocket() {
    if (this.closedManually) return;
    const url = `${QUEUEX_WS_URL}/ws/simulations/${this.opts.simulationId}`;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      // Authenticate via handshake message (never query string)
      this.ws?.send(JSON.stringify({ type: "auth", token: this.opts.token }));
    };

    this.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "auth_ok") {
          this.reconnectAttempts = 0;
          this.opts.onStatusChange("Connected");
          if (this.lastSeq > 0) {
            this.ws?.send(JSON.stringify({ type: "resync", last_seq: this.lastSeq }));
          }
          return;
        }
        if (msg.type === "snapshot") {
          if (typeof msg.seq === "number" && msg.seq > this.lastSeq) {
            this.lastSeq = msg.seq;
          }
          this.opts.onSnapshot(msg as SimulationSnapshot);
          return;
        }
        if (msg.type === "resync_events" && Array.isArray(msg.events)) {
          for (const e of msg.events) {
            if (typeof e.seq === "number" && e.seq > this.lastSeq) {
              this.lastSeq = e.seq;
            }
          }
          this.opts.onResyncEvents?.(msg.events);
          return;
        }
        if (
          msg.type === "autorun_progress" ||
          msg.type === "autorun_complete" ||
          msg.type === "autorun_cancelled" ||
          msg.type === "autorun_failed"
        ) {
          this.opts.onAutoRun?.(msg as AutoRunProgress);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    this.ws.onclose = () => {
      if (this.closedManually) {
        this.opts.onStatusChange("Disconnected");
        return;
      }
      this.opts.onStatusChange("Reconnecting");
      const delay = Math.min(8000, 750 * Math.pow(1.6, this.reconnectAttempts));
      this.reconnectAttempts += 1;
      this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
    };

    this.ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  disconnect() {
    this.closedManually = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.opts.onStatusChange("Disconnected");
  }
}
