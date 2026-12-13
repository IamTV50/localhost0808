"""Every environment variable the backend reads. Nothing else calls `os.environ`."""

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import AnyUrl, Base64Bytes, BeforeValidator, Field, PostgresDsn, UrlConstraints
from pydantic_settings import BaseSettings, SettingsConfigDict


def _blank_is_missing(value: object) -> object:
    return None if isinstance(value, str) and not value.strip() else value


BlankIsMissing = BeforeValidator(_blank_is_missing)
HttpsUrl = Annotated[AnyUrl, UrlConstraints(allowed_schemes=["https"], host_required=True)]

SHARING_KEYS = ("r2_endpoint_url", "r2_access_key_id", "r2_secret_access_key", "r2_bucket", "share_master_key")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        # A rejected secret would otherwise be echoed into the logs.
        hide_input_in_errors=True,
    )

    database_url: PostgresDsn
    jwt_secret_token: str = Field(min_length=32)
    jwt_algorithm: str = "HS256"
    # Whether Cloudflare's edge fronts this deployment, and so whether CF-Connecting-IP can be believed.
    behind_cloudflare: bool = False
    # Picks this deployment's share of the one R2 free tier; a missing value falls back to the smaller cap.
    app_env: Literal["production", "development"] = "development"
    # File sharing needs all five and is off without them - see docs/shares.md. A url or master key that is set but malformed still refuses to start.
    r2_endpoint_url: Annotated[HttpsUrl | None, BlankIsMissing] = None
    r2_access_key_id: Annotated[str | None, BlankIsMissing] = None
    r2_secret_access_key: Annotated[str | None, BlankIsMissing] = None
    r2_bucket: Annotated[str | None, BlankIsMissing] = None
    share_master_key: Annotated[Annotated[Base64Bytes, Field(min_length=32, max_length=32)] | None, BlankIsMissing] = None

    @property
    def missing_sharing_keys(self) -> list[str]:
        return [key.upper() for key in SHARING_KEYS if getattr(self, key) is None]

    @property
    def sharing_enabled(self) -> bool:
        return not self.missing_sharing_keys

    @property
    def r2_endpoint(self) -> str | None:
        """Cloudflare shows the url with the bucket's name on the end in one place and without it in another; the client adds it itself."""
        url = self.r2_endpoint_url

        if url is None:
            return None

        return f"https://{url.host}" + (f":{url.port}" if url.port not in (None, 443) else "")

    @property
    def sqlalchemy_url(self) -> str:
        """Neon hands out `postgresql://...`; SQLAlchemy needs the driver named."""
        url = str(self.database_url)

        for prefix in ("postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]

        return url


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
