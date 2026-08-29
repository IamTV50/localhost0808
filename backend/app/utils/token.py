from typing import Any

import jwt


class TokenError(Exception):
    """Absent, malformed, expired, or wrongly signed. One error so the caller cannot leak which."""


def encode(claims: dict[str, Any], secret: str, algorithm: str) -> str:
    return jwt.encode(claims, secret, algorithm=algorithm)


def decode(token: str, secret: str, algorithm: str) -> dict[str, Any]:
    # A one-item allowlist: trusting the token's own header is how a verifier gets talked into `alg: none`.
    try:
        return jwt.decode(token, secret, algorithms=[algorithm])
    except jwt.PyJWTError as exc:
        raise TokenError(str(exc)) from exc
