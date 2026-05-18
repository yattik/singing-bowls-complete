#!/bin/bash
# ============================================================
# start-all.sh - Start servers in LOCAL DEV mode (macOS/Linux)
# ============================================================
# Run from: project root directory
#
# This script:
#   1. Resets environment.ts to use localhost (dev mode)
#   2. Starts NestJS backend on port 3000
#   3. Starts Angular frontend on port 4200
#
# For sharing with remote testers, use start-share.sh instead.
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

# --- Kill any existing processes on ports 3000 and 4200 ---
echo -e "${GRAY}Checking for processes on ports 3000 and 4200...${NC}"
for port in 3000 4200; do
    pid=$(lsof -ti :$port 2>/dev/null || true)
    if [ -n "$pid" ]; then
        echo -e "${GRAY}  Killing process $pid on port $port${NC}"
        kill -9 $pid 2>/dev/null || true
        sleep 1
    fi
done

# --- Ensure environment.ts uses localhost (dev mode) ---
echo -e "${GRAY}Ensuring dev mode configuration...${NC}"
if [[ "$OSTYPE" == "darwin"* ]]; then
    sed -i '' "s|apiUrl:.*'[^']*'|apiUrl: 'http://localhost:3000/api/v1'|" "$ENV_FILE"
else
    sed -i "s|apiUrl:.*'[^']*'|apiUrl: 'http://localhost:3000/api/v1'|" "$ENV_FILE"
fi
echo -e "${GRAY}  apiUrl -> http://localhost:3000/api/v1${NC}"

echo ""
echo -e "${CYAN}========================================${NC}"
echo -e "${CYAN}  Starting Singing Bowls (Dev Mode)${NC}"
echo -e "${CYAN}========================================${NC}"
echo ""

# --- Cleanup function ---
cleanup() {
    echo ""
    echo -e "${YELLOW}Stopping servers...${NC}"
    if [ -n "$BACKEND_PID" ]; then
        kill $BACKEND_PID 2>/dev/null || true
    fi
    if [ -n "$FRONTEND_PID" ]; then
        kill $FRONTEND_PID 2>/dev/null || true
    fi
    # Kill any remaining processes on the ports
    for port in 3000 4200; do
        pid=$(lsof -ti :$port 2>/dev/null || true)
        if [ -n "$pid" ]; then
            kill -9 $pid 2>/dev/null || true
        fi
    done
    echo -e "${GREEN}Both servers stopped.${NC}"
    exit 0
}

trap cleanup SIGINT SIGTERM

# Start Backend (NestJS) in background
echo -e "${YELLOW}[1/2] Starting Backend (NestJS) server...${NC}"
cd "$BACKEND_DIR"
npm run start:dev 2>&1 | sed "s/^/[Backend]  /" &
BACKEND_PID=$!

# Start Frontend (Angular) in background
echo -e "${YELLOW}[2/2] Starting Frontend (Angular) server...${NC}"
cd "$FRONTEND_DIR"
npm start 2>&1 | sed "s/^/[Frontend] /" &
FRONTEND_PID=$!

echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  Both servers are starting!${NC}"
echo -e "${GREEN}  Backend  -> http://localhost:3000${NC}"
echo -e "${GREEN}  Frontend -> http://localhost:4200${NC}"
echo -e "${GREEN}  API Docs -> http://localhost:3000/api/docs${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo -e "${GRAY}Press Ctrl+C to stop both servers.${NC}"
echo -e "${GRAY}To share with remote testers, use: ./start-share.sh${NC}"
echo ""

# Wait for both processes
wait
