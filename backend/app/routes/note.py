import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status

from app.dto.errors import errors
from app.dto.note import (
    CONTENT_MAX_BYTES,
    CONTENT_MAX_CHARS,
    PAGE_DEFAULT,
    PAGE_MAX,
    NoteCreate,
    NotePage,
    NoteRead,
    NoteSummary,
    NoteUpdate,
)
from app.lib.db import SessionDep
from app.routes.dependencies import CurrentUserDep
from app.services import note as note_service
from app.utils.cursor import CursorError

router = APIRouter(prefix="/notes", tags=["notes"], responses=errors(401))

def not_found() -> HTTPException:
    """Someone else's note answers exactly as a missing one does, so an id cannot be probed."""
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="note not found")


def check_content(content: str | None) -> None:
    """Not a Field constraint: pydantic echoes the rejected value, so a 5MB note would come back as a 5MB error."""
    if content is None:
        return

    if len(content) > CONTENT_MAX_CHARS:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"note is longer than {CONTENT_MAX_CHARS} characters",
        )

    if len(content.encode("utf-8")) > CONTENT_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="note is larger than 10MB",
        )


@router.get("", response_model=NotePage, responses=errors(400))
async def list_notes(
    current_user: CurrentUserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=PAGE_MAX)] = PAGE_DEFAULT,
    cursor: str | None = None,
) -> NotePage:
    try:
        notes, next_cursor = await note_service.page_for_user(session, current_user, limit, cursor)
    except CursorError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid cursor",
        ) from exc

    return NotePage(
        items=[NoteSummary.model_validate(note) for note in notes],
        next_cursor=next_cursor,
    )


@router.post("", response_model=NoteRead, status_code=status.HTTP_201_CREATED, responses=errors(413))
async def create_note(payload: NoteCreate, current_user: CurrentUserDep, session: SessionDep) -> NoteRead:
    check_content(payload.content)

    note = await note_service.create(session, current_user, payload)

    return NoteRead.model_validate(note)


@router.get("/{note_id}", response_model=NoteRead, responses=errors(404))
async def read_note(note_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep) -> NoteRead:
    try:
        note = await note_service.get_for_user(session, current_user, note_id)
    except note_service.NoteNotFound as exc:
        raise not_found() from exc

    return NoteRead.model_validate(note)


@router.patch("/{note_id}", response_model=NoteRead, responses=errors(404, 413))
async def update_note(
    note_id: uuid.UUID, payload: NoteUpdate, current_user: CurrentUserDep, session: SessionDep
) -> NoteRead:
    check_content(payload.content)

    try:
        note = await note_service.update(session, current_user, note_id, payload)
    except note_service.NoteNotFound as exc:
        raise not_found() from exc

    return NoteRead.model_validate(note)


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT, responses=errors(404))
async def delete_note(note_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep) -> Response:
    try:
        await note_service.delete(session, current_user, note_id)
    except note_service.NoteNotFound as exc:
        raise not_found() from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)
