# Sypher — common developer tasks.
#
# Package manager is bun (bun.lock is the source of truth). All targets are
# thin wrappers around the package.json scripts so you can use either:
#   make dev      (or: bun run dev)
#
# Web app (TanStack Start + Express):
#   make dev                # full dev stack (frontend SSR on :3000, API on :3001)
#   make build && make start

# Docker self-hosting:
#   make docker-up    (build + start MySQL + app)
#   make docker-down

.PHONY: install dev dev-web dev-api tunnel share build start typecheck smoke check persist \
        flutter-setup flutter-get flutter-analyze flutter-test flutter-run \
        flutter-build-linux flutter-build-android flutter-build-windows \
        check-flutter test-env \
        docker-up docker-down docker-logs clean

API_BASE ?= http://localhost:3001

install: ## Install dependencies (bun)
	bun install

dev: ## Run Vite + backend together (hot reload)
	bun run dev

dev-web: ## Frontend only (Start SSR on :3000)
	bun run dev:web

dev-api: ## Backend only (Express + WS on :3001)
	bun run dev:api

tunnel: ## Share the local UI on a public Cloudflare URL (needs dev/start running)
	bun run tunnel

share: ## Start the app and open a public Cloudflare tunnel in one command
	bun run share

build: ## Production build (Start client+server -> dist/)
	bun run build

start: ## Production: SSR server + proxied Express backend (one process)
	bun run start

typecheck: ## Strict TypeScript check (frontend)
	bun run typecheck

smoke: ## Integration test suite (boots isolated in-memory server)
	bun run smoke

check: typecheck smoke ## Run all web checks

persist: ## Verify demo-mode persistence across restarts
	node scripts/check-persist.mjs

# ── test environment ───────────────────────────────────────────────────

test-env: ## Boot the API backend + run the Flutter suite against it
	@echo "== Sypher test environment =="
	@if curl -sf -m 1 http://localhost:3001/api/health >/dev/null 2>&1; then \
	  echo "backend already running on :3001 — reusing it"; \
	  cd $(FLUTTER_DIR) && $(FLUTTER) test; \
	else \
	  echo "starting backend on :3001 ..."; \
	  BACKEND_PORT=3001 node server/index.mjs > /tmp/sypher-testenv.log 2>&1 & \
	  echo $$! > /tmp/sypher-testenv.pid; \
	  for i in $$(seq 1 30); do curl -sf -m 1 http://localhost:3001/api/health >/dev/null 2>&1 && break; sleep 0.5; done; \
	  cd $(FLUTTER_DIR) && $(FLUTTER) test; status=$$?; \
	  kill $$(cat /tmp/sypher-testenv.pid) 2>/dev/null; \
	  echo "backend stopped (log: /tmp/sypher-testenv.log)"; \
	  exit $$status; \
	fi

# ── Docker self-hosting ────────────────────────────────────────────────

docker-up: ## Build + start self-hosted stack (MySQL + app)
	docker compose up -d --build

docker-down: ## Stop the stack
	docker compose down

docker-logs: ## Follow app logs
	docker compose logs -f app

clean: ## Remove build output and local data
	rm -rf dist data uploads flutter/build

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-24s\033[0m %s\n", $$1, $$2}'
