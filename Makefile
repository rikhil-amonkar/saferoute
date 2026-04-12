# SafeRoute — convenience targets (optional; shell scripts work everywhere)
.PHONY: help setup install-py install-node start

help:
	@echo "SafeRoute targets:"
	@echo "  make setup       - Run scripts/setup.sh (venv + pip + npm installs + .env copy)"
	@echo "  make install-py  - pip install -r requirements.txt (uses .venv if present)"
	@echo "  make install-node - npm install in backend/crime and frontend"
	@echo "  make start       - ./start.sh (crime :8000, API :8080, UI :5173)"

setup:
	@chmod +x scripts/setup.sh && ./scripts/setup.sh

install-py:
	@if [ -d .venv ]; then . .venv/bin/activate && pip install -r requirements.txt; \
	else python3 -m venv .venv && . .venv/bin/activate && pip install --upgrade pip && pip install -r requirements.txt; fi

install-node:
	npm run install:crime
	npm run install:frontend

start:
	@chmod +x start.sh && ./start.sh
