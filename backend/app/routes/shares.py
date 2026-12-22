import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path, Request, Response, status
from starlette.requests import ClientDisconnect

from app.config import get_settings
from app.dto.errors import errors
from app.dto.shares import ShareConfig, ShareCreate, ShareLink, SharePreview, ShareRead, ShareUpload, ShareUsage
from app.lib.db import BriefSessionDep, SessionDep
from app.lifespan import clean_up_shares
from app.models import FileShare
from app.routes.dependencies import CurrentUserDep
from app.routes.files import gone, serve
from app.services.shares import limits, reads, uploads
from app.services.shares.reads import ShareNotFound


def require_sharing() -> None:
    if not get_settings().sharing_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="file sharing is not available",
        )


router = APIRouter(prefix="/shares", tags=["shares"])
# Everything that needs storage. The two routes outside it answer without: config says so, and a preview is gone like any dead link.
stored = APIRouter(prefix="/shares", tags=["shares"], dependencies=[Depends(require_sharing)], responses=errors(401, 503))


def not_found() -> HTTPException:
    """Someone else's share answers exactly as a missing one does, so an id cannot be probed."""
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="share not found")


def to_read(share: FileShare) -> ShareRead:
    return ShareRead(
        id=share.id,
        filename=share.original_filename,
        url=reads.path_of(share),
        is_public=share.is_public,
        size_bytes=share.size_bytes,
        mime_type=share.mime_type,
        created_at=share.created_at,
        expires_at=share.expires_at,
    )


@router.get("/config", response_model=ShareConfig, responses=errors(401))
async def read_config(_: CurrentUserDep) -> ShareConfig:
    return ShareConfig(
        available=get_settings().sharing_enabled,
        max_file_bytes=limits.MAX_FILE_BYTES,
        part_size_bytes=limits.PART_SIZE_BYTES,
        expiry_default_hours=limits.EXPIRY_DEFAULT_HOURS,
        expiry_presets_hours=list(limits.EXPIRY_PRESETS_HOURS),
        expiry_max_hours=limits.EXPIRY_MAX_HOURS,
    )


# For a media element, which cannot send a bearer token: the one in the url stands in for it.
@router.get(
    "/{share_id}/content",
    response_class=Response,
    responses={200: {"content": {"application/octet-stream": {}}}} | errors(404, 502),
)
async def read_content(share_id: uuid.UUID, token: str, request: Request, session: BriefSessionDep) -> Response:
    try:
        return await serve(request, await reads.previewed(session, share_id, token), named=True)
    except ShareNotFound as exc:
        raise gone() from exc


@stored.get("/usage", response_model=ShareUsage)
async def read_usage(_: CurrentUserDep, session: SessionDep) -> ShareUsage:
    return ShareUsage(used_bytes=await uploads.used_bytes(session), max_bytes=uploads.cap_bytes())


@stored.get("", response_model=list[ShareRead])
async def list_shares(current_user: CurrentUserDep, session: SessionDep, background: BackgroundTasks) -> list[ShareRead]:
    background.add_task(clean_up_shares)

    return [to_read(share) for share in await uploads.list_for_user(session, current_user)]


@stored.post("", response_model=ShareUpload, status_code=status.HTTP_201_CREATED, responses=errors(502, 507))
async def start_upload(payload: ShareCreate, current_user: CurrentUserDep, session: SessionDep) -> ShareUpload:
    try:
        share = await uploads.start(session, current_user, payload)
    except uploads.StorageFull as exc:
        raise HTTPException(
            status_code=status.HTTP_507_INSUFFICIENT_STORAGE,
            detail="storage full, try again after some links expire",
        ) from exc

    return ShareUpload(id=share.id, part_size=limits.PART_SIZE_BYTES, part_count=uploads.part_count(share.size_bytes))


@stored.put(
    "/{share_id}/parts/{number}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=errors(400, 404, 409, 502),
    # The body is read by hand, as it arrives, so the spec has to be told there is one.
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/octet-stream": {"schema": {"type": "string", "format": "binary"}}},
        }
    },
)
async def upload_part(
    share_id: uuid.UUID,
    number: Annotated[int, Path(ge=1)],
    request: Request,
    current_user: CurrentUserDep,
    session: SessionDep,
) -> Response:
    header = request.headers.get("content-length", "")
    length = int(header) if header.isdecimal() else None

    try:
        await uploads.put_part(session, current_user, share_id, number, length, request.stream())
    except ShareNotFound as exc:
        raise not_found() from exc
    except uploads.AlreadyComplete as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="the upload is already complete") from exc
    except uploads.WrongPart as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ClientDisconnect:
        # A cancelled upload. Nobody reads this answer; it only keeps the cancel out of the error log.
        return Response(status_code=status.HTTP_400_BAD_REQUEST)

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@stored.post("/{share_id}/complete", response_model=ShareLink, responses=errors(400, 404, 502))
async def complete_upload(share_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep) -> ShareLink:
    try:
        share = await uploads.complete(session, current_user, share_id)
    except ShareNotFound as exc:
        raise not_found() from exc
    except uploads.UploadMismatch as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="the file did not arrive whole, upload it again",
        ) from exc

    return ShareLink(url=reads.path_of(share), expires_at=share.expires_at)


@stored.post("/{share_id}/preview", response_model=SharePreview, responses=errors(404))
async def preview_share(share_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep) -> SharePreview:
    try:
        share = await reads.owned(session, current_user, share_id)
    except ShareNotFound as exc:
        raise not_found() from exc

    return SharePreview(
        url=f"/api/shares/{share.id}/content?token={reads.preview_token(share)}",
        filename=share.original_filename,
        size_bytes=share.size_bytes,
        mime_type=share.mime_type,
        previewable=reads.is_inline(share),
        created_at=share.created_at,
        expires_at=share.expires_at,
    )


@stored.delete("/{share_id}", status_code=status.HTTP_204_NO_CONTENT, responses=errors(404, 502))
async def delete_share(share_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep) -> Response:
    try:
        await uploads.remove(session, current_user, share_id)
    except ShareNotFound as exc:
        raise not_found() from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)
