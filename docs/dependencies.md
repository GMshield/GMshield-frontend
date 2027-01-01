# Dependency versions and the update rule

The pinned version of each dependency, where it is set, and the rule for choosing a version when updating.

## The update rule

- Take the newest release that is at least two weeks old on the day of the check. On 2026-11-16 hash-wasm 4.13.0 was
  nine days old, so 4.12.0 was taken.
- A security fix is the exception: Next.js went from 16.4.3 to 16.4.6 on 2026-11-16 for the advisory
  GHSA-mfr8-8qww-v76h, and `eslint-config-next` follows Next.js.
- Every dependency is pinned exactly (no `^` or `~`) and `package-lock.json` is committed.
- The Node.js version is set in two places that must agree: `package.json` (`engines`) and the `Dockerfile`, whose
  images are pinned by version and digest.
- `npm ci` runs with `--ignore-scripts` in the image: no install script runs.

## Versions

Checked on 2027-01-01, using the newest compatible releases that were at least two weeks old.

| What | Version | Where it is set |
|---|---|---|
| Node.js | 26.13.0 LTS | `package.json` (`engines`), `Dockerfile` |
| Build and runtime image | `node:26.13.0-alpine3.24`, pinned by digest | `Dockerfile` |
| Next.js | 16.5.3 | `package.json` |
| React and React DOM | 19.2.9 (compatibility-tested; 19.3.1 regressed saved-turn focus) | `package.json` |
| TypeScript | 7.1.2 | `package.json` |
| TypeScript 6 companion (`@typescript/typescript6`) | 6.0.2 | `package.json` |
| openapi-fetch (typed client) | 0.17.0 | `package.json` |
| openapi-typescript (type generator) | 7.13.0 | `package.json` |
| tus-js-client (the browser's tus client) | 4.3.1 | `package.json` |
| hash-wasm (the whole-file SHA-256 of an upload) | 4.13.0 | `package.json` |
| react-markdown (an answer's sanitized Markdown; released 2025-03-07) | 10.1.0 | `package.json` |
| DM Sans, `@fontsource-variable/dm-sans` (OFL-1.1) | 6.0.2 | `package.json` |
| server-only (the guard of server modules) | 0.0.1 | `package.json` |
| Vitest and its V8 coverage (`@vitest/coverage-v8`) | 5.1.2 | `package.json` |
| jsdom (component tests) | 30.1.3 | `package.json` |
| Testing Library: react, dom, user-event | 16.3.3, 10.4.2, 14.6.15 | `package.json` |
| sharp (measures the backdrop in `test/contrast.test.ts` only) | 0.35.6 | `package.json` |
| ESLint, with `eslint-config-next` | 10.17.0, 16.5.3 | `package.json` |
| Types: `@types/node`, `@types/react`, `@types/react-dom` | 26.6.12, 19.3.4, 19.3.0 | `package.json` |

## Notes

- `openapi-typescript` needs the TypeScript compiler API, which TypeScript 7 does not have: it runs with the
  TypeScript 6 companion, and `package.json` overrides its `typescript` peer range. See
  [backend-contract.md](backend-contract.md#generated-types).
- The runtime image upgrades a few Alpine packages without a pin (`busybox`, `busybox-binsh`, `ssl_client`,
  `libcrypto3`, `libssl3`) to take current security updates, and removes npm, npx, corepack and yarn, which are not
  needed to run. The `Dockerfile` records why (checked on 2026-12-03).
