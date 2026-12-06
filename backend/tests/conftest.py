from __future__ import annotations

import os
import time
import jwt
import pytest
from fastapi.testclient import TestClient

TEST_JWT_SECRET = "test-queuex-v3-jwt-secret-key-for-pytest-only-32bytes"
TEST_ISSUER = "https://test-project.supabase.co/auth/v1"


def make_jwt(user_id: str, email: str, full_name: str = "Test User") -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "iss": TEST_ISSUER,
        "exp": int(time.time()) + 3600,
        "user_metadata": {"full_name": full_name},
    }
    return jwt.encode(payload, TEST_JWT_SECRET, algorithm="HS256")


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_JWT_SECRET)
    monkeypatch.setenv("SUPABASE_JWT_ISSUER", TEST_ISSUER)
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)

    from app.main import create_app

    app = create_app()
    # Seed test accounts in local in-memory store (never real production credentials)
    store = app.state.store
    import asyncio

    async def _seed():
        await store.ensure_profile("user-a", "User Alpha", "alpha@test.edu", role="user", account_status="active")
        await store.ensure_profile("user-b", "User Beta", "beta@test.edu", role="user", account_status="active")
        await store.ensure_profile("op-a", "Operator One", "op1@test.edu", role="operator", account_status="active")
        await store.ensure_profile("op-b", "Operator Two", "op2@test.edu", role="operator", account_status="active")
        await store.ensure_profile("admin-1", "Primary Admin", "admin@test.edu", role="admin", account_status="active")
        await store.ensure_profile("suspended-u", "Suspended User", "susp@test.edu", role="user", account_status="suspended")

    asyncio.run(_seed())

    with TestClient(app) as c:
        yield c
