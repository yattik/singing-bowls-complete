#!/bin/bash
# ============================================================
# start-share.sh - Share local servers via Cloudflare Tunnels (macOS/Linux)
# ============================================================
# Run from: project root directory
#
# This script:
#   1. Starts the NestJS backend (port 3000)
#   2. Starts the Angular frontend (port 4200)
#   3. Creates Cloudflare tunnels for both ports
#   4. Auto-patches environment.ts with the backend tunnel URL
#   5. Restores environment.ts to localhost on exit
#
# Prerequisites: cloudflared (install: brew install cloudflared)
# ============================================================

set -e

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

# --- Paths ---
ENV_FILE="$ROOT_DIR/Singing bowls website/src/environments/environment.ts"
BACKEND_DIR="$ROOT_DIR/singing-bowls-backend"
FRONTEND_DIR="$ROOT_DIR/Singing bowls website"

# --- Colors ---
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
MAGENTA='\033[0;35m'
GRAY='\033[0;90m'
NC='\033[0m' # No Color

# --- Ensure cloudflared is installed ---
if ! command -v cloudflared &> /dev/null; then
    echo -e "${YELLOW}cloudflared not found. Attempting to install...${NC}"
    if [[ "$OSTYPE" == "darwin"* ]]; then
        if command -v brew &> /dev/null; then
            brew install cloudflared
        else
            echo -e "${RED}ERROR: Homebrew not found. Install cloudflared manually:${NC}"
            echo "  brew install cloudflared"
            echo "  OR download from https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
            exit 1
        fi
    else
        echo -e "${RED}ERROR: Please install cloudflared manually from:${NC}"
        echo "  https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
        exit 1
    fi
fi
echo -e "${GRAY}cloudflared $(cloudflared --version)${NC}"

# --- Save original environment.ts ---
ORIGINAL_ENV=$(cat "$ENV_FILE")

# --- Helper functions ---
restore_environment() {
    echo -e "\n${YELLOW}Restoring environment.ts to localhost...${NC}"
    echo "$ORIGINAL_ENV" > "$ENV_FILE"
    echo -e "${GREEN}environment.ts restored.${NC}"
}

set_api_url() {
    local url="$1"
    if [[ "$OSTYPE" == "darwin"* ]]; then
        sed -i '' "s|apiUrl:.*'[^']*'|apiUrl: '$url'|" "$ENV_FILE"
    else
        sed -i "s|apiUrl:.*'[^']*'|apiUrl: '$url'|" "$ENV_FILE"
    fi
}

# --- Cleanup function ---
cleanup() {
    echo ""
    echo -e "${YELLOW}Stopping all servers and tunnels...${NC}"

    # Kill background processes
    [ -n "$BACKEND_PID" ] && kill $BACKEND_PID 2>/dev/null || true
    [ -n "$FRONTEND_PID" ] && kill $FRONTEND_PID 2>/dev/null || true
    [ -n "$BACKEND_TUNNEL_PID" ] && kill $BACKEND_TUNNEL_PID 2>/dev/null || true
    [ -n "$FRONTEND_TUNNEL_PID" ] && kill $FRONTEND_TUNNEL_PID 2>/dev/null || true

    # Kill any orphan cloudflared processes
    pkill -f "cloudflared tunnel" 2>/dev/null || true

    # Restore environment.ts
    restore_environment

    # Clean up temp files
    rm -f /tmp/cf_backend_tunnel.log /tmp/cf_frontend_tunnel.log

    echo -e "${GREEN}All stopped. Environment restored to dev mode.${NC}"
    exit 0
}

trap cleanup SIGINT SIGTERM EXIT

# ============================================================
echo ""
echo -e "${CYAN}========================================================${NC}"
echo -e "${CYAN}  Singing Bowls - Cloudflare Tunnel Share Mode${NC}"
echo -e "${CYAN}========================================================${NC}"
echo ""

# --- Step 1: Reset environment.ts to localhost ---
set_api_url "http://localhost:3000/api/v1"

# --- Step 2: Start Backend ---
echo -e "${YELLOW}[1/4] Starting Backend (NestJS) on port 3000...${NC}"
cd "$BACKEND_DIR"
npm run start:dev > /dev/null 2>&1 &
BACKEND_PID=$!

# --- Step 3: Start Backend Cloudflare tunnel ---
echo -e "${YELLOW}[2/4] Starting Cloudflare tunnel for Backend (port 3000)...${NC}"
rm -f /tmp/cf_backend_tunnel.log
cloudflared tunnel --url http://localhost:3000 2>&1 | tee /tmp/cf_backend_tunnel.log &
BACKEND_TUNNEL_PID=$!

# --- Step 4: Wait for backend tunnel URL ---
echo -e "${GRAY}  Waiting for backend tunnel URL...${NC}"
BACKEND_TUNNEL_URL=""
MAX_WAIT=60
WAITED=0
while [ -z "$BACKEND_TUNNEL_URL" ] && [ $WAITED -lt $MAX_WAIT ]; do
    sleep 2
    WAITED=$((WAITED + 2))
    if [ -f /tmp/cf_backend_tunnel.log ]; then
        BACKEND_TUNNEL_URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /tmp/cf_backend_tunnel.log | head -1)
    fi
done

if [ -z "$BACKEND_TUNNEL_URL" ]; then
    echo -e "${RED}ERROR: Could not get backend tunnel URL after ${MAX_WAIT}s.${NC}"
    echo -e "${RED}Check your internet connection and try again.${NC}"
    exit 1
fi

echo -e "${GREEN}  Backend tunnel: $BACKEND_TUNNEL_URL${NC}"

# --- Step 5: Patch environment.ts with backend tunnel URL ---
echo -e "${YELLOW}[3/4] Patching environment.ts with tunnel URL...${NC}"
set_api_url "$BACKEND_TUNNEL_URL/api/v1"
echo -e "${GREEN}  apiUrl -> $BACKEND_TUNNEL_URL/api/v1${NC}"

# --- Step 6: Start Frontend ---
echo -e "${YELLOW}[4/4] Starting Frontend (Angular) on port 4200...${NC}"
cd "$FRONTEND_DIR"
npm start > /dev/null 2>&1 &
FRONTEND_PID=$!

# --- Wait for frontend to be ready ---
echo -e "${GRAY}  Waiting for Angular to build...${NC}"
WAITED=0
while [ $WAITED -lt 120 ]; do
    sleep 3
    WAITED=$((WAITED + 3))
    if lsof -ti :4200 > /dev/null 2>&1; then
        echo -e "${GREEN}  Frontend ready on port 4200 (${WAITED}s)${NC}"
        break
    fi
done

# --- Step 7: Start Frontend Cloudflare tunnel ---
echo -e "${YELLOW}  Starting Cloudflare tunnel for Frontend (port 4200)...${NC}"
rm -f /tmp/cf_frontend_tunnel.log
cloudflared tunnel --url http://localhost:4200 2>&1 | tee /tmp/cf_frontend_tunnel.log &
FRONTEND_TUNNEL_PID=$!

# --- Wait for frontend tunnel URL ---
FRONTEND_TUNNEL_URL=""
WAITED=0
while [ -z "$FRONTEND_TUNNEL_URL" ] && [ $WAITED -lt $MAX_WAIT ]; do
    sleep 2
    WAITED=$((WAITED + 2))
    if [ -f /tmp/cf_frontend_tunnel.log ]; then
        FRONTEND_TUNNEL_URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /tmp/cf_frontend_tunnel.log | head -1)
    fi
done

if [ -z "$FRONTEND_TUNNEL_URL" ]; then
    echo -e "${RED}ERROR: Could not get frontend tunnel URL after ${MAX_WAIT}s.${NC}"
    exit 1
fi

# ============================================================
# All ready — show the shareable URLs
# ============================================================
echo ""
echo -e "${GREEN}========================================================${NC}"
echo -e "${GREEN}  All servers and tunnels are running!${NC}"
echo -e "${GREEN}========================================================${NC}"
echo ""
echo -e "  SHARE THIS URL WITH YOUR TESTER:"
echo ""
echo -e "    ${CYAN}$FRONTEND_TUNNEL_URL${NC}"
echo ""
echo -e "${GRAY}  Backend API tunnel:${NC}"
echo -e "${GRAY}    $BACKEND_TUNNEL_URL${NC}"
echo ""
echo -e "${GRAY}  Local servers:${NC}"
echo -e "${GRAY}    Backend  -> http://localhost:3000${NC}"
echo -e "${GRAY}    Frontend -> http://localhost:4200${NC}"
echo ""
echo -e "${YELLOW}  Press Ctrl+C to stop everything and restore dev config.${NC}"
echo ""

# Copy URL to clipboard (macOS)
if [[ "$OSTYPE" == "darwin"* ]]; then
    echo "$FRONTEND_TUNNEL_URL" | pbcopy
    echo -e "${GREEN}  (URL copied to clipboard!)${NC}"
elif command -v xclip &> /dev/null; then
    echo "$FRONTEND_TUNNEL_URL" | xclip -selection clipboard
    echo -e "${GREEN}  (URL copied to clipboard!)${NC}"
fi

# Wait for all background processes
wait
