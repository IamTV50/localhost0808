from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    # Defaulted rather than required so a missing field and an empty one both reach the route's 400.
    username: str = Field(default="", max_length=64)
    password: str = Field(default="", max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
