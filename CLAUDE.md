# Mcp core

Shared TypeScript package (`@novorb/mcp-core`) of foundational utilities for building MCP
(Model Context Protocol) servers: logging, an HTTP client, retry/backoff, pagination, a unified
stdio/HTTP transport, and an `McpServer` factory.

Before changing a module, read its contributor rules (constraints and security regressions to keep) in the HQ docs at `docs/mcp/mcp-core/` (from the HQ root); they stay out of this public package.

## Design principles

1. **Secure by default (fail-closed).** Controls default to the safe state and fail *loudly* on
   misconfiguration — the HTTP transport refuses to start without auth rather than silently serving
   open; opting out is explicit (`MCP_AUTH_DISABLED=true`).
2. **Secrets never reach a sink.** Credentials must not appear in logs, thrown errors, or responses —
   the logger redacts sensitive-keyed metadata, normalized errors carry only `status`/`statusText`, and
   a raw error object is never passed to a logger. *Defense-in-depth:* redact even though callers
   shouldn't pass secrets in the first place.
3. **Outbound HTTP is hardened at the client, not per-caller.** `maxRedirects: 0`, response/body size
   caps, timeouts, and idempotent-only retries are set once on the shared client so no caller can forget.
4. **Constant-time comparison and bounded input.** Token checks use `timingSafeEqual`; request bodies
   are size- and content-type-limited.
5. **Every security fix ships a regression test** — one that *fails if the vulnerability returns* (e.g.
   asserting no `api_key` survives serialization), not just a behavior test.
6. **Standalone, dependency-light, no business logic.** Builds in isolation (`tsconfig.json` has no
   `extends`), keeps a minimal dependency surface, and stays a pure utility layer — easy to trust and
   audit. The protocol dependencies are the `@modelcontextprotocol/*` packages,
   listed in `docs/sdk.md`, which mcp-core owns and re-exports for its consumers.

## Working here

- Source is in `src/` (the logger and redaction live in `src/utils/`, the test harness in
  `src/testing/`), tests mirror it in `tests/`, one test file per module. The `./logger` export subpath
  maps to `dist/utils/logger.js`, `./testing` to `dist/testing/index.js`.
- Typecheck with `pnpm run typecheck` (the `src` build plus `tsconfig.examples.json`, which covers the
  example suites, the harness tests and the fixtures).
- Build with `pnpm run build` (runs `tsc`).
- Run tests with `node bin/mcp-core-jest.mjs` (`--coverage` for the 85% gate; it sets
  `--experimental-vm-modules` portably). The same file ships as the `mcp-core-jest` bin for consumers:
  it resolves the consumer's jest from cwd, so never add jest as a runtime dependency here. Keep it
  dependency-free plain ESM (it runs before any build). It never forwards SIGINT (the terminal delivers
  it to jest; the launcher waits) and forwards SIGTERM/SIGHUP on POSIX only (on Windows `child.kill` is
  TerminateProcess).
- ESM package (`"type": "module"`). `tsconfig.json` is self-contained (no `extends`) so it builds standalone.
- Node version is pinned in `.nvmrc`. Uses pnpm; when the checkout sits inside another pnpm workspace, run it as
  `corepack pnpm <cmd> --ignore-workspace` (install: `corepack pnpm install --frozen-lockfile --ignore-scripts --ignore-workspace`),
  so the parent workspace is never touched.
- Type mocks precisely (`jest.fn<Signature>()`, `jest.Mock<T>`, real SDK/axios types) — no `any` in tests.
- Local consumer link: from a consumer dir, `pnpm add @novorb/mcp-core@link:<relative path to this package>`
  (the consumer resolves `dist/`, so run `pnpm run build` here first). Do not use `pnpm link --global`.

## Testing

Every module has a test file under `tests/` and every exported function is covered (ESM `ts-jest`),
with coverage **enforced at 85%** (statements/branches/functions/lines) via `jest.config.js`. Beyond
behavior, the suite includes **security regression tests** that assert a vulnerability's *absence*:
the per-module list is in the HQ docs at `docs/mcp/mcp-core/testing.md`.

## Docs

| File | Description |
|------|-------------|
| [README.md](README.md) | Overview only; user-facing detail belongs in `docs/`, one page per area, and every page is mapped in `docs-freshness.json` |
| [docs/api-reference.md](docs/api-reference.md) | Every import path and its exports; update it when an export changes |
| [docs/testing.md](docs/testing.md) | Test runner commands, conventions, and guidance for adding tests |
| [docs/sdk.md](docs/sdk.md) | The SDK through mcp-core: runtime deps, optional Express peers |
| [docs/transport.md](docs/transport.md) | stdio and HTTP, auth, guards |
| [docs/tools.md](docs/tools.md) | Tool definitions, response limits, cursors |
| [docs/resources-prompts-tasks.md](docs/resources-prompts-tasks.md) | Resources, prompts, notifications, tasks, requestState |
| [docs/logger.md](docs/logger.md) | Logger: sinks, redaction, PII masking |
| [docs/http-client.md](docs/http-client.md) | HTTP client and retry |
| [docs/building-a-server.md](docs/building-a-server.md) | A minimal server on `runMcpServer` |
| [docs/credentials.md](docs/credentials.md) | Credential health API |
| [docs/testing-harness.md](docs/testing-harness.md) | The consumer test harness |
| [docs/server.md](docs/server.md) | The server builder, `TOOL_ANNOTATIONS` presets and a full example |
| Other `docs/` pages | features, env, data-store, outbound-urls, pagination, protocol-features, migrating-to-v3: one page per area, listed in README.md |
