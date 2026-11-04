"""Field rules more than one resource states, so a title means the same thing on a note as on a series."""

from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

TITLE_MAX = 200
# The ceiling of the smallint the column is.
COUNT_MAX = 32767


def _has_alphanumeric(value: str) -> str:
    if not any(character.isalnum() for character in value):
        raise ValueError("title needs at least one alphanumeric character")

    return value


# Annotated rather than a shared validator, so `Title | None` applies the rules to the string and skips the None.
Title = Annotated[str, Field(min_length=1, max_length=TITLE_MAX), AfterValidator(_has_alphanumeric)]

Count = Annotated[int, Field(ge=1, le=COUNT_MAX)]


class ResponseModel(BaseModel):
    """A response body whose defaulted fields the spec still marks required, because they are always sent - the frontend's types are generated from it."""

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)
