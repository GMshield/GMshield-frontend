# GMshield-frontend

The web interface of GMshield, an assistant for tabletop RPG game masters: a game master uploads rulebooks and notes,
asks questions that are answered with their sources, and creates rules, stories, characters, monsters and encounters
for a campaign.

This application is a Backend for Frontend. The browser talks only to it; only its server-side code, under
`src/server`, calls the backend. It is built with Next.js (App Router) and React in TypeScript, on Node.js.

## How it fits with the other applications

| Application | What it is |
|---|---|
| **GMshield-frontend** (this one) | The only public application: pages, forms, and relays for uploads, pictures and answer streams |
| GMshield-backend | Java and Spring Boot REST API, the system of record. Not public: it accepts calls only with the frontend's service credential |
| GMshield-worker | Python AI worker: reads the uploaded materials and writes the answers and drafts |
| [GMshield-pipeline](https://github.com/GMshield/GMshield-pipeline) | Self-hosted CI/CD: tests, scans, builds and deploys every application |

The frontend holds no data of its own. It keeps cookies, relays requests to the backend with the session token, and
renders what the backend answers. It knows the backend through a copy of its public OpenAPI document,
`contracts/public.json`, from which the request and response types are generated.

## What a game master can do

- Sign in with Google, or sign up with an email address and a password.
- Organize a library: game systems, campaigns, and the files (materials) that belong to them.
- Upload large files in resumable parts, follow their processing, review pages and quality reports.
- Ask questions in a conversation and read the answer as it is written, with the cited pages one click away.
- Use five creation assistants (rules, stories, characters, monsters, encounters) and save drafts as artifacts.
- Search the library, browse the records extracted from materials, and correct them.
- Keep Shields (game master screens) with notes and a dice roller that works offline.
- Manage the account: preferences, email, password, data export, deletion.
- As an administrator: accounts, the allowlist, blocks, limits, the AI spending ceiling, incident notices.

The interface is in Brazilian Portuguese and English, in a dark and a light theme.

## Stack

| What | Version |
|---|---|
| Node.js | 26.13.0 LTS |
| Next.js (App Router) | 16.4.6 |
| React and React DOM | 19.2.9 |
| TypeScript | 7.0.2 |
| Vitest (tests), with jsdom and Testing Library | 5.0.5 |
| openapi-typescript and openapi-fetch (backend types and client) | 7.13.0, 0.17.0 |
| tus-js-client and hash-wasm (resumable upload) | 4.3.1, 4.12.0 |
| react-markdown (answers) | 10.1.0 |
| Container image | `node:26.13.0-alpine3.24`, pinned by digest |

Every dependency is pinned exactly. The full list and the rule for updating are in
[docs/dependencies.md](docs/dependencies.md).

## Structure

| Path | Holds |
|---|---|
| `src/app` | Pages and route handlers (App Router). Signed-in pages are in the route group `(signed-in)`; relays are under `api/v1` |
| `src/components` | The components, each with its CSS Module |
| `src/client` | Browser-side modules: the upload, the conversation stream, rolls, drafts |
| `src/server` | Server-only code: settings, logs, the backend client and the calls to it. Every module starts with `import 'server-only'` |
| `src/messages` | Every user-facing string, in `pt-BR.json` and `en.json` |
| `src/proxy.ts` | Runs before every request: security headers, the same-origin rule, session renewal |
| `src/instrumentation.ts` | Checks the settings when the server starts |
| `contracts/public.json` | The frontend's copy of the backend's public OpenAPI document |
| `stand-in-backend/` | A tiny Node server that answers the contract with examples, for test mode |
| `scripts/` | The helper that runs tools needing the TypeScript 6 compiler API |
| `test/` | Vitest tests |
| `.gmshield/pipeline.toml` | What the pipeline needs to know to build, scan and deploy this application |
| `docs/` | The detailed documentation (see [Documentation](#documentation)) |

The full map, file by file, is in [docs/structure.md](docs/structure.md).

## Install, run and test

You need Node.js 26.13.0.

```sh
npm ci
npm test            # Vitest, including a real `next build` of a scratch copy
npm run lint
npm run typecheck
npm run build       # .next/standalone
```

To run the frontend alone, start the stand-in backend and the frontend in test mode. Test mode needs no secret and
no Google account:

```sh
npm run stand-in-backend &                                                  # http://127.0.0.1:8080
GMSHIELD_MODE=test GMSHIELD_BACKEND_URL=http://127.0.0.1:8080 npm run dev   # http://127.0.0.1:3000
```

To work on the whole application, use the shared development setup in `GMshield-backend/dev` (`dev/start`), which
starts the frontend after the backend.

The container images are built from the multi-stage `Dockerfile`:

```sh
docker build --target test .        # lint, type check, tests with coverage, build
docker build -t gmshield-frontend . # the production image
```

More commands, the test layout and the other image stages are in [docs/development.md](docs/development.md).

## Configuration

The settings come from the environment and are checked when the server starts. A refused start logs the names of the
settings at fault, never a value, and exits with status 78. [`.env.example`](.env.example) lists them.

| Setting | Meaning |
|---|---|
| `GMSHIELD_BACKEND_URL` | The backend's address, `http` or `https`. Required outside test mode |
| `GMSHIELD_FRONTEND_CREDENTIAL` | The service credential sent on every backend call. Required outside test mode; the one secret. It may come as a file instead |
| `GMSHIELD_MODE` | Unset, or `test` (the stand-in backend, a fixed public credential) |
| `NODE_EXTRA_CA_CERTS` | Node's setting: the private authority's certificate, needed to trust an `https` backend |
| `GMSHIELD_ALLOWED_HOSTS` | Optional: the `host[:port]` values the frontend answers. Any other `Host` gets a 421 |
| `GMSHIELD_CONTACT_EMAIL` | Optional: the contact address shown to visitors and in `security.txt` |
| `GMSHIELD_CLIENT_ADDRESS_HEADER` | Optional: the header in which a trusted proxy gives the visitor's IP address |

There is no `NEXT_PUBLIC_` variable: nothing of the configuration reaches the browser. Formats, defaults and the
secret-as-a-file rule are in [docs/configuration.md](docs/configuration.md).

## Security in short

- **One public application.** No browser code calls the backend. The backend client sends a fixed set of headers, the
  service credential from the settings and the session token, never caches, and gives up after 2 seconds.
- **Content-Security-Policy.** The site's own origin only, with a new nonce per request. No `style` attributes, no
  JavaScript `eval` (only WebAssembly compilation, for the upload's hash), `frame-ancestors 'none'`, and form posts to
  the site itself and Google's sign-in only.
- **Other headers.** `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, a
  restrictive `Permissions-Policy`, same-origin opener and resource policies, and `Strict-Transport-Security` over
  HTTPS.
- **Same-origin rule.** POST, PUT, PATCH and DELETE are refused with a 403 unless they come from the site's own
  origin. The relays that the proxy skips apply the same rule themselves.
- **Allowed hosts.** With `GMSHIELD_ALLOWED_HOSTS` set, a request for any other host gets a 421.
- **Cookies.** All are `__Host-`, `Secure`, `SameSite=Lax`, `Path=/`. The session, sign-in, sign-up and preference cookies
  are also `HttpOnly`. The session token rotates, and an ended session returns to the page it left after sign-in.
- **Not found, not forbidden.** Another owner's item looks like a missing one, and error codes are never shown.
- **Logs.** One JSON object per line, with ids and error types: never content, a token, an address or a secret.
- **Container.** The production image runs as UID 10001 with a read-only root filesystem and no capabilities, and has
  no internet access.
- **`/.well-known/security.txt`** gives the contact address.

The details are in [docs/requests-and-security.md](docs/requests-and-security.md) and
[docs/sign-in-and-sessions.md](docs/sign-in-and-sessions.md).

### Cookies

| Cookie | Holds |
|---|---|
| `__Host-gmshield-session` | The session token and when to renew it |
| `__Host-gmshield-sign-in` | The token of a sign-in attempt with Google (10 minutes) |
| `__Host-gmshield-pending` | A sign-up waiting for its confirmation |
| `__Host-gmshield-return` | The page to come back to after an ended session (1 hour) |
| `__Host-gmshield-theme`, `__Host-gmshield-lang` | The theme and the language (1 year) |
| `__Host-gmshield-sidebar`, `__Host-gmshield-view` | Whether the sidebar is open, and how each list is shown (1 year; the page writes them) |
| `__Host-gmshield-flash` | What an action says once it has succeeded, read once by the next page (30 seconds) |

## Delivery

| Branch | What happens on push |
|---|---|
| `develop` | The pipeline runs the tests, a secret scan, static analysis, dependency and image scans and an active security scan. Its quality gate decides whether the code may go to `main` |
| `main` | Only code that passed on `develop`. The pipeline builds and publishes the production image, deploys it, scans it passively, and rolls back on failure |

Work on a feature branch, merge into `develop`, then open a pull request from `develop` to `main`. The health check
is `GET /api/health`: it answers 200 only when the backend answers with a recent enough contract version, so the
backend is deployed first.

## Documentation

| File | What it holds |
|---|---|
| [docs/structure.md](docs/structure.md) | The full map of the repository, path by path |
| [docs/requests-and-security.md](docs/requests-and-security.md) | Backend calls, the proxy and its headers, the same-origin and allowed-hosts rules, `security.txt`, health, logs, rate limits |
| [docs/sign-in-and-sessions.md](docs/sign-in-and-sessions.md) | Sign-in with Google, session cookies and renewal, sign-up and sign-in with a password, recovery, password rules, terms and privacy notice |
| [docs/shell-and-navigation.md](docs/shell-and-navigation.md) | Theme and language, the signed-in shell, the chat sidebar and profile menu, the landing page |
| [docs/ui-patterns.md](docs/ui-patterns.md) | The patterns every screen uses: page header, buttons, feedback, notifications, list views, paging, previews, texts and error messages |
| [docs/design-system.md](docs/design-system.md) | Design tokens, the two themes, the rules for stylesheets, the contrast test |
| [docs/uploads-and-materials.md](docs/uploads-and-materials.md) | Resumable upload and its relay, the guided upload, page pictures, quality report, photo sets, replacing, deleting and downloading a material |
| [docs/conversations.md](docs/conversations.md) | Questions and streamed answers, sources and the source view, stop and failures, scope and model knowledge, dismissing and bookmarking |
| [docs/systems-and-campaigns.md](docs/systems-and-campaigns.md) | Systems, campaigns and the switcher, the party, the item encyclopedia |
| [docs/records-and-search.md](docs/records-and-search.md) | Library search, record types, browsing, correcting and deleting records, ontology proposals |
| [docs/artifacts-and-checks.md](docs/artifacts-and-checks.md) | Artifacts written by hand, drafts saved from a conversation, the rule check and the balance check |
| [docs/shields-and-dice.md](docs/shields-and-dice.md) | Shields, notes, the dice roller and its formula grammar, stored and waiting rolls |
| [docs/account-and-administration.md](docs/account-and-administration.md) | The Account page, data export, account deletion, and the Administration area |
| [docs/backend-contract.md](docs/backend-contract.md) | The contract copy, generated types, how to refresh them, the minimum contract version, deploy order by version |
| [docs/configuration.md](docs/configuration.md) | Every setting with its format and default, test mode, the secret as a file |
| [docs/development.md](docs/development.md) | Build, tests, running locally, the stand-in backend, images, branches, the pipeline contract |
| [docs/dependencies.md](docs/dependencies.md) | Every pinned version and the update rule |

[AGENTS.md](AGENTS.md) holds the instructions for coding agents.

## License

The code is under the MIT License: see [LICENSE](LICENSE). The D&D System Reference Document 5.2.1, whose attribution
the app shows with the sample library, stays under CC-BY-4.0.
