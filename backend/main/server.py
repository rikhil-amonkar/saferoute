#!/usr/bin/env python3
"""
FastAPI server wrapping the SafeRoute combined backend.
Start with: uvicorn server:app --port 8080 --reload
"""

from __future__ import annotations

import io
import sys
import contextlib
from pathlib import Path

try:
    from dotenv import load_dotenv

    _REPO_ROOT = Path(__file__).resolve().parents[2]
    load_dotenv(_REPO_ROOT / ".env")
except ImportError:
    pass

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from run import build_combined_output

app = FastAPI(title="SafeRoute API", version="1.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RouteRequest(BaseModel):
    start: str
    end: str
    transport: str = "all"
    n_stops: int = 4


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "SafeRoute Combined API"}


@app.post("/api/route")
def get_route(req: RouteRequest):
    if not req.start.strip() or not req.end.strip():
        raise HTTPException(status_code=400, detail="Both start and end are required")

    try:
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            result = build_combined_output(
                start_name=req.start.strip(),
                end_name=req.end.strip(),
                n_stops=req.n_stops,
                transport=req.transport,
            )
        return result
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8080)
