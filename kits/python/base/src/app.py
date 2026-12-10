from fastapi import FastAPI


def create_app() -> FastAPI:
    """A new app with its own empty in-memory state: each test builds one."""
    app = FastAPI()

    @app.get("/health")
    def health() -> dict[str, bool]:
        return {"ok": True}

    return app
