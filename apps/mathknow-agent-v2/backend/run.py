"""Convenience runner for the isolated MathKnow v2 graph API."""
from __future__ import annotations

import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[3]
BACKEND = Path(__file__).resolve().parent
for path in (ROOT / "src", BACKEND):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

import uvicorn  # noqa: E402
from main import app  # noqa: E402

if __name__ == "__main__":
    uvicorn.run(
        app,
        host=os.getenv("MATHKNOW_V2_GRAPH_HOST", "127.0.0.1"),
        port=int(os.getenv("MATHKNOW_V2_GRAPH_PORT", "8011")),
    )
