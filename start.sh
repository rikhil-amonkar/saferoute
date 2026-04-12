#!/bin/bash
trap 'kill 0; exit' SIGINT SIGTERM

echo "Starting SafeRoute..."

cd "$(dirname "$0")"

lsof -i :8000 -t 2>/dev/null | xargs kill -9 2>/dev/null
lsof -i :8080 -t 2>/dev/null | xargs kill -9 2>/dev/null
lsof -i :5173 -t 2>/dev/null | xargs kill -9 2>/dev/null
sleep 0.5

echo "[1/3] Crime API (port 8000)..."
(cd backend/crime && node server.js) &

echo "[2/3] FastAPI backend (port 8080)..."
(cd backend/main && uvicorn server:app --port 8080 --host 0.0.0.0) &

echo "[3/3] Frontend dev server (port 5173)..."
(cd frontend && npm run dev) &

echo ""
echo "All servers started. Press Ctrl+C to stop all."
wait
