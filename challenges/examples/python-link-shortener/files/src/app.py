from fastapi import FastAPI
from pydantic import BaseModel


class Link(BaseModel):
    code: str
    url: str
    visits: int = 0


def create_app() -> FastAPI:
    """A new app with its own empty in-memory state: each test builds one."""
    app = FastAPI()
    return app
