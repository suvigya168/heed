# Heed: one image serves the API and the built web app on port 8080.
# Starts with no env vars, no .env file and no API keys.

# ---- 1. Build the web app ----
FROM node:22-bookworm-slim AS web
WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# ---- 2. Build the server ----
FROM node:22-bookworm-slim AS server
WORKDIR /build/server
COPY server/package.json server/package-lock.json ./
# better-sqlite3 ships prebuilt binaries for linux-x64/arm64 inside the package,
# so no compiler is needed; skipping install scripts avoids a node-gyp rebuild.
RUN npm ci --no-audit --no-fund --ignore-scripts
COPY server/ ./
RUN npm run build && npm prune --omit=dev

# ---- 3. Runtime ----
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    PUBLIC_DIR=/app/public
WORKDIR /app
COPY --from=server /build/server/package.json ./package.json
COPY --from=server /build/server/node_modules ./node_modules
COPY --from=server /build/server/dist ./dist
COPY --from=web /build/web/dist ./public
# The named volume is initialised from this directory, so it is owned by the
# unprivileged node user from the first start.
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
VOLUME ["/data"]
CMD ["node", "dist/index.js"]
