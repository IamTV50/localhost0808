from pydantic import BaseModel


class LoginRequest(BaseModel):
    # Unconstrained on purpose: the route decides, so every bad login is one 400 with a readable message.
    username: str = ""
    password: str = ""


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
