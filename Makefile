# Singing Bowls - Cross-Platform Development
# Use this Makefile on macOS/Linux as an alternative to .ps1 scripts

.PHONY: dev share setup-backend start-backend help

help: ## Show this help
	@echo "Available commands:"
	@echo "  make dev            - Start both servers in dev mode"
	@echo "  make share          - Start servers with Cloudflare tunnels"
	@echo "  make setup-backend  - Run backend setup (install deps, create .env)"
	@echo "  make start-backend  - Start backend server only"
	@echo ""
	@echo "On Windows, use the equivalent .ps1 scripts instead."

dev: ## Start both frontend and backend in dev mode
	@chmod +x start-all.sh 2>/dev/null || true
	./start-all.sh

share: ## Start servers with Cloudflare tunnels for sharing
	@chmod +x start-share.sh 2>/dev/null || true
	./start-share.sh

setup-backend: ## Setup backend (install dependencies, create .env)
	@chmod +x singing-bowls-backend/setup.sh 2>/dev/null || true
	./singing-bowls-backend/setup.sh

start-backend: ## Start backend server only
	@chmod +x singing-bowls-backend/start-server.sh 2>/dev/null || true
	./singing-bowls-backend/start-server.sh
