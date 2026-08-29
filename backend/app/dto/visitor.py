from pydantic import BaseModel


class VisitorRead(BaseModel):
    ip: str
