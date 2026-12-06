from __future__ import annotations

import copy
from typing import Any

ACTIONS_ORDER = [
    "Run simulation",
    "Trigger emergency manually",
    "Change config",
    "View audit log",
    "Audit emergency use",
]

# Context-aware educational OS Protection Access Matrix (V3: User replaces legacy Viewer).
# Real website security is enforced independently by Supabase Auth, RLS, and FastAPI authorization.
DEFAULT_MATRIX: dict[str, dict[str, dict[str, Any]]] = {
    "Admin": {
        "Run simulation": {"allowed": True, "reason": "Full platform & simulation authority"},
        "Trigger emergency manually": {"allowed": True, "reason": "Admin-only manual override (token EMG-2026)"},
        "Change config": {"allowed": True, "reason": "Platform & simulation configuration permitted"},
        "View audit log": {"allowed": True, "reason": "Global & simulation audit visibility"},
        "Audit emergency use": {"allowed": True, "reason": "Admin emergency audit authority"},
    },
    "Operator": {
        "Run simulation": {"allowed": True, "reason": "Permitted for personal & managed shared lab sessions"},
        "Trigger emergency manually": {"allowed": False, "reason": "Deny — emergency is automatic (Admin-only override)"},
        "Change config": {"allowed": True, "reason": "Permitted for own simulations & managed lab sessions"},
        "View audit log": {"allowed": True, "reason": "Permitted for personal & managed session logs"},
        "Audit emergency use": {"allowed": False, "reason": "Deny — global emergency audit is Admin-only"},
    },
    "User": {
        "Run simulation": {"allowed": True, "reason": "Permitted on own personal simulations only"},
        "Trigger emergency manually": {"allowed": False, "reason": "Deny — emergency is automatic (Admin-only override)"},
        "Change config": {"allowed": True, "reason": "Permitted on own personal simulations only"},
        "View audit log": {"allowed": True, "reason": "Permitted for own personal simulation logs only"},
        "Audit emergency use": {"allowed": False, "reason": "Deny — Admin-only authority"},
    },
}


class ProtectionMatrix:
    """Educational OS Protection Access Matrix.
    Maintained per-service with Admin revoke/restore support for OS lab demonstration.
    Never grants real website privileges outside server-verified RBAC."""

    def __init__(self) -> None:
        self._matrix = copy.deepcopy(DEFAULT_MATRIX)

    def get_matrix(self) -> dict[str, Any]:
        return {
            "roles": ["Admin", "Operator", "User"],
            "actions": list(ACTIONS_ORDER),
            "matrix": copy.deepcopy(self._matrix),
            "disclaimer": (
                "Educational OS Protection Matrix. Real platform access control is enforced "
                "server-side by Supabase Auth, PostgreSQL RLS, and FastAPI RBAC."
            ),
        }

    def is_allowed(self, role_label: str, action: str) -> tuple[bool, str]:
        role_map = self._matrix.get(role_label)
        if not role_map:
            return False, f"Unknown role {role_label}"
        entry = role_map.get(action)
        if not entry:
            return False, f"Unknown action {action}"
        return bool(entry["allowed"]), str(entry["reason"])

    def set_permission(self, role_label: str, action: str, allowed: bool) -> dict[str, Any]:
        if role_label not in self._matrix:
            raise ValueError(f"Unknown role: {role_label}")
        if action not in self._matrix[role_label]:
            raise ValueError(f"Unknown action: {action}")
        if role_label == "Admin" and not allowed:
            raise ValueError("Cannot revoke Admin core permissions in educational matrix")

        self._matrix[role_label][action] = {
            "allowed": allowed,
            "reason": (
                "Restored by Admin"
                if allowed
                else "Revoked by Admin in Protection Matrix"
            ),
        }
        return self.get_matrix()
