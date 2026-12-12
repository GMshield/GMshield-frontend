# Development, testing and delivery

How to build, run and test the frontend, the container images, the branches and what the pipeline does with them, and
what the pipeline contract promises in production.

## Build and test

With Node.js 26.13.0:

```sh
npm ci
npm test               # Vitest (components in jsdom), including the build guard: a real `next build`
                       # of a scratch copy, then its server, fetched with each theme cookie
npm run lint
npm run typecheck
npm run build          # .next/standalone
```

`npm test`, `npm run typecheck`, `npm run build` and `npm run dev` first generate the backend types from
`contracts/public.json` (see [backend-contract.md](backend-contract.md)).

## Tests

- Vitest runs two projects (`vitest.config.ts`): `test/**/*.test.ts` in Node and `test/**/*.test.tsx` (components) in
  jsdom, with a 10-second limit per test. `@` is `src/`, and `server-only` is replaced by an empty module.
- `test/build-guard.test.ts` is the guard of `import 'server-only'` and of the built application: a real `next build`
  of a scratch copy under `.build-guard/`, then its standalone server, fetched with each theme cookie.
- `test/contrast.test.ts` checks the design tokens and the stylesheet rules (see
  [design-system.md](design-system.md)).
- `npm run test:ci` adds V8 coverage (`reports/coverage/lcov.info`, over `src/**/*.{ts,tsx}` and
  `stand-in-backend/**/*.mjs`, without the generated types) and the JUnit results (`reports/junit/junit.xml`); the
  `test` stage of the `Dockerfile` runs it.
- `npm run lint` is ESLint with no warning allowed.

## Run locally

To work on the whole application, use the shared development setup in
`GMshield-backend/dev` (`dev/start`), which starts the frontend after the backend. For a
frontend-only loop beside the stand-in backend:

```sh
npm run stand-in-backend &                                   # http://127.0.0.1:8080
GMSHIELD_MODE=test GMSHIELD_BACKEND_URL=http://127.0.0.1:8080 npm run dev   # http://127.0.0.1:3000
```

### The stand-in backend

`stand-in-backend/server.mjs` is a tiny Node server that answers every path of `contracts/public.json` with a valid
example and any other path with a 404 problem detail. Test mode (`GMSHIELD_MODE=test`) needs no secret and no Google:
see [configuration.md](configuration.md#test-mode). The other files in this folder say, feature by feature, what the
stand-in answers.

### The demo backend

Several files here mention "the demo backend": `docs/tools/frontend-demo-backend.mjs` in the GMshield documentation
workspace beside this clone, not `stand-in-backend/` and not in this repository. It keeps state in memory (accounts,
campaigns, records, Shields, rolls), refuses as the backend does, and is used to look at screens with realistic data.

## Container images

```sh
docker build --target test .
docker build --target test-reports --output type=local,dest=out .   # out/junit/, out/lcov.info
docker build --target stand-in-backend -t gmshield-stand-in-backend .
docker build -t gmshield-frontend .
docker run --rm --read-only --tmpfs /tmp --env-file frontend.env gmshield-frontend   # a mode-600 file with GMSHIELD_BACKEND_URL and GMSHIELD_FRONTEND_CREDENTIAL
```

The production image runs `node server.js` from the standalone output as UID 10001 and writes
nothing outside `/tmp`, so its root filesystem can be read-only.

## Branches and delivery

| Branch | What happens on push |
|---|---|
| `develop` | roberto-server runs unit tests, secret scan, SAST, SCA/SBOM/IaC, image scan and an active DAST scan; the quality gate decides whether this code may go to `main`. |
| `main` | Only code that already passed on `develop` is accepted. roberto-server builds and publishes the production image, deploys it, runs a passive DAST scan, and rolls back on failure. |

Work on feature branches, merge into `develop`, then open a pull request from `develop` to `main`.
Reports for every run are kept by the pipeline; see [GMshield-pipeline](https://github.com/GMshield/GMshield-pipeline).

## Pipeline contract

In production the frontend publishes no host port and joins the internal networks
`gmshield-edge` and `gmshield-app` only, so it has no internet; it reaches the backend at
`GMSHIELD_BACKEND_URL` (`~/gmshield-ci/secrets/frontend.env`): `http://gmshield-backend:8080` until the deployed
backend serves HTTPS, then GMshield-pipeline's `deploy/data-credentials.sh` moves it to
`https://gmshield-backend:8443`. For that the contract sets `certs = true` (the folder
`~/gmshield-ci/certs/frontend/`, which holds `ca.crt` only, read-only at `/run/gmshield/certs`) and
`NODE_EXTRA_CA_CERTS=/run/gmshield/certs/ca.crt`: Node adds the private authority to the ones it trusts and verifies
the backend's leaf, chain and host name, on every call, relay and health check. Issue the folder on the server
(`deploy/certs.sh issue`) before the first release that carries `certs = true`: without it the deploy is refused and
production stays as it was. A frontend that does not trust the backend's leaf answers 503 on `/api/health`, so its
deploy rolls back. It runs as 10001 with a read-only root filesystem and every capability dropped.

The pipeline reads [`.gmshield/pipeline.toml`](../.gmshield/pipeline.toml) and builds the multi-stage
`Dockerfile`: `test` runs the lint, type check, unit tests and `next build`; `test-reports` holds
the JUnit results and `lcov.info`; `stand-in-backend` is the test-mode backend; the production
image is the last stage. The health check is `GET /api/health`.
