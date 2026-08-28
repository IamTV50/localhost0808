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

    database_url: PostgresDsn = Field(
        description="Neon connection string. Paste it as Neon gives it to you.",
    )

    @property
    def sqlalchemy_url(self) -> str:
        """Neon hands out `postgresql://…`; SQLAlchemy needs the driver named."""
        url = str(self.database_url)
        for prefix in ("postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        return url


@lru_cache
def get_settings() -> Settings:
    """Cached so the file is parsed once per process."""
    return Settings()  # type: ignore[call-arg]
