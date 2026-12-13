# Puts this checkout's mcp-core over a server image that installed it from the registry, for local runs
# before a release. Run from the mcp-core directory:
#   docker build -f docker/local-overlay.Dockerfile --build-arg BASE=<server image> -t <new tag> .
# Expects the server at /app, run as `node`.
ARG BASE

FROM node:24-alpine AS core
RUN corepack enable && corepack prepare pnpm@10.8.1 --activate
WORKDIR /core
COPY package.json pnpm-lock.yaml tsconfig.json ./
COPY src ./src
RUN pnpm install --frozen-lockfile --ignore-scripts && pnpm run build
# A self-contained @sentry/node tree (the version the lockfile resolved) to put inside the installed package.
RUN mkdir /sentry && cd /sentry && npm install --ignore-scripts --omit=dev --no-audit --no-fund \
  "@sentry/node@$(node -p "require('/core/node_modules/@sentry/node/package.json').version")"

FROM ${BASE}
USER root
COPY --from=core /core/dist /tmp/mcp-core-dist
COPY --from=core /sentry/node_modules /tmp/mcp-core-deps
RUN target="$(cd /app/node_modules/@novorb/mcp-core && pwd -P)" \
 && rm -rf "$target/dist" && mv /tmp/mcp-core-dist "$target/dist" \
 && mkdir -p "$target/node_modules" && cp -R /tmp/mcp-core-deps/. "$target/node_modules/" \
 && rm -rf /tmp/mcp-core-deps
USER node
