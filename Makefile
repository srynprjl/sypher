# Sypher — common developer tasks.
#
# Package manager is bun (bun.lock is the source of truth). All targets are
# thin wrappers around the package.json scripts so you can use either:
#   make dev      (or: bun run dev)
#
# Docker self-hosting:
#   make docker-up    (build + start MySQL + app)
#   make docker-down

.PHONY: install dev dev-web dev-api build start typecheck smoke check persist \
        docker-up docker-down docker-logs clean

install: ## Install dependencies (bun)
	bun install

dev: ## Run Vite + backend together (hot reload)
	bun run dev

dev-web: ## Frontend only (Vite on :3000)
	bun run dev:web

dev-api: ## Backend only (Express + WS on :3001)
	bun run dev:api

build: ## Production frontend bundle -> dist/
	bun run build

start: ## Serve dist/ + API from one process (production)
	bun run start

typecheck: ## Strict TypeScript check (frontend)
	bun run typecheck

smoke: ## Integration test suite (boots isolated in-memory server)
	bun run smoke

check: typecheck smoke ## Run all checks

persist: ## Verify demo-mode persistence across restarts
	node scripts/check-persist.mjs

docker-up: ## Build + start self-hosted stack (MySQL + app)
	docker compose up -d --build

docker-down: ## Stop the stack
	docker compose down

docker-logs: ## Follow app logs
	docker compose logs -f app

clean: ## Remove build output and local data
	rm -rf dist data uploads

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'
