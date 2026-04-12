# Contributing

## Before you commit

- Run the frontend build: `cd frontend && npm run build`.
- Run Python imports if you changed backend: `source .venv/bin/activate && python -c "import backend.main.server"` from `backend/main` or start `uvicorn` briefly.
- Keep **secrets out of git** — use `.env` locally (gitignored).

## Dependency conventions

- **Python:** Add packages to the **root** `requirements.txt` only. Subfolder `requirements.txt` files must **not** duplicate pins; they use `-r ../../requirements.txt`.
- **Node:** Add dependencies in the **package** that imports them (`frontend/package.json` or `backend/crime/package.json`). Root `package.json` is for convenience scripts only.

## Code style

- Match existing formatting (`.editorconfig`).
- Prefer small, focused changes; avoid unrelated refactors in the same PR.

## Docs

When you change ports, env vars, or startup steps, update:

- `README.md` (quick start)
- `docs/SETUP.md` or `docs/ENVIRONMENT.md` as appropriate
