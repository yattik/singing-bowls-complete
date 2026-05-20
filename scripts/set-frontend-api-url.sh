#!/bin/bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT_DIR/Singing bowls website/src/environments/environment.ts"
LOCAL_API_URL="http://localhost:3000/api/v1"

MODE="${1:-}"
SHARE_API_URL="${2:-}"

usage() {
    echo "Usage:"
    echo "  $0 local"
    echo "  $0 share <api-url>"
    exit 1
}

if [ ! -f "$ENV_FILE" ]; then
    echo "ERROR: environment file not found: $ENV_FILE"
    exit 1
fi

case "$MODE" in
    local)
        TARGET_API_URL="$LOCAL_API_URL"
        ;;
    share)
        if [ -z "$SHARE_API_URL" ]; then
            echo "ERROR: Missing api-url for share mode."
            usage
        fi
        TARGET_API_URL="$SHARE_API_URL"
        ;;
    *)
        usage
        ;;
esac

# Keep the value single-quoted to match current file style.
perl -0pi -e "s|apiUrl:\\s*['\"][^'\"]*['\"]|apiUrl: '$TARGET_API_URL'|g" "$ENV_FILE"

if ! grep -q "apiUrl: '$TARGET_API_URL'" "$ENV_FILE"; then
    echo "ERROR: Failed to update apiUrl in $ENV_FILE"
    exit 1
fi

echo "$TARGET_API_URL"
