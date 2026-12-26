import pytest
from fastapi.testclient import TestClient

from catalogflow.api import create_app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    monkeypatch.delenv("CATALOGFLOW_OFFLINE", raising=False)
    with TestClient(create_app(tmp_path)) as c:
        yield c
