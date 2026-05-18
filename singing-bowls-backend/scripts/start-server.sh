#!/bin/bash
# AUMSHOP Backend Startup Script (macOS/Linux)
# Run this script to start the backend server

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

# --- Colors ---
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${GREEN}🚀 Starting AUMSHOP Backend...${NC}"
echo ""

# Check if Docker is running
echo -e "${YELLOW}📦 Checking Docker...${NC}"
if ! docker ps > /dev/null 2>&1; then
    echo -e "${RED}❌ Docker is not running. Please start Docker Desktop first.${NC}"
    exit 1
fi

# Check if PostgreSQL container is running
echo -e "${YELLOW}🗄️  Checking PostgreSQL...${NC}"
if ! docker ps | grep -q "singing-bowls-postgres"; then
    echo -e "${CYAN}   Starting PostgreSQL container...${NC}"
    docker start singing-bowls-postgres 2>/dev/null
    if [ $? -ne 0 ]; then
        echo -e "${CYAN}   Creating new PostgreSQL container...${NC}"
        docker run --name singing-bowls-postgres \
            -e POSTGRES_PASSWORD=postgres \
            -e POSTGRES_DB=singing_bowls_db \
            -p 5432:5432 \
            -d postgres:15
    fi
    sleep 3
fi
echo -e "${GREEN}   ✅ PostgreSQL is running${NC}"

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}📚 Installing dependencies...${NC}"
    npm install
fi

# Start the server
echo ""
echo -e "${GREEN}🚀 Starting NestJS server...${NC}"
echo -e "${CYAN}   API: http://localhost:3000/api/v1${NC}"
echo -e "${CYAN}   Docs: http://localhost:3000/api/docs${NC}"
echo ""
echo -e "Press Ctrl+C to stop the server"
echo ""

npm run start:dev
