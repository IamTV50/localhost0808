"""HKDF-SHA256 (RFC 5869) for exactly one block, which is all a 256-bit key takes."""

import hashlib
import hmac


def derive_key(secret: bytes, info: bytes, salt: bytes = b"") -> bytes:
    extracted = hmac.digest(salt or bytes(hashlib.sha256().digest_size), secret, hashlib.sha256)

    return hmac.digest(extracted, info + b"\x01", hashlib.sha256)
