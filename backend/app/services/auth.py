"""Two signed tokens, both naming a session row that every check reads. See docs/auth.md."""

import uuid
from datetime import datetime, timedelta
from typing import Any, NamedTuple

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import User, UserSession
from app.services import sessions as session_service
from app.services import users as user_service
from app.utils.password import DECOY_HASH, verify_password
from app.utils.token import TokenError, decode, encode

ACCESS_TOKEN_TYPE = "access"
REFRESH_TOKEN_TYPE = "refresh"
ACCESS_TOKEN_TTL = timedelta(minutes=15)
# Not `__Host-`: that prefix demands `Path=/`, and this cookie is scoped to /api/auth.
REFRESH_COOKIE = "l0808_refresh"


class Issued(NamedTuple):
    access_token: str
    expires_in: int
    refresh_token: str
    # None for a session that is not remembered, so the cookie dies with the browser.
    cookie_max_age: int | None
    session_ends: datetime


async def authenticate(session: AsyncSession, username: str, password: str) -> User | None:
    user = await user_service.get_by_username(session, username)
    # A missing user still pays for a verify, so the response time does not say whether the name exists.
    matches = await verify_password(password, DECOY_HASH if user is None else user.password_hash)

    if user is None or not matches:
        return None

    return user


def build_claims(row: UserSession, typ: str, issued: datetime, expires: datetime) -> dict[str, Any]:
    return {
        "sub": str(row.user_id),
        "typ": typ,
        "sid": str(row.id),
        "jti": str(uuid.uuid4()),
        "iat": int(issued.timestamp()),
        "exp": int(expires.timestamp()),
    }


def issue_tokens(row: UserSession) -> Issued:
    settings = get_settings()
    at = session_service.now()
    access_expires = min(at + ACCESS_TOKEN_TTL, row.date_expires)

    def sign(typ: str, expires: datetime) -> str:
        return encode(build_claims(row, typ, at, expires), settings.jwt_secret_token, settings.jwt_algorithm)

    return Issued(
        access_token=sign(ACCESS_TOKEN_TYPE, access_expires),
        expires_in=int((access_expires - at).total_seconds()),
        refresh_token=sign(REFRESH_TOKEN_TYPE, session_service.deadline(row)),
        cookie_max_age=int((row.date_expires - at).total_seconds()) if row.remember else None,
        session_ends=session_service.deadline(row),
    )


async def _named_session(session: AsyncSession, token: str, typ: str) -> UserSession:
    """The row a verified token names, live or not."""
    settings = get_settings()
    claims = decode(token, settings.jwt_secret_token, settings.jwt_algorithm)

    # Both types share a key, so this is all that stops one being replayed as the other.
    if claims.get("typ") != typ:
        raise TokenError(f"not an {typ} token")

    try:
        session_id = uuid.UUID(claims["sid"])
        user_id = uuid.UUID(claims["sub"])
    except (KeyError, ValueError) as exc:
        raise TokenError("unusable claims") from exc

    row = await session_service.get(session, session_id)

    # Gone with its user, through the foreign key's cascade.
    if row is None or row.user_id != user_id:
        raise TokenError("no such session")

    return row


async def session_from_token(session: AsyncSession, token: str) -> UserSession:
    """Read on every request, which is what makes a revocation count at once rather than when the access token expires."""
    row = await _named_session(session, token, ACCESS_TOKEN_TYPE)
    at = session_service.now()

    if not session_service.is_live(row, at):
        raise TokenError("session ended")

    await session_service.touch(session, row, at)

    return row


async def refresh(session: AsyncSession, token: str) -> Issued:
    row = await _named_session(session, token, REFRESH_TOKEN_TYPE)
    at = session_service.now()

    if not session_service.is_live(row, at):
        if not row.is_expired:
            session_service.end(row, at, revoked=False)

        await session_service.sweep(session, at)
        await session.commit()

        raise TokenError("session ended")

    row.date_last_used = at
    await session_service.sweep(session, at)
    await session.commit()

    return issue_tokens(row)


async def logout(session: AsyncSession, token: str) -> None:
    """Ends the session the cookie names. A cookie that no longer verifies has nothing left to end."""
    try:
        row = await _named_session(session, token, REFRESH_TOKEN_TYPE)
    except TokenError:
        return

    if session_service.is_live(row, session_service.now()):
        await session_service.revoke(session, row)
