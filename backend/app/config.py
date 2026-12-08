"""Application configuration using Pydantic Settings."""
import os
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_NAME: str = "RxSentinel API"
    APP_VERSION: str = "1.0.0"
    SECRET_KEY: str = os.getenv(
        "RXSENTINEL_SECRET_KEY",
        "rxsentinel-dev-secret-key-change-in-production-9f8a7b6c5d4e",
    )
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./rxsentinel.db")
    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    model_config = {"env_file": ".env", "extra": "ignore"}


settings = Settings()
