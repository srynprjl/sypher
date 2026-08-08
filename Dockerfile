# Sypher — multi-stage Docker build.
#
# Stage 1: install deps and build the frontend (TanStack Start).
# Stage 2: runtime image with Node + the built dist/ + the production server.
#
# scripts/prod-server.mjs is the production entry: it serves the SSR HTML +
# dist/client assets, and spawns the Express/WebSocket backend on PORT+1
# (proxied internally) — one exposed port is enough.

# ── build stage ─────────────────────────────────────────────────────
FROM node:20-alpine AS build
WORKDIR /app

# Install with bun for speed; lockfile is bun.lock.
RUN npm install -g bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# ── runtime stage ───────────────────────────────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN npm install -g bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

COPY --from=build /app/dist ./dist
COPY server ./server
COPY scripts ./scripts

# Uploads dir (override with UPLOAD_DIR env or a volume mount).
RUN mkdir -p /app/uploads

EXPOSE 3000
CMD ["bun", "scripts/prod-server.mjs"]
