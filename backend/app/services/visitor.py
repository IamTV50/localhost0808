from fastapi import Request

from app.config import get_settings


def client_ip(request: Request) -> str:
    peer = request.client.host if request.client is not None else "unknown"

    if not get_settings().behind_cloudflare:
        return peer

    # Cloudflare's edge overwrites this on every request, so it is the one header here a client cannot forge.
    return request.headers.get("cf-connecting-ip", "").strip() or peer
