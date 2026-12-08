# Scratch file: Run executes it and shows what it prints. It calls the app in memory with
# FastAPI's test client: change the requests to try your routes.
from fastapi.testclient import TestClient

from src.app import create_app

client = TestClient(create_app())
created = client.post("/links", json={"url": "https://example.com", "code": "ex"})
print("POST /links", created.status_code, created.text)
visit = client.get("/links/ex", follow_redirects=False)
print("GET /links/ex", visit.status_code, visit.headers.get("location"))
