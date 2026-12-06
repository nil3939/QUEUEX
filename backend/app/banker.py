from __future__ import annotations

import copy
from typing import Optional

from .models import BankerSafeStep, BankerState, WaitForEdge


class BankerController:
    """Banker's Algorithm & Wait-For Graph Deadlock Detector for virtual OS resources:
    - worker_slot (total = normal_workers + 1 reserved)
    - buffer_slot (total = derived slot capacity)
    """

    def __init__(self, total_worker_slots: int, total_buffer_slots: int, worker_ids: list[str]) -> None:
        self.reset(total_worker_slots, total_buffer_slots, worker_ids)

    def reset(self, total_worker_slots: int, total_buffer_slots: int, worker_ids: list[str]) -> None:
        self.worker_ids = list(worker_ids)
        self.total_resources = {
            "worker_slot": total_worker_slots,
            "buffer_slot": total_buffer_slots,
        }
        self.available = {
            "worker_slot": total_worker_slots,
            "buffer_slot": total_buffer_slots,
        }
        self.allocation: dict[str, dict[str, int]] = {
            w: {"worker_slot": 0, "buffer_slot": 0} for w in self.worker_ids
        }
        self.max_demand: dict[str, dict[str, int]] = {
            w: {"worker_slot": 1, "buffer_slot": min(2, total_buffer_slots)} for w in self.worker_ids
        }
        self.pending_requests: list[tuple[str, dict[str, int]]] = []
        self.wait_for_edges: list[WaitForEdge] = []
        self.cycle_detected = False
        self.cycle_path: list[str] = []
        self.last_recovery: Optional[str] = None
        self.safe = True
        self.safe_sequence: list[BankerSafeStep] = []
        self._recompute_safety()

    def _compute_need(self) -> dict[str, dict[str, int]]:
        need: dict[str, dict[str, int]] = {}
        for w in self.worker_ids:
            need[w] = {
                "worker_slot": max(0, self.max_demand[w]["worker_slot"] - self.allocation[w]["worker_slot"]),
                "buffer_slot": max(0, self.max_demand[w]["buffer_slot"] - self.allocation[w]["buffer_slot"]),
            }
        return need

    def sync_live_state(self, busy_workers: set[str], occupied_buffer_slots: int) -> None:
        """Align Banker's live allocation tables with actual engine worker & buffer occupancy."""
        used_w = 0
        for w in self.worker_ids:
            alloc_w = 1 if w in busy_workers else 0
            self.allocation[w]["worker_slot"] = alloc_w
            used_w += alloc_w
            # Distribute held buffer slots logically across busy workers for need/safety accounting
            self.allocation[w]["buffer_slot"] = 1 if (w in busy_workers and occupied_buffer_slots > 0) else 0

        self.available["worker_slot"] = max(0, self.total_resources["worker_slot"] - used_w)
        self.available["buffer_slot"] = max(0, self.total_resources["buffer_slot"] - occupied_buffer_slots)
        self._recompute_safety()

    def check_safety(
        self,
        available: dict[str, int],
        allocation: dict[str, dict[str, int]],
        max_demand: dict[str, dict[str, int]],
    ) -> tuple[bool, list[BankerSafeStep]]:
        work = dict(available)
        finish = {w: False for w in self.worker_ids}
        steps: list[BankerSafeStep] = []
        step_num = 1

        while True:
            progressed = False
            for w in self.worker_ids:
                if finish[w]:
                    continue
                need_w = {
                    r: max(0, max_demand[w][r] - allocation[w][r])
                    for r in ("worker_slot", "buffer_slot")
                }
                if need_w["worker_slot"] <= work["worker_slot"] and need_w["buffer_slot"] <= work["buffer_slot"]:
                    work_before = dict(work)
                    work["worker_slot"] += allocation[w]["worker_slot"]
                    work["buffer_slot"] += allocation[w]["buffer_slot"]
                    finish[w] = True
                    steps.append(
                        BankerSafeStep(
                            step=step_num,
                            worker_id=w,
                            need=need_w,
                            work_before=work_before,
                            work_after=dict(work),
                        )
                    )
                    step_num += 1
                    progressed = True
            if not progressed:
                break

        return all(finish.values()), steps

    def _recompute_safety(self) -> None:
        self.safe, self.safe_sequence = self.check_safety(
            self.available, self.allocation, self.max_demand
        )

    def request_resources(self, worker_id: str, request: dict[str, int]) -> tuple[bool, str]:
        """Run Banker's safety check before granting virtual resources.
        Returns (granted, message)."""
        if worker_id not in self.allocation:
            return False, f"Unknown worker {worker_id}"

        need = self._compute_need()[worker_id]
        for r in ("worker_slot", "buffer_slot"):
            req_val = request.get(r, 0)
            if req_val > need[r]:
                self.pending_requests.append((worker_id, dict(request)))
                return False, f"Banker hold: {worker_id} request {r}={req_val} exceeds Need={need[r]}"
            if req_val > self.available[r]:
                self.pending_requests.append((worker_id, dict(request)))
                return False, f"Banker hold: {worker_id} request {r}={req_val} exceeds Available={self.available[r]}"

        # Tentative allocation
        test_avail = dict(self.available)
        test_alloc = copy.deepcopy(self.allocation)
        for r in ("worker_slot", "buffer_slot"):
            req_val = request.get(r, 0)
            test_avail[r] -= req_val
            test_alloc[worker_id][r] += req_val

        is_safe, steps = self.check_safety(test_avail, test_alloc, self.max_demand)
        if not is_safe:
            self.pending_requests.append((worker_id, dict(request)))
            self.safe = False
            self.safe_sequence = steps
            return False, f"Banker unsafe state prevented: rolled back {worker_id} request {request}"

        # Commit tentative allocation
        self.available = test_avail
        self.allocation = test_alloc
        self.safe = True
        self.safe_sequence = steps
        return True, f"Banker SAFE: granted {worker_id} {request}"

    def build_wait_for_graph(self, explicit_edges: Optional[list[WaitForEdge]] = None) -> list[str]:
        """Rebuild wait-for graph and detect directed cycles.
        Returns cycle path list if a cycle is detected, else empty list."""
        if explicit_edges is not None:
            edges = list(explicit_edges)
        else:
            edges = []
            # Build wait-for edges from pending resource requests to workers holding that resource
            for requester, req in self.pending_requests:
                for res_name, qty in req.items():
                    if qty > self.available.get(res_name, 0):
                        for holder in self.worker_ids:
                            if holder != requester and self.allocation[holder].get(res_name, 0) > 0:
                                edges.append(WaitForEdge(source=requester, target=holder, resource=res_name))

        self.wait_for_edges = edges
        cycle = self._detect_cycle(edges)
        self.cycle_detected = len(cycle) > 0
        self.cycle_path = cycle
        return cycle

    @staticmethod
    def _detect_cycle(edges: list[WaitForEdge]) -> list[str]:
        adj: dict[str, list[str]] = {}
        nodes: set[str] = set()
        for e in edges:
            adj.setdefault(e.source, []).append(e.target)
            nodes.add(e.source)
            nodes.add(e.target)

        visited: set[str] = set()
        stack: list[str] = []
        in_stack: set[str] = set()

        def dfs(node: str) -> list[str]:
            visited.add(node)
            stack.append(node)
            in_stack.add(node)
            for nxt in adj.get(node, []):
                if nxt not in visited:
                    res = dfs(nxt)
                    if res:
                        return res
                elif nxt in in_stack:
                    idx = stack.index(nxt)
                    return stack[idx:] + [nxt]
            stack.pop()
            in_stack.remove(node)
            return []

        for n in sorted(nodes):
            if n not in visited:
                found = dfs(n)
                if found:
                    return found
        return []

    def recover_from_cycle(self, cycle_path: list[str], preempted_packet_id: Optional[str] = None) -> str:
        """Roll back newest request in cycle, clear cycle edges, and re-run safety check."""
        rolled_back_worker = cycle_path[-2] if len(cycle_path) >= 2 else (cycle_path[0] if cycle_path else "W1")
        self.pending_requests = [
            (w, req) for (w, req) in self.pending_requests if w != rolled_back_worker
        ]
        # Release worker_slot for rolled_back_worker if held
        if rolled_back_worker in self.allocation:
            released_w = self.allocation[rolled_back_worker]["worker_slot"]
            released_b = self.allocation[rolled_back_worker]["buffer_slot"]
            self.allocation[rolled_back_worker]["worker_slot"] = 0
            self.allocation[rolled_back_worker]["buffer_slot"] = 0
            self.available["worker_slot"] = min(
                self.total_resources["worker_slot"], self.available["worker_slot"] + released_w
            )
            self.available["buffer_slot"] = min(
                self.total_resources["buffer_slot"], self.available["buffer_slot"] + released_b
            )

        self.wait_for_edges = []
        self.cycle_detected = False
        self._recompute_safety()

        pkt_note = f"; preempted {preempted_packet_id} to waiting buffer" if preempted_packet_id else ""
        msg = (
            f"Cycle {' -> '.join(cycle_path)} detected; rolled back newest request on "
            f"{rolled_back_worker}{pkt_note}; safe sequence restored."
        )
        self.last_recovery = msg
        return msg

    def clear_pending(self) -> None:
        self.pending_requests.clear()

    def snapshot(self) -> BankerState:
        return BankerState(
            safe=self.safe,
            available=dict(self.available),
            total_resources=dict(self.total_resources),
            allocation=copy.deepcopy(self.allocation),
            max_demand=copy.deepcopy(self.max_demand),
            need=self._compute_need(),
            safe_sequence=list(self.safe_sequence),
            wait_for_edges=list(self.wait_for_edges),
            cycle_detected=self.cycle_detected,
            cycle_path=list(self.cycle_path),
            last_recovery=self.last_recovery,
        )
