"""Stateless auth: no token, session, or device row is ever written. See docs/auth.md."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import User
from app.services import users as user_service
from app.utils.password import DECOY_HASH, verify_password
from app.utils.token import TokenError, decode, encode

ACCESS_TOKEN_TYPE = "access"
REFRESH_TOKEN_TYPE = "refresh"
# Also how long an access token outlives a logout, a password change or an admin reset; see docs/auth.md.
ACCESS_TOKEN_TTL = timedelta(minutes=15)
# Re-issued on every refresh, so this is the idle timeout.
REFRESH_TOKEN_TTL = timedelta(minutes=60)
# Measured from `auth_time`, which no refresh moves: the one thing that ends a session kept busy.
SESSION_MAX_AGE = timedelta(hours=12)
# Not `__Host-`: that prefix demands `Path=/`, and this cookie is scoped to /api/auth.
REFRESH_COOKIE = "l0808_refresh"


async def authenticate(session: AsyncSession, username: str, password: str) -> User | None:
    user = await user_service.get_by_username(session, username)
    # A missing user still pays for a verify, so the response time does not say whether the name exists.
    matches = await verify_password(password, DECOY_HASH if user is None else user.password_hash)

    if user is None or not matches:
        return None

    return user


def build_claims(user: User, typ: str, ttl: timedelta, auth_time: int) -> dict[str, Any]:
    now = datetime.now(UTC)

    return {
        "sub": str(user.id),
        "typ": typ,
        # Unused today; it exists so a denylist can revoke one token without changing the format.
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int((now + ttl).timestamp()),
        "auth_time": auth_time,
    }


def issue_tokens(user: User, auth_time: int | None = None) -> tuple[str, int, str]:
    """An access token, its lifetime in seconds, and a refresh token. A login passes no `auth_time`; a refresh passes the old one on."""
    settings = get_settings()

    signed_in_at = int(datetime.now(UTC).timestamp()) if auth_time is None else auth_time

    def sign(typ: str, ttl: timedelta) -> str:
        return encode(build_claims(user, typ, ttl, signed_in_at), settings.jwt_secret_token, settings.jwt_algorithm)

    return sign(ACCESS_TOKEN_TYPE, ACCESS_TOKEN_TTL), int(ACCESS_TOKEN_TTL.total_seconds()), sign(REFRESH_TOKEN_TYPE, REFRESH_TOKEN_TTL)


async def _verified_user(session: AsyncSession, token: str, typ: str) -> tuple[User, dict[str, Any]]:
    settings = get_settings()
    claims = decode(token, settings.jwt_secret_token, settings.jwt_algorithm)

    # Both types share a key, so this is all that stops one being replayed as the other.
    if claims.get("typ") != typ:
        raise TokenError(f"not an {typ} token")

    try:
        user_id = uuid.UUID(claims["sub"])
    except (KeyError, ValueError) as exc:
        raise TokenError("unusable subject") from exc

    user = await user_service.get_by_id(session, user_id)

    # Signature still valid but the row is gone: a deleted user's token dies now rather than at `exp`.
    if user is None:
        raise TokenError("user no longer exists")

    return user, claims


async def user_from_token(session: AsyncSession, token: str) -> User:
    user, _ = await _verified_user(session, token, ACCESS_TOKEN_TYPE)

    return user


async def refresh(session: AsyncSession, token: str) -> tuple[str, int, str]:
    user, claims = await _verified_user(session, token, REFRESH_TOKEN_TYPE)
    auth_time = claims.get("auth_time")

    if not isinstance(auth_time, int):
        raise TokenError("no auth_time")

    if datetime.now(UTC) - datetime.fromtimestamp(auth_time, UTC) > SESSION_MAX_AGE:
        raise TokenError("session past its maximum age")

    return issue_tokens(user, auth_time)
