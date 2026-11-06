from pydantic import BaseModel

from app.dto.fields import ResponseModel


class LoginRequest(BaseModel):
    # Unconstrained on purpose: the route decides, so every bad login is one 400 with a readable message.
    username: str = ""
    password: str = ""
    # Thirty days whether used or not, through a cookie that outlives the browser; otherwise an hour idle and twelve at most.
    remember: bool = False


class TokenResponse(ResponseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
