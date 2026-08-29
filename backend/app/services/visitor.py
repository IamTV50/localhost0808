from fastapi import Request

from app.config import get_settings


def client_ip(request: Request) -> str:
    peer = request.client.host if request.client is not None else "unknown"
    hops = get_settings().trusted_proxy_hops

    if hops == 0:
        return peer

    forwarded = [part.strip() for part in request.headers.get("x-forwarded-for", "").split(",") if part.strip()]

    # Anyone can send X-Forwarded-For, so only the entries our own proxies appended are believable: count from the right.
    if len(forwarded) < hops:
        return peer

    return forwarded[-hops]
