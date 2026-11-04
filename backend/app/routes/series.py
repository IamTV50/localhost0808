import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status

from app.dto.errors import errors
from app.dto.series import (
    PAGE_DEFAULT,
    PAGE_MAX,
    QUERY_MAX,
    SeriesCreate,
    SeriesPage,
    SeriesRead,
    SeriesUpdate,
)
from app.lib.db import SessionDep
from app.routes.dependencies import CurrentUserDep
from app.services import series as series_service
from app.utils.cursor import CursorError

router = APIRouter(prefix="/series", tags=["series"], responses=errors(401))


def not_found() -> HTTPException:
    """Someone else's series answers exactly as a missing one does, so an id cannot be probed."""
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="series not found")


def title_taken() -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail="already tracking that title")


@router.get("", response_model=SeriesPage, responses=errors(400))
async def list_series(
    current_user: CurrentUserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=PAGE_MAX)] = PAGE_DEFAULT,
    cursor: str | None = None,
    q: Annotated[str | None, Query(max_length=QUERY_MAX)] = None,
) -> SeriesPage:
    query = None if q is None else q.strip()

    try:
        series, next_cursor = await series_service.page_for_user(session, current_user, limit, cursor, query)
    except CursorError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid cursor",
        ) from exc

    return SeriesPage(
        items=[SeriesRead.model_validate(one) for one in series],
        next_cursor=next_cursor,
    )


@router.post("", response_model=SeriesRead, status_code=status.HTTP_201_CREATED, responses=errors(409))
async def create_series(payload: SeriesCreate, current_user: CurrentUserDep, session: SessionDep) -> SeriesRead:
    try:
        series = await series_service.create(session, current_user, payload)
    except series_service.SeriesTitleTaken as exc:
        raise title_taken() from exc

    return SeriesRead.model_validate(series)


@router.get("/{series_id}", response_model=SeriesRead, responses=errors(404))
async def read_series(series_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep) -> SeriesRead:
    try:
        series = await series_service.get_for_user(session, current_user, series_id)
    except series_service.SeriesNotFound as exc:
        raise not_found() from exc

    return SeriesRead.model_validate(series)


@router.patch("/{series_id}", response_model=SeriesRead, responses=errors(404, 409))
async def update_series(
    series_id: uuid.UUID, payload: SeriesUpdate, current_user: CurrentUserDep, session: SessionDep
) -> SeriesRead:
    try:
        series = await series_service.update(session, current_user, series_id, payload)
    except series_service.SeriesNotFound as exc:
        raise not_found() from exc
    except series_service.SeriesTitleTaken as exc:
        raise title_taken() from exc

    return SeriesRead.model_validate(series)


@router.delete("/{series_id}", status_code=status.HTTP_204_NO_CONTENT, responses=errors(404))
async def delete_series(series_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep) -> Response:
    try:
        await series_service.delete(session, current_user, series_id)
    except series_service.SeriesNotFound as exc:
        raise not_found() from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)
