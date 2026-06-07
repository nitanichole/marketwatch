#!/bin/bash
# Market Watch — Launch Script
# Run with: bash run.sh

cd "$(dirname "$0")"

# Create virtual environment if needed
if [ ! -d ".venv" ]; then
  echo "Setting up for the first time…"
  python3 -m venv .venv
  .venv/bin/pip install -q -r requirements.txt
  echo "Done."
fi

echo ""
echo "  Starting Market Watch…"
echo "  Open http://127.0.0.1:5050 in your browser"
echo "  Press Ctrl+C to stop."
echo ""

.venv/bin/python app.py
