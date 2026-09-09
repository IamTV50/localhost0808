"""Every environment variable the backend reads. Nothing else calls `os.environ`."""

from functools import lru_cache

from pydantic import Field, PostgresDsn
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: PostgresDsn
    jwt_secret_token: str = Field(min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_ttl_minutes: int = Field(default=60, gt=0)
    # Whether Cloudflare's edge fronts this deployment, and so whether CF-Connecting-IP can be believed.
    behind_cloudflare: bool = False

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
