"""Password hashing (scrypt, stdlib) and signed login tokens (JWT HS256)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
from datetime import UTC, datetime, timedelta

import jwt

from app.config import get_settings

S = get_settings()
_N, _R, _P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    h = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    return f"scrypt${base64.b64encode(salt).decode()}${base64.b64encode(h).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt_b64, h_b64 = stored.split("$")
        salt, want = base64.b64decode(salt_b64), base64.b64decode(h_b64)
        got = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=len(want))
        return hmac.compare_digest(got, want)
    except Exception:  # noqa: BLE001
        return False


def make_token(user_id: str, tenant_id: str) -> str:
    now = datetime.now(UTC)
    return jwt.encode({"sub": user_id, "tid": tenant_id, "iat": now, "exp": now + timedelta(hours=S.token_hours)}, S.secret_key, algorithm="HS256")


def read_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, S.secret_key, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
