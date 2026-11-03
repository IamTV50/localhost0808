"""The body of every error a route raises itself. FastAPI's own 422 is its `HTTPValidationError`."""

from typing import Any

from pydantic import BaseModel


class HTTPError(BaseModel):
    detail: str


def errors(*statuses: int) -> dict[int | str, dict[str, Any]]:
    """A route's `responses=`, so the spec lists what it raises and the frontend's mocks are held to it."""
    return {status: {"model": HTTPError} for status in statuses}
