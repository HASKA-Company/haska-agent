# Contributing to HASKA Agent

Thank you for your interest in contributing to **HASKA Agent**!

## Development Prerequisites

- Node.js `>= 22.0.0` (Node 24 recommended)
- pnpm `>= 10.0.0`
- Git

## Local Setup

```bash
git clone https://github.com/HASKA-Company/haska-agent.git
cd haska-agent
pnpm install
pnpm build
pnpm test
```

## Engineering Standards

1. **Zero Bloat**: Keep `@haska-agent/core`, `@haska-agent/server`, and `@haska-agent/cli` free of unnecessary runtime dependencies.
2. **Honest Capabilities**: Never add fake UI toggles or claim provider/model features that are not wired to real wire parameters.
3. **Security First**: Any new tool must declare its risk tier, enforce `PathGuard` / `CommandPolicy` / `NetworkPolicy` as applicable, pass through `PermissionEngine`, and redact secrets.
4. **Bilingual Parity**: Every user-facing string in `@haska-agent/web` must be added in both English (`en.ts`) and Arabic (`ar.ts`) using CSS logical properties for RTL/LTR support.
5. **Licensing**: All contributions are licensed under Apache-2.0. Never copy proprietary code or introduce copyleft (GPL/AGPL) dependencies. Run `pnpm audit:licenses` and `pnpm audit:secrets` before opening a PR.

## Pull Request Checklist

- [ ] `pnpm typecheck` passes
- [ ] `pnpm build` passes
- [ ] `pnpm test` passes (unit, integration, e2e, security)
- [ ] `pnpm audit:licenses` passes
- [ ] `pnpm audit:secrets` passes
- [ ] Documentation updated for user-facing or provider changes
