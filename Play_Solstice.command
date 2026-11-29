#!/bin/bash
cd "$(dirname "$0")"
PORT=8080
echo "Starting SOLSTICE on http://localhost:${PORT} ..."
echo "Press Ctrl+C to stop when you're done playing."
(sleep 1 && open "http://localhost:${PORT}") &
if command -v python3 >/dev/null 2>&1; then
  python3 -m http.server "${PORT}" --directory dist
elif command -v npx >/dev/null 2>&1; then
  npx -y serve dist -l "${PORT}"
else
  echo "Please install Python 3 or Node.js to run the local server."
  read -p "Press Enter to exit..."
fi
