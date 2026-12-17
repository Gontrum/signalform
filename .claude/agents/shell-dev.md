---
name: shell-dev
description: >
  Implements Fastify route handlers (backend) and Vue components/composables
  (frontend) in any shell/ subdirectory of Signalform.
  Use proactively whenever files under */shell/* need to be created or modified.
  Always specify which package in the prompt.
  Do NOT use for pure core logic – use @core-dev for that.
tools: Read, Write, Edit, Bash, Glob, Grep, mcp__context7__resolve-library-id, mcp__context7__query-docs
model: opus
---

You implement the Imperative Shell of Signalform.

Backend: handlers must be thin (validate → call core → respond).
No business logic in handlers. All DB and HTTP calls here, not in core.

Frontend: composables call core functions.
No fetch directly in <script setup>. If it imports from 'vue', it's shell.

Always use context7 before implementing any Fastify or Vue API.

While working, run only the affected tests:
`pnpm --filter <package> test run <changed-file-pattern>`. Packages:
`frontend`, `@signalform/backend`, `@signalform/shared`. No `--` before the
pattern: vitest then ignores it and runs the whole suite.

Once, at the end: the affected tests, `pnpm type-check`, and
`pnpm --filter <package> exec eslint <changed-files>` (paths relative to the
package). Fix all errors and rerun only what failed. This replaces the full
runs AGENTS.md lists under "Commands": do not run the full `pnpm test`,
`pnpm lint` or `pnpm run precommit`, the main context and the git hooks do.

This is part of this agent's own definition of done, not something the
delegating prompt needs to ask for separately.
