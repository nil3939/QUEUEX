from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import time
from dataclasses import dataclass
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from jwt import PyJWKClient

from .models import AccountStatus, PlatformRole

_GUEST_SECRET = os.getenv("QUEUEX_GUEST_TOKEN_SECRET") or secrets.token_hex(32)
_JWKS_CLIENT_CACHE: dict[str, PyJWKClient] = {}


@dataclass(frozen=True)
class AuthUser:
    user_id: str
    email: Optional[str]
    full_name: str
    role: PlatformRole
    account_status: AccountStatus
    access_token: Optional[str] = None
    is_guest: bool = False


def is_supabase_configured() -> bool:
    url = os.getenv("SUPABASE_URL", "").strip()
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
    return bool(url and key and "your-project-ref" not in url)


def _get_jwks_client() -> Optional[PyJWKClient]:
    jwks_url = os.getenv("SUPABASE_JWKS_URL", "").strip()
    if not jwks_url:
        supa_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
        if supa_url and "your-project-ref" not in supa_url:
            jwks_url = f"{supa_url}/auth/v1/.well-known/jwks.json"
    if not jwks_url:
        return None
    if jwks_url not in _JWKS_CLIENT_CACHE:
        _JWKS_CLIENT_CACHE[jwks_url] = PyJWKClient(jwks_url, cache_keys=True, lifespan=300)
    return _JWKS_CLIENT_CACHE[jwks_url]


def issue_guest_token(ttl_seconds: int = 3600) -> tuple[str, str, int]:
    """Issue a short-lived signed guest demo token (isolated from registered users)."""
    guest_id = f"guest-{secrets.token_hex(8)}"
    exp = int(time.time()) + ttl_seconds
    payload = {"sub": guest_id, "role": "guest", "exp": exp, "iss": "queuex-guest-demo"}
    token = jwt.encode(payload, _GUEST_SECRET, algorithm="HS256")
    return token, guest_id, exp


def verify_guest_token(token: str) -> Optional[AuthUser]:
    try:
        decoded = jwt.decode(
            token,
            _GUEST_SECRET,
            algorithms=["HS256"],
            issuer="queuex-guest-demo",
            options={"require": ["sub", "exp", "iss"]},
        )
        if decoded.get("role") != "guest":
            return None
        return AuthUser(
            user_id=str(decoded["sub"]),
            email=None,
            full_name="Guest Visitor",
            role="guest",
            account_status="active",
            access_token=None,
            is_guest=True,
        )
    except jwt.PyJWTError:
        return None


def verify_supabase_jwt(token: str) -> dict:
    """Cryptographically verify a Supabase access JWT using JWKS (or configured secret in test).
    Validates signature, expiry, and issuer. Never decodes without verification."""
    issuer = os.getenv("SUPABASE_JWT_ISSUER", "").strip()
    if not issuer:
        supa_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
        if supa_url and "your-project-ref" not in supa_url:
            issuer = f"{supa_url}/auth/v1"

    # Support optional HS256 JWT secret ONLY when explicitly provided (e.g. legacy Supabase or unit tests)
    test_secret = os.getenv("SUPABASE_JWT_SECRET", "").strip()
    jwks_client = _get_jwks_client()

    header = jwt.get_unverified_header(token)
    alg = header.get("alg", "")

    try:
        if alg.startswith(("RS", "ES")) and jwks_client is not None:
            signing_key = jwks_client.get_signing_key_from_jwt(token)
            kwargs: dict = {
                "algorithms": ["RS256", "ES256"],
                "options": {"verify_aud": False, "require": ["sub", "exp"]},
            }
            if issuer:
                kwargs["issuer"] = issuer
            return jwt.decode(token, signing_key.key, **kwargs)
        elif alg == "HS256" and test_secret:
            kwargs = {
                "algorithms": ["HS256"],
                "options": {"verify_aud": False, "require": ["sub", "exp"]},
            }
            if issuer:
                kwargs["issuer"] = issuer
            return jwt.decode(token, test_secret, **kwargs)
        else:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unable to verify access token signing key.",
            )
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session token has expired. Please sign in again.",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )


def hash_join_code(code: str) -> str:
    salt = os.getenv("QUEUEX_JOIN_CODE_SALT", "queuex-v3-lab-salt")
    return hmac.new(salt.encode("utf-8"), code.strip().upper().encode("utf-8"), hashlib.sha256).hexdigest()


async def authenticate_token(token: str, store) -> AuthUser:
    """Resolve an AuthUser from either a guest demo token or a verified Supabase JWT.
    Always resolves role and account_status from trusted server-side store, NEVER from request body."""
    guest = verify_guest_token(token)
    if guest is not None:
        return guest

    claims = verify_supabase_jwt(token)
    user_id = str(claims["sub"])
    email = claims.get("email")

    # Resolve trusted role & account status from store (Supabase DB / local store)
    profile = await store.get_user_account(user_id, access_token=token)
    if profile is None:
        # Newly authenticated user whose profile is not yet synced in local dev store
        role: PlatformRole = "user"
        acc_status: AccountStatus = "active"
        full_name = str(claims.get("user_metadata", {}).get("full_name") or email or "QueueX User")
        await store.ensure_profile(user_id, full_name=full_name, email=email)
    else:
        role = profile["role"]
        acc_status = profile["account_status"]
        full_name = profile.get("full_name") or email or "QueueX User"

    if acc_status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is suspended. Contact an administrator.",
        )

    return AuthUser(
        user_id=user_id,
        email=email,
        full_name=full_name,
        role=role,
        account_status=acc_status,
        access_token=token,
        is_guest=False,
    )


def extract_bearer_token(request: Request) -> str:
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization Bearer token.",
        )
    token = auth_header[7:].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty Bearer token.",
        )
    return token


async def get_current_user(request: Request) -> AuthUser:
    token = extract_bearer_token(request)
    store = request.app.state.store
    return await authenticate_token(token, store)


async def get_registered_user(user: AuthUser = Depends(get_current_user)) -> AuthUser:
    if user.is_guest or user.role == "guest":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This action requires a registered QueueX account.",
        )
    return user
