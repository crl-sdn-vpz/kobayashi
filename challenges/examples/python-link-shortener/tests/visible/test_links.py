from fastapi.testclient import TestClient

from src.app import create_app


def test_r1_creates_a_link_with_the_given_code():
    client = TestClient(create_app())
    response = client.post("/links", json={"url": "https://example.com", "code": "ex"})
    assert response.status_code == 201
    assert response.json() == {"code": "ex", "url": "https://example.com", "visits": 0}
