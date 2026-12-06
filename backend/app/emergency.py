from __future__ import annotations

from typing import Optional

from .models import EMERGENCY_TYPES, EmergencyState, Packet

MANUAL_DEMO_TOKEN = "EMG-2026"
LANE_DURATION_TICKS = 60


class EmergencyController:
    """Automatic Emergency Lane detector and 60-tick lifecycle manager."""

    def __init__(self, reserved_total: int) -> None:
        self.reserved_total = reserved_total
        self.active = False
        self.activated_tick: Optional[int] = None
        self.expires_at_tick: Optional[int] = None
        self.trigger_packet_id: Optional[str] = None
        self.trigger_type: Optional[str] = None
        self.trigger_owner: Optional[str] = None
        self.manual_override = False
        self.temporary_rights_granted = False

    def reset(self, reserved_total: int) -> None:
        self.reserved_total = reserved_total
        self.active = False
        self.activated_tick = None
        self.expires_at_tick = None
        self.trigger_packet_id = None
        self.trigger_type = None
        self.trigger_owner = None
        self.manual_override = False
        self.temporary_rights_granted = False

    @staticmethod
    def is_eligible_emergency(packet: Packet, now: int) -> bool:
        """Both conditions are mandatory:
        type in {hospital, fire, police, emergency_search} AND (deadline - now <= 5).
        """
        return (packet.type in EMERGENCY_TYPES) and ((packet.deadline - now) <= 5)

    def detect_and_activate(self, packets: list[Packet], now: int) -> list[tuple[str, Packet]]:
        """Evaluate newly arrived packets. Sets is_emergency=True on eligible packets.
        Activates lane on first emergency; subsequent emergencies join without extending expiry.
        Returns list of (event_kind, packet) for audit logging."""
        events: list[tuple[str, Packet]] = []
        for pkt in packets:
            if self.is_eligible_emergency(pkt, now):
                pkt.is_emergency = True
                if not self.active:
                    self.active = True
                    self.activated_tick = now
                    self.expires_at_tick = now + LANE_DURATION_TICKS
                    self.trigger_packet_id = pkt.id
                    self.trigger_type = pkt.type
                    self.trigger_owner = pkt.owner
                    self.manual_override = False
                    self.temporary_rights_granted = True
                    events.append(("EMERGENCY_ON", pkt))
        return events

    def activate_manual_override(self, token: str, now: int, actor_label: str) -> bool:
        if token != MANUAL_DEMO_TOKEN:
            return False
        self.active = True
        self.activated_tick = now
        self.expires_at_tick = now + LANE_DURATION_TICKS
        self.trigger_packet_id = "MANUAL-TEST"
        self.trigger_type = "admin_override"
        self.trigger_owner = actor_label
        self.manual_override = True
        self.temporary_rights_granted = True
        return True

    def check_expiry(self, now: int) -> bool:
        """Auto revoke after 60 ticks from first activation. Returns True if revoked now."""
        if self.active and self.expires_at_tick is not None and now >= self.expires_at_tick:
            self._deactivate()
            return True
        return False

    def revoke_early(self) -> bool:
        if not self.active:
            return False
        self._deactivate()
        return True

    def _deactivate(self) -> None:
        self.active = False
        self.activated_tick = None
        self.expires_at_tick = None
        self.manual_override = False
        self.temporary_rights_granted = False

    def snapshot(self, now: int, reserved_used: int, reserved_worker_state: str) -> EmergencyState:
        countdown = 0
        if self.active and self.expires_at_tick is not None:
            countdown = max(0, self.expires_at_tick - now)
        return EmergencyState(
            active=self.active,
            countdown=countdown,
            activated_tick=self.activated_tick,
            expires_at_tick=self.expires_at_tick,
            trigger_packet_id=self.trigger_packet_id,
            trigger_type=self.trigger_type,
            trigger_owner=self.trigger_owner,
            manual_override=self.manual_override,
            reserved_used=reserved_used,
            reserved_total=self.reserved_total,
            reserved_worker_state=reserved_worker_state,
        )
