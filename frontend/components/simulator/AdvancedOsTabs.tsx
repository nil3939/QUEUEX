"use client";

import { useState } from "react";
import {
  Activity,
  Compass,
  Cpu,
  Disc,
  FlaskConical,
  HelpCircle,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { SimulationSnapshot } from "@/types/queuex";
import { AspsV3Panel } from "./AspsV3Panel";
import { DecisionInspectorPanel } from "./DecisionInspectorPanel";
import { PacketTraceExplorer } from "./PacketTraceExplorer";
import { RecommendationPanel } from "./RecommendationPanel";
import { EmergencyLanePanel } from "./EmergencyLanePanel";
import { BankerDeadlockPanel } from "./BankerDeadlockPanel";
import { MemoryPagerPanel } from "./MemoryPagerPanel";
import { DiskLabPanel } from "./DiskLabPanel";
import { ProtectionMatrixPanel } from "./ProtectionMatrixPanel";

export type OsModuleTabKey =
  | "why_selected"
  | "packet_trace"
  | "recommender"
  | "asps_v3"
  | "emergency_lane"
  | "banker_deadlock"
  | "memory_pager"
  | "disk_lab"
  | "protection_matrix";

export const OS_MODULES: {
  key: OsModuleTabKey;
  label: string;
  shortDesc: string;
  icon: typeof HelpCircle;
}[] = [
  {
    key: "why_selected",
    label: "Why Selected?",
    shortDesc: "Scheduler decision scores, tie-breaks, and candidate ranking",
    icon: HelpCircle,
  },
  {
    key: "packet_trace",
    label: "Packet Trace",
    shortDesc: "Step-by-step lifecycle timeline from arrival to completion",
    icon: Activity,
  },
  {
    key: "recommender",
    label: "Recommender",
    shortDesc: "Multi-policy evaluation on your active workload and seed",
    icon: Compass,
  },
  {
    key: "asps_v3",
    label: "ASPS v3 & Benchmarks",
    shortDesc: "Live adaptive weights, formulas, benchmarks, and ablation",
    icon: FlaskConical,
  },
  {
    key: "emergency_lane",
    label: "Emergency Lane",
    shortDesc: "Reserved bandwidth slots & guided emergency access walkthrough",
    icon: ShieldAlert,
  },
  {
    key: "banker_deadlock",
    label: "Banker & Deadlock",
    shortDesc: "Available/Allocation/Max/Need matrices, safe sequence & graph",
    icon: ShieldCheck,
  },
  {
    key: "memory_pager",
    label: "Memory & Pager",
    shortDesc: "Visual logical frame slots across FIFO, LRU, Clock & Optimal",
    icon: Cpu,
  },
  {
    key: "disk_lab",
    label: "Disk Lab",
    shortDesc: "0–199 track head movement visualizer for FCFS, SSTF, SCAN & C-SCAN",
    icon: Disc,
  },
  {
    key: "protection_matrix",
    label: "Protection Matrix",
    shortDesc: "Interactive educational OS access-control matrix & Demo Roles",
    icon: Lock,
  },
];

export function AdvancedOsTabs({
  snapshot,
  token,
  demoRole,
  onChangeDemoRole,
  onSnapshotUpdate,
  onHighlightPacket,
  activeTab: controlledTab,
  onTabChange,
}: {
  snapshot: SimulationSnapshot;
  token: string;
  demoRole: "user" | "operator" | "admin";
  onChangeDemoRole: (role: "user" | "operator" | "admin") => void;
  onSnapshotUpdate: (snap: SimulationSnapshot) => void;
  onHighlightPacket?: (packetId: string | null) => void;
  activeTab?: OsModuleTabKey;
  onTabChange?: (tab: OsModuleTabKey) => void;
}) {
  const [internalTab, setInternalTab] = useState<OsModuleTabKey>("emergency_lane");
  const activeTab = controlledTab ?? internalTab;

  function selectTab(tab: OsModuleTabKey) {
    setInternalTab(tab);
    onTabChange?.(tab);
  }

  return (
    <div id="os-modules-workbench" className="qx-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-warm-divider pb-3">
        <div>
          <h3 className="text-sm font-bold text-charcoal">
            Interactive OS Lab Modules (9 Modules)
          </h3>
          <p className="text-xs text-muted-ink">
            Every panel below reads directly from the live Python simulation backend.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="OS Simulator Modules">
          {OS_MODULES.map((m) => {
            const Icon = m.icon;
            const active = activeTab === m.key;
            return (
              <button
                key={m.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(m.key)}
                className={`inline-flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-xs font-semibold border qx-smooth ${
                  active
                    ? "bg-teal text-white border-teal shadow-sm"
                    : "bg-card text-charcoal border-warm-border hover:bg-surface"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === "why_selected" && (
        <DecisionInspectorPanel snapshot={snapshot} token={token} />
      )}

      {activeTab === "packet_trace" && (
        <PacketTraceExplorer
          snapshot={snapshot}
          token={token}
          onHighlightPacket={onHighlightPacket}
        />
      )}

      {activeTab === "recommender" && (
        <RecommendationPanel snapshot={snapshot} token={token} />
      )}

      {activeTab === "asps_v3" && (
        <AspsV3Panel snapshot={snapshot} token={token} />
      )}

      {activeTab === "emergency_lane" && (
        <EmergencyLanePanel
          snapshot={snapshot}
          token={token}
          demoRole={demoRole}
          onSnapshotUpdate={onSnapshotUpdate}
        />
      )}

      {activeTab === "banker_deadlock" && (
        <BankerDeadlockPanel snapshot={snapshot} />
      )}

      {activeTab === "memory_pager" && (
        <MemoryPagerPanel snapshot={snapshot} token={token} />
      )}

      {activeTab === "disk_lab" && <DiskLabPanel token={token} />}

      {activeTab === "protection_matrix" && (
        <ProtectionMatrixPanel
          token={token}
          demoRole={demoRole}
          onChangeDemoRole={onChangeDemoRole}
        />
      )}
    </div>
  );
}
