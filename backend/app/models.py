from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator

PolicyType = Literal["FCFS", "SJF", "RR", "PRIORITY", "ASPS", "ASPS_V3"]
RunMode = Literal["replay", "live"]
RunStatus = Literal["idle", "running", "paused", "completed", "failed", "cancelled"]
PacketType = Literal["normal", "hospital", "fire", "police", "emergency_search"]
PacketStatus = Literal["waiting", "running", "completed", "missed", "dropped"]
PlatformRole = Literal["user", "operator", "admin", "guest"]
AccountStatus = Literal["active", "suspended", "pending"]
SpeedType = Literal["guided", "normal", "fast", "instant", "1x", "2x", "4x"]
PresetType = Literal[
    "normal",
    "heavy_flood",
    "starvation",
    "emergency_drill",
    "mixed",
    "deadline_stress",
    "long_burst",
]
DiskDirection = Literal["right", "left"]

POLICIES_ORDER: list[PolicyType] = ["FCFS", "SJF", "RR", "PRIORITY", "ASPS"]
ALL_POLICIES_ORDER: list[PolicyType] = ["FCFS", "SJF", "RR", "PRIORITY", "ASPS", "ASPS_V3"]
EMERGENCY_TYPES: set[str] = {"hospital", "fire", "police", "emergency_search"}
ALLOWED_BANDWIDTHS: set[int] = {10, 25, 50, 100}
ALLOWED_WORKLOADS: set[int] = {40, 45, 50}


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class SlotLayout(BaseModel):
    bandwidth_mbps: int
    total_slots: int
    reserved_slots: int
    normal_slots: int
    reserved_percent: int
    normal_mbps: int = 40
    reserved_mbps: int = 10
    mbps_per_slot: int = 5
    formula_text: str


class SimConfig(BaseModel):
    users: int = Field(default=10, ge=1, le=30)
    bandwidth_mbps: int = Field(default=50)
    workers: int = Field(default=2, ge=1, le=4)
    workload_size: int = Field(default=40)
    seed: int = Field(default=42, ge=0, le=2_147_483_647)
    policy: PolicyType = Field(default="ASPS")
    mode: RunMode = Field(default="replay")
    speed: SpeedType = Field(default="guided")
    quantum: int = Field(default=4, ge=4, le=4)
    runs: int = Field(default=50, ge=50, le=50)
    preset: Optional[PresetType] = Field(default=None)

    @field_validator("bandwidth_mbps")
    @classmethod
    def validate_bw(cls, v: int) -> int:
        if v not in ALLOWED_BANDWIDTHS:
            raise ValueError(f"bandwidth_mbps must be one of {sorted(ALLOWED_BANDWIDTHS)}")
        return v

    @field_validator("workload_size")
    @classmethod
    def validate_wl(cls, v: int) -> int:
        if v not in ALLOWED_WORKLOADS:
            raise ValueError(f"workload_size must be one of {sorted(ALLOWED_WORKLOADS)}")
        return v


class Packet(BaseModel):
    id: str
    arrival: int = Field(ge=0)
    burst: int = Field(ge=1, le=5)
    remaining: int = Field(ge=0, le=5)
    priority: int = Field(ge=1, le=5)
    size_kb: int = Field(ge=64, le=1500)
    deadline: int = Field(ge=0)
    type: PacketType = "normal"
    owner: str
    is_emergency: bool = False
    start: Optional[int] = None
    finish: Optional[int] = None
    status: PacketStatus = "waiting"
    drop_reason: Optional[str] = None
    asps_score: Optional[float] = None
    asps_breakdown: Optional[dict[str, float]] = None
    slot_id: Optional[str] = None
    pick_reason: Optional[str] = None


class BufferSlotState(BaseModel):
    slot_id: str
    index: int
    reserved: bool
    occupied: bool
    packet_id: Optional[str] = None
    packet_priority: Optional[int] = None
    packet_type: Optional[PacketType] = None
    is_emergency: bool = False
    size_kb: Optional[int] = None


class WorkerState(BaseModel):
    worker_id: str
    is_reserved: bool = False
    state: Literal["Idle", "Busy", "Standby", "Active"] = "Idle"
    packet_id: Optional[str] = None
    packet_priority: Optional[int] = None
    packet_burst: Optional[int] = None
    remaining_ticks: int = 0
    quantum_used: int = 0
    is_emergency: bool = False


class GanttSegment(BaseModel):
    worker_id: str
    packet_id: str
    start_tick: int
    end_tick: int
    policy: PolicyType
    is_emergency: bool = False
    priority: int = 3


class SimulationEvent(BaseModel):
    seq: int
    tick: int
    kind: str
    packet_id: Optional[str] = None
    worker_id: Optional[str] = None
    message: str
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: str = Field(default_factory=utc_now_iso)


class FairnessState(BaseModel):
    longest_low_priority_wait: int = 0
    responsible_packet_id: Optional[str] = None
    status: Literal["green", "amber", "red"] = "green"


class MetricsSnapshot(BaseModel):
    completed: int = 0
    on_time: int = 0
    dropped: int = 0
    deadline_miss: int = 0
    avg_wait: float = 0.0
    avg_turnaround: float = 0.0
    starved_count: int = 0
    combined_score: float = 0.0
    total_arrived: int = 0
    in_flight: int = 0


class EmergencyState(BaseModel):
    active: bool = False
    countdown: int = 0
    activated_tick: Optional[int] = None
    expires_at_tick: Optional[int] = None
    trigger_packet_id: Optional[str] = None
    trigger_type: Optional[str] = None
    trigger_owner: Optional[str] = None
    manual_override: bool = False
    reserved_used: int = 0
    reserved_total: int = 0
    reserved_worker_state: str = "Standby"


class BankerSafeStep(BaseModel):
    step: int
    worker_id: str
    need: dict[str, int]
    work_before: dict[str, int]
    work_after: dict[str, int]


class WaitForEdge(BaseModel):
    source: str
    target: str
    resource: str


class BankerState(BaseModel):
    safe: bool = True
    available: dict[str, int] = Field(default_factory=dict)
    total_resources: dict[str, int] = Field(default_factory=dict)
    allocation: dict[str, dict[str, int]] = Field(default_factory=dict)
    max_demand: dict[str, dict[str, int]] = Field(default_factory=dict)
    need: dict[str, dict[str, int]] = Field(default_factory=dict)
    safe_sequence: list[BankerSafeStep] = Field(default_factory=list)
    wait_for_edges: list[WaitForEdge] = Field(default_factory=list)
    cycle_detected: bool = False
    cycle_path: list[str] = Field(default_factory=list)
    last_recovery: Optional[str] = None


class RunResultSummary(BaseModel):
    id: str
    run_id: str
    simulation_id: str
    policy: PolicyType
    mode: RunMode = "replay"
    completed: int
    avg_wait: float
    deadline_miss: int
    dropped: int
    combined_score: float
    repetitions: int = 1
    created_at: str = Field(default_factory=utc_now_iso)


class WaitChartPoint(BaseModel):
    tick: int
    avg_wait: float


class SimulationSnapshot(BaseModel):
    type: Literal["snapshot"] = "snapshot"
    simulation_id: str
    run_id: str
    owner_id: str
    shared_lab_session_id: Optional[str] = None
    seq: int
    tick: int
    status: RunStatus
    config: SimConfig
    slot_layout: SlotLayout
    buffer_slots: list[BufferSlotState]
    waiting_queue: list[Packet]
    workers: list[WorkerState]
    gantt: list[GanttSegment]
    metrics: MetricsSnapshot
    fairness: FairnessState
    emergency: EmergencyState
    banker: BankerState
    wait_history: list[WaitChartPoint]
    downside_events: list[SimulationEvent]
    events: list[SimulationEvent]
    can_add_result: bool = False
    result_added: bool = False
    narration: str = ""
    admitted_trace_count: int = 0
    asps_v3_telemetry: dict[str, Any] = Field(default_factory=dict)
    recent_decisions: list[dict[str, Any]] = Field(default_factory=list)


class AutoRunProgress(BaseModel):
    task_id: str
    simulation_id: str
    status: Literal["running", "completed", "cancelled", "failed"]
    current_policy: Optional[PolicyType] = None
    current_policy_index: int = 0
    total_policies: int = 5
    current_rep: int = 0
    total_reps: int = 50
    percent: float = 0.0
    results: list[RunResultSummary] = Field(default_factory=list)
    error: Optional[str] = None


# ---- API Request Models ----

class CreateSimulationRequest(BaseModel):
    title: Optional[str] = Field(default="Personal Simulation", max_length=120)
    config: Optional[SimConfig] = None
    shared_lab_session_id: Optional[str] = None


class StartRunRequest(BaseModel):
    policy: Optional[PolicyType] = None
    mode: Optional[RunMode] = None
    speed: Optional[SpeedType] = None
    preset: Optional[PresetType] = None


class EmergencyTestRequest(BaseModel):
    token: str = Field(min_length=1, max_length=64)


class DiskLabRequest(BaseModel):
    queue: list[int] = Field(min_length=1, max_length=64)
    head: int = Field(ge=0, le=199)
    direction: DiskDirection = "right"

    @field_validator("queue")
    @classmethod
    def validate_tracks(cls, v: list[int]) -> list[int]:
        for t in v:
            if t < 0 or t > 199:
                raise ValueError(f"Track {t} out of valid range 0-199")
        return v


class ProtectionRevokeRequest(BaseModel):
    role: Literal["Admin", "Operator", "User"]
    action: str
    allowed: bool


class CreateLabSessionRequest(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=500)
    allowed_policies: list[PolicyType] = Field(default_factory=lambda: list(POLICIES_ORDER))
    expires_hours: int = Field(default=24, ge=1, le=168)
    allow_guest_observers: bool = False


class JoinLabSessionRequest(BaseModel):
    join_code: str = Field(min_length=4, max_length=32)


class AdminRoleChangeRequest(BaseModel):
    role: Literal["user", "operator", "admin"]
    reason: str = Field(min_length=3, max_length=300)


class AdminStatusChangeRequest(BaseModel):
    account_status: Literal["active", "suspended"]
    reason: str = Field(min_length=3, max_length=300)


class FeedbackRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=160)
    topic: str = Field(min_length=2, max_length=80)
    message: str = Field(min_length=10, max_length=2000)


class PlatformSettingsRequest(BaseModel):
    allow_guest_demo: bool = True
    max_active_runs_per_user: int = Field(default=3, ge=1, le=20)
    maintenance_banner: str = Field(default="", max_length=240)


class BenchmarkRequest(BaseModel):
    workload: PresetType = "mixed"
    seeds: list[int] = Field(default_factory=lambda: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], min_length=1, max_length=30)
    workload_size: int = Field(default=50)
    bandwidth_mbps: int = Field(default=50)
    workers: int = Field(default=2, ge=1, le=4)

    @field_validator("bandwidth_mbps")
    @classmethod
    def validate_bench_bw(cls, v: int) -> int:
        if v not in ALLOWED_BANDWIDTHS:
            raise ValueError(f"bandwidth_mbps must be one of {sorted(ALLOWED_BANDWIDTHS)}")
        return v

    @field_validator("workload_size")
    @classmethod
    def validate_bench_wl(cls, v: int) -> int:
        if v not in ALLOWED_WORKLOADS:
            raise ValueError(f"workload_size must be one of {sorted(ALLOWED_WORKLOADS)}")
        return v


class RecommendationRequest(BaseModel):
    objective: Literal[
        "minimize_wait",
        "minimize_turnaround",
        "maximize_throughput",
        "minimize_misses",
        "minimize_drops",
        "improve_fairness",
        "balanced",
    ] = "balanced"
    config: Optional[SimConfig] = None
    simulation_id: Optional[str] = None
    include_asps_v3: bool = True


class LaunchTemplateRequest(BaseModel):
    shared_lab_session_id: Optional[str] = None
    custom_title: Optional[str] = Field(default=None, max_length=120)


class LeaderboardPublishRequest(BaseModel):
    is_public: bool


class LeaderboardModerateRequest(BaseModel):
    moderated_hidden: bool
    reason: str = Field(min_length=3, max_length=240)


class EmergencyWalkthroughRequest(BaseModel):
    scenario: Literal["reserved_access", "all_busy_fallback"] = "reserved_access"
    bandwidth_mbps: int = Field(default=50)

    @field_validator("bandwidth_mbps")
    @classmethod
    def validate_emg_bw(cls, v: int) -> int:
        if v not in ALLOWED_BANDWIDTHS:
            raise ValueError(f"bandwidth_mbps must be one of {sorted(ALLOWED_BANDWIDTHS)}")
        return v


class ProtectionDemoCheckRequest(BaseModel):
    demo_role: Literal["Admin", "Operator", "User"]
    action: str
