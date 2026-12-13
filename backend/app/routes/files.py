"""The public links, mounted at the root. Not in the spec: the page never calls one, and whoever does has only the url."""

from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request, Response, status
from fastapi.responses import StreamingResponse
from starlette.types import Receive, Scope, Send

from app.lib.db import BriefSessionDep
from app.lib.storage import Download
from app.models import FileShare
from app.services.shares import reads
from app.services.shares.reads import ShareNotFound

router = APIRouter()

# no-store on the 404 too: Cloudflare caches by extension, and a deleted file would outlive itself at the edge.
GUARDS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex",
}


class DownloadResponse(StreamingResponse):
    """Starlette drops a reader that went away without closing what it was reading from, which would hold the R2 connection until garbage collection."""

    def __init__(self, download: Download, headers: dict[str, str], media_type: str) -> None:
        super().__init__(download, headers=headers, media_type=media_type)
        self.download = download

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            await super().__call__(scope, receive, send)
        finally:
            self.download.close()


def gone() -> HTTPException:
    """The one 404 for every reason there is."""
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="not found", headers=GUARDS)


async def serve(request: Request, share: FileShare, *, named: bool) -> Response:
    """`named` sends the original filename along, which a public link must not give away."""
    disposition = "inline" if reads.is_inline(share) else "attachment"

    if named:
        disposition += f"; filename*=UTF-8''{quote(share.original_filename, safe='')}"

    headers = GUARDS | {"Content-Length": str(share.size_bytes), "Content-Disposition": disposition}
    media_type = reads.content_type(share)

    if request.method == "HEAD":
        return Response(headers=headers, media_type=media_type)

    return DownloadResponse(await reads.content(share), headers=headers, media_type=media_type)


@router.api_route("/f/{name}", methods=["GET", "HEAD"], include_in_schema=False)
async def read_public_file(name: str, request: Request, session: BriefSessionDep) -> Response:
    try:
        return await serve(request, await reads.public(session, name), named=False)
    except ShareNotFound as exc:
        raise gone() from exc
