# SafeRoute

**SafeRoute** helps people choose safer paths for walking and transit in Philadelphia by combining crime data, transit (SEPTA), and optional rideshare context into a clear safety-aware routing experience.

## Setup

1. **Frontend** — `cd frontend && npm install` (configure `frontend/.env` with public map API keys).
2. **Backend** — `cd backend && npm install` (configure `backend/.env` with server secrets and third-party API keys).
3. **Data pipeline** — `cd data-pipeline`, create a virtual environment, install from `requirements.txt`, and configure `data-pipeline/.env` for database access.

Place raw Open Data Philly CSVs only under `data-pipeline/raw-data/`; that directory is gitignored.

## Repository hygiene

- **Line endings & binary files:** `.gitattributes`
- **Editor defaults (indent, UTF-8):** `.editorconfig`
- **Node version (nvm):** `.nvmrc`
- **Dependency update PRs (GitHub):** `.github/dependabot.yml`
- **Reporting security issues:** `SECURITY.md`

## Team

| Area | Owners |
|------|--------|
| Frontend (React / React Native) | Roshan & Shaan |
| Backend (Node / Express) | Rikhil |
| Data pipeline (Python & PostGIS) | Wik |
