"""Stateless auth: no token, session, or device row is ever written. See docs/auth.md."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import User
from app.services import users as user_service
from app.utils.password import verify_password
from app.utils.token import TokenError, decode, encode

ACCESS_TOKEN_TYPE = "access"


async def authenticate(session: AsyncSession, username: str, password: str) -> User | None:
    user = await user_service.get_by_username(session, username)

    if user is None or not verify_password(password, user.password_hash):
        return None

    return user


def build_claims(user: User) -> dict[str, Any]:
    settings = get_settings()
    now = datetime.now(UTC)

    return {
        "sub": str(user.id),
        # `typ` and `jti` are unused today; they exist so adding refresh tokens or a denylist never changes the format.
        "typ": ACCESS_TOKEN_TYPE,
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.access_token_ttl_minutes)).timestamp()),
    }


def create_access_token(user: User) -> tuple[str, int]:
    settings = get_settings()
    token = encode(build_claims(user), settings.jwt_secret_token, settings.jwt_algorithm)

    return token, settings.access_token_ttl_minutes * 60


async def user_from_token(session: AsyncSession, token: str) -> User:
    settings = get_settings()
    claims = decode(token, settings.jwt_secret_token, settings.jwt_algorithm)

    if claims.get("typ") != ACCESS_TOKEN_TYPE:
        raise TokenError("not an access token")

    try:
        user_id = uuid.UUID(claims["sub"])
    except (KeyError, ValueError) as exc:
        raise TokenError("unusable subject") from exc

    user = await user_service.get_by_id(session, user_id)

    # Signature still valid but the row is gone: a deleted user's token dies now rather than at `exp`.
    if user is None:
        raise TokenError("user no longer exists")

    return user
