#!/bin/bash
# AUMSHOP Backend - Quick Start Script (macOS/Linux)
# Run this script after installing Node.js to setup the project

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

# --- Colors ---
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
GRAY='\033[0;90m'
NC='\033[0m'

echo -e "${GREEN}🚀 AUMSHOP Backend Setup${NC}"
echo -e "${GREEN}=========================${NC}"
echo ""

# Check Node.js
echo -e "${YELLOW}Checking Node.js installation...${NC}"
if command -v node &> /dev/null; then
    NODE_VERSION=$(node --version)
    echo -e "${GREEN}✅ Node.js version: $NODE_VERSION${NC}"
else
    echo -e "${RED}❌ Node.js not found! Please install Node.js from https://nodejs.org/${NC}"
    echo -e "${GRAY}   On macOS: brew install node${NC}"
    exit 1
fi

# Check npm
if command -v npm &> /dev/null; then
    NPM_VERSION=$(npm --version)
    echo -e "${GREEN}✅ npm version: $NPM_VERSION${NC}"
else
    echo -e "${RED}❌ npm not found!${NC}"
    exit 1
fi

echo ""
echo -e "${YELLOW}Step 1: Installing dependencies...${NC}"
echo -e "${GRAY}(This may take 3-5 minutes)${NC}"
npm install

if [ $? -eq 0 ]; then
    echo -e "${GREEN}✅ Dependencies installed successfully!${NC}"
else
    echo -e "${RED}❌ Failed to install dependencies${NC}"
    exit 1
fi

echo ""
echo -e "${YELLOW}Step 2: Setting up environment file...${NC}"
if [ ! -f ".env" ]; then
    cp ".env.example" ".env"
    echo -e "${GREEN}✅ Created .env file from template${NC}"
    echo -e "${YELLOW}⚠️  Please edit .env with your database credentials${NC}"
else
    echo -e "${CYAN}ℹ️  .env file already exists${NC}"
fi

echo ""
echo -e "${YELLOW}Step 3: Checking PostgreSQL...${NC}"
PG_RUNNING=false

# Check if postgres is running via process or docker
if pgrep -x "postgres" > /dev/null 2>&1; then
    echo -e "${GREEN}✅ PostgreSQL is running (local)${NC}"
    PG_RUNNING=true
elif docker ps 2>/dev/null | grep -q "postgres"; then
    echo -e "${GREEN}✅ PostgreSQL is running (Docker)${NC}"
    PG_RUNNING=true
fi

if [ "$PG_RUNNING" = false ]; then
    echo -e "${YELLOW}⚠️  PostgreSQL not detected${NC}"
    echo ""
    echo -e "${CYAN}Option 1: Install PostgreSQL locally${NC}"
    if [[ "$OSTYPE" == "darwin"* ]]; then
        echo -e "${GRAY}  brew install postgresql@15${NC}"
        echo -e "${GRAY}  brew services start postgresql@15${NC}"
    else
        echo -e "${GRAY}  sudo apt install postgresql${NC}"
        echo -e "${GRAY}  sudo systemctl start postgresql${NC}"
    fi
    echo ""
    echo -e "${CYAN}Option 2: Use Docker (recommended)${NC}"
    echo -e "${GRAY}  Run this command:${NC}"
    echo -e "${GRAY}  docker run --name singing-bowls-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=singing_bowls_db -p 5432:5432 -d postgres:15${NC}"
fi

echo ""
echo -e "${GREEN}=========================${NC}"
echo -e "${GREEN}✅ Setup Complete!${NC}"
echo -e "${GREEN}=========================${NC}"
echo ""
echo -e "${YELLOW}Next Steps:${NC}"
echo "1. Edit .env file with your database credentials"
echo "2. Make sure PostgreSQL is running"
echo "3. Run: npm run start:dev"
echo "4. Visit: http://localhost:3000/api/docs"
echo ""
echo -e "${CYAN}📚 Documentation:${NC}"
echo -e "${GRAY}  - README.md - Quick overview${NC}"
echo -e "${GRAY}  - docs/SETUP_GUIDE.md - Detailed setup instructions${NC}"
echo -e "${GRAY}  - docs/IMPLEMENTATION_SUMMARY.md - Complete feature list${NC}"
echo ""
echo -e "${CYAN}Need help? Check docs/SETUP_GUIDE.md for troubleshooting!${NC}"
