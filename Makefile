# Sypher — common developer tasks.
#
# Package manager is bun (bun.lock is the source of truth). All targets are
# thin wrappers around the package.json scripts so you can use either:
#   make dev      (or: bun run dev)
#
# Web app (TanStack Start + Express):
#   make dev                # full dev stack (frontend SSR on :3000, API on :3001)
#   make build && make start
#
# Flutter client (flutter/):
#   make flutter-run                # desktop app against a local backend
#   make flutter-test               # unit/widget tests (offline-safe)
#   make test-env                   # backend + flutter tests in one go
#   make flutter-build-android|linux|windows
#
# Docker self-hosting:
#   make docker-up    (build + start MySQL + app)
#   make docker-down

.PHONY: install dev dev-web dev-api build start typecheck smoke check persist \
        flutter-setup flutter-get flutter-analyze flutter-test flutter-run \
        flutter-build-linux flutter-build-android flutter-build-windows \
        check-flutter test-env \
        docker-up docker-down docker-logs clean

# Backend the Flutter app talks to. Override per command:
#   make flutter-run API_BASE=http://10.0.2.2:3001   # Android emulator
# (Android emulators reach the host via 10.0.2.2, not localhost.)
API_BASE ?= http://localhost:3001
FLUTTER ?= flutter
FLUTTER_DIR = flutter

install: ## Install dependencies (bun)
	bun install

dev: ## Run Vite + backend together (hot reload)
	bun run dev

dev-web: ## Frontend only (Start SSR on :3000)
	bun run dev:web

dev-api: ## Backend only (Express + WS on :3001)
	bun run dev:api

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

# ── Flutter client ─────────────────────────────────────────────────────

flutter-setup: ## Scaffold missing platform folders (android/linux/windows) + fetch deps
	cd $(FLUTTER_DIR) && $(FLUTTER) create . --project-name sypher_flutter --org com.sypher --platforms=android,linux,windows
	cd $(FLUTTER_DIR) && $(FLUTTER) pub get

flutter-get: ## Fetch Dart dependencies
	cd $(FLUTTER_DIR) && $(FLUTTER) pub get

flutter-analyze: ## Static analysis (Dart)
	cd $(FLUTTER_DIR) && $(FLUTTER) analyze

flutter-test: ## Unit + widget tests (live-API test skips when no backend)
	cd $(FLUTTER_DIR) && $(FLUTTER) test

check-flutter: flutter-analyze flutter-test ## Run all Flutter checks

flutter-run: ## Run the desktop app (Linux) against a backend
	cd $(FLUTTER_DIR) && $(FLUTTER) run -d linux --dart-define=API_BASE=$(API_BASE)

flutter-build-linux: ## Release bundle for Linux desktop
	cd $(FLUTTER_DIR) && $(FLUTTER) build linux --dart-define=API_BASE=$(API_BASE)

flutter-build-android: ## Release APK (requires the Android SDK)
	cd $(FLUTTER_DIR) && $(FLUTTER) build apk --release --dart-define=API_BASE=$(API_BASE)

flutter-build-windows: ## Release bundle for Windows (run on Windows)
	cd $(FLUTTER_DIR) && $(FLUTTER) build windows --dart-define=API_BASE=$(API_BASE)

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
