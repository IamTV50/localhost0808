import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class SessionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_agent: str | None
    ip: str | None
    remember: bool
    date_created: datetime
    date_last_used: datetime
    date_expires: datetime
    # Whether this is the session the request itself came in on.
    current: bool = False
