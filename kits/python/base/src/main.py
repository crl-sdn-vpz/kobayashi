# Scratch file: Run executes it and shows what it prints. It calls the app in memory with
# FastAPI's test client: change the requests to try your routes.
from fastapi.testclient import TestClient

from src.app import create_app

client = TestClient(create_app())
response = client.get("/health")
print(response.status_code, response.text)
