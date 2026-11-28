from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

KNOWN_DEV_SECRETS = {
    "dev-only-secret-change-me-0123456789abcdef",
    "local-demo-secret-not-for-production-0000",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://relay:relay-local-only@127.0.0.1:5433/relay?connect_timeout=5"
    model_provider: Literal["fixture", "openai"] = "fixture"
    model_name: str = "gpt-4.1-mini"
    openai_api_key: SecretStr | None = None
    demo_mode: bool = True
    auth_secret: SecretStr = SecretStr("dev-only-secret-change-me-0123456789abcdef")
    allowed_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])

    max_tool_calls: int = 6
    max_model_rounds: int = 3
    run_timeout_s: float = 45.0
    tool_timeout_s: float = 2.0
    model_timeout_s: float = 20.0
    max_message_chars: int = 2000
    runs_per_minute: int = 20
    proposal_ttl_s: int = 900
    stale_refund_days: int = 30
    allow_live_demo: bool = False
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_cache_dir: str = ".cache/fastembed"

    @model_validator(mode="after")
    def _check(self) -> "Settings":
        if len(self.auth_secret.get_secret_value()) < 32:
            raise ValueError("AUTH_SECRET must be at least 32 characters")
        if self.model_provider == "openai" and not self.openai_api_key:
            raise ValueError("MODEL_PROVIDER=openai requires OPENAI_API_KEY")
        if not self.demo_mode and self.auth_secret.get_secret_value() in KNOWN_DEV_SECRETS:
            raise ValueError("AUTH_SECRET must be set to a private value when DEMO_MODE=false")
        if self.demo_mode and self.model_provider == "openai" and not self.allow_live_demo:
            raise ValueError(
                "DEMO_MODE lets anyone sign in, so a paid model needs ALLOW_LIVE_DEMO=true and a localhost-only bind"
            )
        return self

    @property
    def live_available(self) -> bool:
        return self.openai_api_key is not None


@lru_cache
def get_settings() -> Settings:
    return Settings()
