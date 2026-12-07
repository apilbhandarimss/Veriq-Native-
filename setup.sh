#!/usr/bin/env bash
set -euo pipefail

echo "=================================================="
echo "  Veriq All-in-One Unix/macOS Bootstrapper"
echo "=================================================="

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js 20+ is required. Install from https://nodejs.org/ and re-run."
  exit 1
fi

if [ ! -f "package.json" ]; then
  if ! command -v git >/dev/null 2>&1; then
    echo "[ERROR] package.json not found and git is not installed."
    exit 1
  fi
  DEFAULT_URL="https://github.com/apilbhandarimss/Veriq.git"
  read -r -p "GitHub repo URL [$DEFAULT_URL]: " REPO_URL
  REPO_URL="${REPO_URL:-$DEFAULT_URL}"
  git clone "$REPO_URL" Veriq
  cd Veriq
elif [ -d ".git" ] && command -v git >/dev/null 2>&1; then
  read -r -p "Pull latest changes from GitHub first? (y/N): " DO_PULL
  if [[ "${DO_PULL,,}" == "y" ]]; then
    git pull
  fi
fi

node scripts/setup.mjs "$@"
