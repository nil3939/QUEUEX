from __future__ import annotations

from fastapi import Depends, HTTPException, status

from .auth import AuthUser, get_registered_user
from .models import PlatformRole


def require_roles(*allowed_roles: PlatformRole):
    async def _checker(user: AuthUser = Depends(get_registered_user)) -> AuthUser:
        if user.account_status == "suspended":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Suspended accounts cannot access protected resources.",
            )
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions. Required role: {', '.join(allowed_roles)}.",
            )
        return user

    return _checker


def assert_simulation_read_access(
    user: AuthUser,
    sim_owner_id: str,
    shared_lab_session_id: str | None,
    session_members: set[str],
    session_operator_id: str | None,
) -> None:
    if user.role == "admin":
        return
    if user.user_id == sim_owner_id:
        return
    if shared_lab_session_id and (
        user.user_id == session_operator_id or user.user_id in session_members
    ):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view this simulation.",
    )


def assert_simulation_control_access(
    user: AuthUser,
    sim_owner_id: str,
    shared_lab_session_id: str | None,
    session_operator_id: str | None,
) -> None:
    """Only the simulation owner, the managing Operator of its shared lab session,
    or an Admin may mutate/control a simulation."""
    if user.role == "admin":
        return
    if user.user_id == sim_owner_id:
        return
    if shared_lab_session_id and user.role == "operator" and user.user_id == session_operator_id:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to control this simulation.",
    )


def assert_lab_session_manager(user: AuthUser, session_operator_id: str) -> None:
    if user.role == "admin":
        return
    if user.role == "operator" and user.user_id == session_operator_id:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Only the owning Operator or an Admin may manage this lab session.",
    )
