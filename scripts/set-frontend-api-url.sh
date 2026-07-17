#!/bin/bash
# ============================================================
# set-frontend-api-url.sh — Toggle the frontend apiUrl between
# local dev (localhost:3000) and remote (production).
# Usage:  ./scripts/set-frontend-api-url.sh local|remote
# ============================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT_DIR/Singing bowls website/src/environments/environment.ts"

LOCAL_URL="http://localhost:3000/api/v1"
REMOTE_URL="https://singing-bowls-backend.onrender.com/api/v1"

MODE="${1:-local}"

case "$MODE" in
  local)
    TARGET_URL="$LOCAL_URL"
    ;;
  remote)
    TARGET_URL="$REMOTE_URL"
    ;;
  share)
    # share mode: second argument is the full apiUrl to set
    TARGET_URL="${2:-}"
    if [ -z "$TARGET_URL" ]; then
      echo "Usage: $0 share <url>" >&2
      exit 1
    fi
    ;;
  *)
    echo "Usage: $0 local|remote|share <url>" >&2
    exit 1
    ;;
esac

# Replace the apiUrl line in environment.ts
if [[ "$OSTYPE" == "darwin"* ]]; then
  sed -i '' "s|apiUrl: '.*'|apiUrl: '${TARGET_URL}'|" "$ENV_FILE"
else
  sed -i "s|apiUrl: '.*'|apiUrl: '${TARGET_URL}'|" "$ENV_FILE"
fi

echo "$TARGET_URL"
