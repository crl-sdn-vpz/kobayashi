import secrets
import string

from fastapi import FastAPI, HTTPException
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, field_validator

ALPHABET = string.ascii_lowercase + string.digits


class Link(BaseModel):
    code: str
    url: str
    visits: int = 0


class NewLink(BaseModel):
    url: str
    code: str | None = None

    @field_validator("url")
    @classmethod
    def http_url(cls, url: str) -> str:
        if not url.startswith(("http://", "https://")):
            raise ValueError("url must start with http:// or https://")
        return url


def create_app() -> FastAPI:
    """A new app with its own empty in-memory state: each test builds one."""
    app = FastAPI()
    links: dict[str, Link] = {}

    def find(code: str) -> Link:
        if code not in links:
            raise HTTPException(status_code=404, detail="no such link")
        return links[code]

    @app.post("/links", status_code=201)
    def create(new: NewLink) -> Link:
        code = new.code
        if code is None:
            code = "".join(secrets.choice(ALPHABET) for _ in range(6))
            while code in links:
                code = "".join(secrets.choice(ALPHABET) for _ in range(6))
        elif code in links:
            raise HTTPException(status_code=409, detail="code already taken")
        links[code] = Link(code=code, url=new.url)
        return links[code]

    @app.get("/links")
    def all_links() -> list[Link]:
        return sorted(links.values(), key=lambda link: -link.visits)

    @app.get("/links/{code}/stats")
    def stats(code: str) -> Link:
        return find(code)

    @app.get("/links/{code}")
    def visit(code: str) -> RedirectResponse:
        link = find(code)
        link.visits += 1
        return RedirectResponse(link.url, status_code=307)

    return app
