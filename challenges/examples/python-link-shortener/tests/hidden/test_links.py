import re

import pytest
from fastapi.testclient import TestClient

from src.app import create_app


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app())


def test_r1_creates_links_with_or_without_a_code(client: TestClient):
    given = client.post("/links", json={"url": "https://a.example", "code": "a1"})
    assert given.status_code == 201
    assert given.json() == {"code": "a1", "url": "https://a.example", "visits": 0}
    made = client.post("/links", json={"url": "http://b.example"})
    assert made.status_code == 201
    assert re.fullmatch(r"[a-z0-9]{6}", made.json()["code"])
    assert made.json()["visits"] == 0


@pytest.mark.parametrize("url", ["ftp://x.example", "example.com", ""])
def test_r2_rejects_a_url_that_is_not_http(client: TestClient, url: str):
    assert client.post("/links", json={"url": url}).status_code == 422


def test_r2_rejects_a_code_already_taken(client: TestClient):
    client.post("/links", json={"url": "https://a.example", "code": "same"})
    taken = client.post("/links", json={"url": "https://b.example", "code": "same"})
    assert taken.status_code == 409
    assert isinstance(taken.json()["detail"], str)


def test_r3_redirects_and_counts_visits(client: TestClient):
    client.post("/links", json={"url": "https://a.example", "code": "a"})
    visit = client.get("/links/a", follow_redirects=False)
    assert visit.status_code == 307
    assert visit.headers["location"] == "https://a.example"
    client.get("/links/a", follow_redirects=False)
    assert client.get("/links/a/stats").json()["visits"] == 2
    assert client.get("/links/nope", follow_redirects=False).status_code == 404


def test_r4_stats_do_not_count_a_visit(client: TestClient):
    client.post("/links", json={"url": "https://a.example", "code": "a"})
    for _ in range(3):
        stats = client.get("/links/a/stats")
    assert stats.status_code == 200
    assert stats.json() == {"code": "a", "url": "https://a.example", "visits": 0}
    assert client.get("/links/nope/stats").status_code == 404


def test_r5_lists_most_visited_first_then_oldest(client: TestClient):
    for code in ["a", "b", "c"]:
        client.post("/links", json={"url": f"https://{code}.example", "code": code})
    client.get("/links/c", follow_redirects=False)
    listed = client.get("/links")
    assert listed.status_code == 200
    assert [link["code"] for link in listed.json()] == ["c", "a", "b"]
