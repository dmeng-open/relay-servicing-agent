import os

ADMIN_URL = os.environ.get(
    "TEST_ADMIN_URL", "postgresql://relay:relay-local-only@127.0.0.1:5433/postgres?connect_timeout=5"
)
TEST_DB = "relay_test"
os.environ["DATABASE_URL"] = f"postgresql+psycopg://relay:relay-local-only@127.0.0.1:5433/{TEST_DB}?connect_timeout=5"
os.environ["MODEL_PROVIDER"] = "fixture"
os.environ["DEMO_MODE"] = "true"
os.environ["TOOL_TIMEOUT_S"] = "0.5"
os.environ.pop("OPENAI_API_KEY", None)

from collections.abc import Iterator  # noqa: E402

import psycopg  # noqa: E402
import pytest  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from alembic import command  # noqa: E402


def _recreate_database() -> None:
    with psycopg.connect(ADMIN_URL, autocommit=True) as conn:
        conn.execute(f"DROP DATABASE IF EXISTS {TEST_DB} WITH (FORCE)")
        conn.execute(f"CREATE DATABASE {TEST_DB}")


@pytest.fixture(scope="session", autouse=True)
def database() -> Iterator[None]:
    _recreate_database()
    command.upgrade(Config("alembic.ini"), "head")
    from app.db.base import session_scope
    from app.db.seed import seed

    with session_scope() as session:
        seed(session)
    yield


@pytest.fixture(scope="session")
def client(database: None) -> Iterator[TestClient]:
    from app.main import create_app

    with TestClient(create_app()) as c:
        yield c


def login(client: TestClient, principal_id: str) -> dict[str, str]:
    response = client.post("/v1/auth/demo-login", json={"principal_id": principal_id})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}
