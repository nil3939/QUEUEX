export type PolicyType = "FCFS" | "SJF" | "RR" | "PRIORITY" | "ASPS" | "ASPS_V3";
export type RunMode = "replay" | "live";
export type RunStatus = "idle" | "running" | "paused" | "completed" | "failed" | "cancelled";
export type PacketType = "normal" | "hospital" | "fire" | "police" | "emergency_search";
export type PacketStatus = "waiting" | "running" | "completed" | "missed" | "dropped";
export type PlatformRole = "user" | "operator" | "admin" | "guest";
export type AccountStatus = "active" | "suspended" | "pending";
export type SpeedType = "guided" | "normal" | "fast" | "instant" | "1x" | "2x" | "4x";
export type PresetType =
  | "normal"
  | "heavy_flood"
  | "starvation"
  | "emergency_drill"
  | "mixed"
  | "deadline_stress"
  | "long_burst";
export type DiskDirection = "right" | "left";

export interface SlotLayout {
  bandwidth_mbps: number;
  total_slots: number;
  reserved_slots: number;
  normal_slots: number;
  reserved_percent: number;
  formula_text: string;
  normal_mbps?: number;
  reserved_mbps?: number;
  mbps_per_slot?: number;
}

export interface SimConfig {
  users: number;
  bandwidth_mbps: number;
  workers: number;
  workload_size: number;
  seed: number;
  policy: PolicyType;
  mode: RunMode;
  speed: SpeedType;
  quantum: number;
  runs: number;
  preset?: PresetType | null;
}

export interface Packet {
  id: string;
  arrival: number;
  burst: number;
  remaining: number;
  priority: number;
  size_kb: number;
  deadline: number;
  type: PacketType;
  owner: string;
  is_emergency: boolean;
  start: number | null;
  finish: number | null;
  status: PacketStatus;
  drop_reason?: string | null;
  asps_score?: number | null;
  asps_breakdown?: Record<string, number> | null;
  slot_id?: string | null;
  pick_reason?: string | null;
}

export interface BufferSlotState {
  slot_id: string;
  index: number;
  reserved: boolean;
  occupied: boolean;
  packet_id?: string | null;
  packet_priority?: number | null;
  packet_type?: PacketType | null;
  is_emergency: boolean;
  size_kb?: number | null;
}

export interface WorkerState {
  worker_id: string;
  is_reserved: boolean;
  state: "Idle" | "Busy" | "Standby" | "Active";
  packet_id?: string | null;
  packet_priority?: number | null;
  packet_burst?: number | null;
  remaining_ticks: number;
  quantum_used: number;
  is_emergency: boolean;
}

export interface GanttSegment {
  worker_id: string;
  packet_id: string;
  start_tick: number;
  end_tick: number;
  policy: PolicyType;
  is_emergency: boolean;
  priority: number;
}

export interface SimulationEvent {
  seq: number;
  tick: number;
  kind: string;
  packet_id?: string | null;
  worker_id?: string | null;
  message: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface FairnessState {
  longest_low_priority_wait: number;
  responsible_packet_id?: string | null;
  status: "green" | "amber" | "red";
}

export interface MetricsSnapshot {
  completed: number;
  on_time: number;
  dropped: number;
  deadline_miss: number;
  avg_wait: number;
  avg_turnaround: number;
  starved_count: number;
  combined_score: number;
  total_arrived: number;
  in_flight: number;
}

export interface EmergencyState {
  active: boolean;
  countdown: number;
  activated_tick?: number | null;
  expires_at_tick?: number | null;
  trigger_packet_id?: string | null;
  trigger_type?: string | null;
  trigger_owner?: string | null;
  manual_override: boolean;
  reserved_used: number;
  reserved_total: number;
  reserved_worker_state: string;
}

export interface BankerSafeStep {
  step: number;
  worker_id: string;
  need: Record<string, number>;
  work_before: Record<string, number>;
  work_after: Record<string, number>;
}

export interface WaitForEdge {
  source: string;
  target: string;
  resource: string;
}

export interface BankerState {
  safe: boolean;
  available: Record<string, number>;
  total_resources: Record<string, number>;
  allocation: Record<string, Record<string, number>>;
  max_demand: Record<string, Record<string, number>>;
  need: Record<string, Record<string, number>>;
  safe_sequence: BankerSafeStep[];
  wait_for_edges: WaitForEdge[];
  cycle_detected: boolean;
  cycle_path: string[];
  last_recovery?: string | null;
}

export interface RunResultSummary {
  id: string;
  run_id: string;
  simulation_id: string;
  policy: PolicyType;
  mode: RunMode;
  completed: number;
  avg_wait: number;
  deadline_miss: number;
  dropped: number;
  combined_score: number;
  repetitions: number;
  created_at: string;
}

export interface WaitChartPoint {
  tick: number;
  avg_wait: number;
}

export interface SimulationSnapshot {
  type: "snapshot";
  simulation_id: string;
  run_id: string;
  owner_id: string;
  shared_lab_session_id?: string | null;
  seq: number;
  tick: number;
  status: RunStatus;
  config: SimConfig;
  slot_layout: SlotLayout;
  buffer_slots: BufferSlotState[];
  waiting_queue: Packet[];
  workers: WorkerState[];
  gantt: GanttSegment[];
  metrics: MetricsSnapshot;
  fairness: FairnessState;
  emergency: EmergencyState;
  banker: BankerState;
  wait_history: WaitChartPoint[];
  downside_events: SimulationEvent[];
  events: SimulationEvent[];
  can_add_result: boolean;
  result_added: boolean;
  narration: string;
  admitted_trace_count: number;
  asps_v3_telemetry?: AspsV3Telemetry;
  recent_decisions?: SchedulerDecision[];
}

export interface SchedulerCandidate {
  rank: number;
  packet_id: string;
  selected: boolean;
  priority: number;
  arrival: number;
  burst: number;
  remaining: number;
  deadline: number;
  waited_ticks: number;
  is_emergency: boolean;
  type: string;
  score?: number | null;
  components?: {
    P: number;
    U: number;
    A: number;
    B: number;
    wP: number;
    wU: number;
    wA: number;
    wB: number;
    weighted_P: number;
    weighted_U: number;
    weighted_A: number;
    weighted_B: number;
    feasible?: number;
    starvation_guard?: number;
  } | null;
}

export interface SchedulerDecision {
  decision_id?: number;
  tick: number;
  worker_id: string;
  policy: PolicyType;
  selected_packet_id: string;
  final_score?: number | null;
  reason: string;
  tie_break_applied: boolean;
  tie_break_explanation: string;
  why_above_others: string;
  selected_components?: SchedulerCandidate["components"];
  candidates: SchedulerCandidate[];
}

export interface PacketTraceItem {
  packet_id: string;
  type: string;
  owner: string;
  priority: number;
  arrival: number;
  burst: number;
  remaining: number;
  deadline: number;
  size_kb: number;
  is_emergency: boolean;
  start: number | null;
  finish: number | null;
  waiting_time: number | null;
  turnaround_time: number | null;
  worker_history: string[];
  buffer_admitted: boolean;
  requeue_count: number;
  status: PacketStatus;
  drop_or_miss_reason?: string | null;
  decisions: SchedulerDecision[];
  gantt_segments: GanttSegment[];
  timeline: Array<{
    stage: string;
    tick: number;
    seq: number;
    kind: string;
    worker_id?: string | null;
    message: string;
  }>;
}

export interface RecommendationResult {
  objective: string;
  objective_label: string;
  seed: number;
  recommended_policy: PolicyType | null;
  winner_metrics?: Record<string, number | string>;
  why_recommended: string;
  alternatives: Array<Record<string, number | string>>;
  tradeoffs: string[];
  excluded: Array<{ policy: string; reason: string }>;
  comparison: Array<{
    policy: PolicyType;
    avg_wait: number;
    avg_turnaround: number;
    throughput: number;
    deadline_miss_rate: number;
    drop_rate: number;
    starved_count: number;
    jains_fairness: number;
    worker_utilization: number;
    combined_score: number;
  }>;
}

export interface ExperimentTemplate {
  id: string;
  code: string;
  version: string;
  name: string;
  os_concept: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  learning_objective: string;
  expected_observation: string;
  instructions: string;
  recommended_tab: string;
  config: SimConfig;
}

export interface LeaderboardEntry {
  id: string;
  rank: number;
  policy: PolicyType;
  workload_type: string;
  packet_count: number;
  worker_count: number;
  buffer_capacity: number;
  seed: number;
  benchmark_version: string;
  avg_wait: number;
  avg_turnaround: number;
  throughput: number;
  drop_rate: number;
  deadline_miss_rate: number;
  jains_fairness: number;
  worker_utilization: number;
  combined_score: number;
  is_public: boolean;
  is_owner?: boolean;
  anonymous_label: string;
  created_at: string;
}

export interface AspsV3Telemetry {
  regime: string;
  weights: { P: number; U: number; A: number; B: number };
  weight_history: Array<{
    tick: number;
    regime: string;
    weights: { P: number; U: number; A: number; B: number };
    reason: string;
  }>;
  last_decision?: {
    tick?: number;
    packet_id?: string;
    regime?: string;
    score?: number;
    breakdown?: Record<string, number>;
    reason?: string;
  };
  jains_fairness_index: number;
  p95_wait: number;
  max_wait: number;
  emergency_response_time: number;
  per_class: Array<{
    priority: number;
    admitted: number;
    served: number;
    service_rate: number;
    avg_wait: number;
    max_wait: number;
  }>;
  fairness_tradeoff_note: string;
}

export interface BenchmarkSuiteResult {
  workload: PresetType;
  seeds: number[];
  num_seeds: number;
  best_by_combined_score: PolicyType;
  rows: Array<{
    policy: PolicyType;
    avg_wait: number;
    avg_wait_ci95: number;
    avg_turnaround: number;
    throughput: number;
    deadline_miss_rate: number;
    drop_rate: number;
    p95_wait: number;
    max_wait: number;
    starved_count: number;
    jains_fairness: number;
    emergency_response_time: number;
    worker_utilization: number;
    combined_score: number;
    combined_score_ci95: number;
  }>;
  significance_v3_vs_v2: {
    combined_score_p_value: number;
    deadline_miss_rate_p_value: number;
    p95_wait_p_value: number;
    v3_better_combined_score: boolean;
  };
}

export interface AblationStudyResult {
  workload: PresetType;
  seeds: number[];
  num_seeds: number;
  variants: Array<{
    variant: string;
    avg_wait: number;
    deadline_miss_rate: number;
    p95_wait: number;
    max_wait: number;
    starved_count: number;
    jains_fairness: number;
    combined_score: number;
    delta_combined_score_vs_full: number;
  }>;
}

export interface AutoRunProgress {
  task_id: string;
  simulation_id: string;
  status: "running" | "completed" | "cancelled" | "failed";
  current_policy?: PolicyType | null;
  current_policy_index: number;
  total_policies: number;
  current_rep: number;
  total_reps: number;
  percent: number;
  results: RunResultSummary[];
  error?: string | null;
}

export interface VerifiedAccount {
  id: string;
  email: string;
  fullName: string;
  role: PlatformRole;
  accountStatus: AccountStatus;
  accessToken: string;
}

export interface EmergencyWalkthroughStage {
  stage_number: number;
  pipeline_step: string;
  title: string;
  summary: string;
  why: string;
  next: string;
  snapshot: SimulationSnapshot;
}

export interface EmergencyWalkthroughResult {
  scenario: "reserved_access" | "all_busy_fallback";
  bandwidth_mbps: number;
  slot_layout: SlotLayout;
  stages: EmergencyWalkthroughStage[];
}

export interface ProtectionDemoCheckResult {
  demo_role: string;
  action: string;
  allowed: boolean;
  reason: string;
  note: string;
}
