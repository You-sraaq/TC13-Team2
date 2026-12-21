"""Direct ASGI entrypoint for `uvicorn python_app.server:app --reload --port 8002`."""

from __future__ import annotations

from .api import create_app


app = create_app()
