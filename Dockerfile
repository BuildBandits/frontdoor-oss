# Stage 1: Build frontend and production node_modules
# Pinned to an exact patch release (Node.js 26 LTS). Check for a newer
# security release before every build: 26.15.1 fixes CVE-2026-143945 (memory
# corruption in JSON.parse(), Critical) on top of the 7 December 2026 fixes.
ARG NODE_IMAGE=node:26.15.1-bookworm-slim
# Optional short commit hash recorded in backups,
# e.g. --build-arg COMMIT_SHA=$(git rev-parse --short HEAD).
ARG COMMIT_SHA=
# "release" on images built from a GitHub release (docker-publish.yml): turns on
# the new-release notice for owners and admins. Empty on :dev and local builds.
ARG BUILD_CHANNEL=
FROM ${NODE_IMAGE} AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Optional plugin loader settings baked into the frontend at build time
# (see docs/plugins.md; the plugin platform is currently locked off).
ARG VITE_FRONTDOOR_PLUGIN_MANIFESTS=
ARG VITE_FRONTDOOR_PLUGIN_MODULES=
ARG VITE_FRONTDOOR_ENABLE_SAMPLE_PLUGIN=
ENV VITE_FRONTDOOR_PLUGIN_MANIFESTS=${VITE_FRONTDOOR_PLUGIN_MANIFESTS} \
    VITE_FRONTDOOR_PLUGIN_MODULES=${VITE_FRONTDOOR_PLUGIN_MODULES} \
    VITE_FRONTDOOR_ENABLE_SAMPLE_PLUGIN=${VITE_FRONTDOOR_ENABLE_SAMPLE_PLUGIN}
RUN npm run build \
    && npm prune --omit=dev \
    && npm cache clean --force

# Stage 2: Production. The stage is named so that ci.yml and docker-publish.yml
# can rebuild it without the layer cache (no-cache-filters: runtime).
FROM ${NODE_IMAGE} AS runtime
ARG COMMIT_SHA
ARG BUILD_CHANNEL

# Debian security fixes published after the base image was built are applied
# here. This only works on a build that does not reuse this layer from a cache:
# a cached layer keeps the packages of the day it was first built. npm is
# removed: the app runs with plain `node` and never installs anything at
# runtime, and npm's bundled dependencies (tar) only add CVEs.
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends gosu \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

WORKDIR /app

RUN groupadd --system --gid 1001 frontdoor \
    && useradd --system --uid 1001 --gid frontdoor --home-dir /app --shell /sbin/nologin frontdoor \
    && mkdir -p /data

COPY --from=builder --chown=frontdoor:frontdoor /app/node_modules ./node_modules
COPY --from=builder --chown=frontdoor:frontdoor /app/dist ./dist/
COPY --chown=frontdoor:frontdoor server/ ./server/
COPY --chown=frontdoor:frontdoor shared/ ./shared/
# package.json provides the app version recorded in backups.
COPY --chown=frontdoor:frontdoor package.json ./
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
    && chown frontdoor:frontdoor /data

# Keep every writable path on the /data volume so it survives image upgrades.
ENV NODE_ENV=production \
    DATABASE_PATH=/data/frontdoor.db \
    AVATAR_CACHE_DIR=/data/avatar-cache \
    APP_ICON_CACHE_DIR=/data/app-icon-cache \
    BRANDING_ASSET_DIR=/data/branding \
    PLUGIN_ASSET_DIR=/data/plugins \
    COMMIT_SHA=${COMMIT_SHA} \
    BUILD_CHANNEL=${BUILD_CHANNEL}
EXPOSE 3001

LABEL org.opencontainers.image.title="Frontdoor" \
      org.opencontainers.image.source="https://github.com/BuildBandits/frontdoor-oss" \
      org.opencontainers.image.licenses="MIT"

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://localhost:3001/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server/index.js"]
