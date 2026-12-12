# GMshield-frontend

Web interface for GMshield, built as a Backend for Frontend. Stack: Next.js (App Router) and React
in TypeScript, on Node.js. The browser talks only to this application; only its server-side code
under `src/server` calls the backend.

## Versions

Checked on 2026-11-13 (Story 1.8's and Story 1.13's additions on 2026-11-16): each is the newest release
at least two weeks old that day (hash-wasm 4.13.0 was nine days old, so 4.12.0). Every dependency is pinned exactly and `package-lock.json` is committed.

| What | Version | Where it is set |
|---|---|---|
| Node.js | 26.13.0 LTS | `package.json` (`engines`), `Dockerfile` |
| Next.js | 16.4.3 | `package.json` |
| React and React DOM | 19.2.9 | `package.json` |
| TypeScript | 7.0.2 | `package.json` |
| Vitest and its V8 coverage | 5.0.5 | `package.json` |
| openapi-typescript (type generator) | 7.13.0 | `package.json` |
| openapi-fetch (typed client) | 0.17.0 | `package.json` |
| TypeScript 6 companion (`@typescript/typescript6`) | 6.0.2 | `package.json` |
| ESLint, with `eslint-config-next` | 10.14.0, 16.4.3 | `package.json` |
| DM Sans, `@fontsource-variable/dm-sans` (OFL-1.1) | 5.3.0 | `package.json` |
| jsdom (component tests) | 30.1.3 | `package.json` |
| Testing Library: react, dom, user-event | 16.3.3, 10.4.2, 14.6.8 | `package.json` |
| sharp (measures the backdrop in `test/contrast.test.ts` only) | 0.35.5 | `package.json` |
| tus-js-client (the browser's tus client, Story 1.13) | 4.3.1 | `package.json` |
| hash-wasm (the whole-file SHA-256, Story 1.13) | 4.12.0 | `package.json` |
| react-markdown (an answer's sanitized Markdown, Story 2.4; released 2025-03-07) | 10.1.0 | `package.json` |
| Build and runtime image | `node:26.13.0-alpine3.24`, pinned by digest | `Dockerfile` |

## Structure

| Path | Holds |
|---|---|
| `src/app` | pages and route handlers (App Router); `not-found.tsx` is the single not-found page |
| `src/app/styles/tokens.css` | the design tokens: primitives, and the roles of each theme |
| `src/app/globals.css` | base styles, the focus ring, reduced motion, the illustrated backdrop under its scrim |
| `src/app/assets` | images bundled into `/_next/static`: `backdrop.webp`, the illustrated theme's backdrop |
| `src/app/preferences-action.ts` | the Server Action that sets the theme and language cookies and, signed in, stores them on the account (Story 8.4) |
| `src/app/page.tsx`, `src/app/landing.module.css`, `src/components/landing` | the public landing page at `/` (Story 10.1, refactored 2026-12-10): its navigation and its line drawings |
| `src/app/sign-in` | the start of a sign-in (`google/route.ts`), the clearing of an ended session's cookie (`ended/route.ts`), the Server Actions of the username step and sign-out (`actions.ts`), the sign-in screen (`page.tsx`), the username page, and the allowlist of outcomes `/sign-in` may show (`notice.ts`) |
| `src/app/auth/google/callback/route.ts` | the Route Handler Google redirects to; it relays the redirect to the backend |
| `src/app/session/renew/route.ts` | renews the session token when the backend asks for it (`session.renewal_required`) and goes back to the page |
| `src/app/api/v1/uploads/[[...path]]/route.ts` | the upload relay (Story 1.13): `/api/v1/uploads/**` streamed to the backend (`src/server/backend/upload-relay.ts`) |
| `src/client/upload` | the browser's upload module (Story 1.13): tus-js-client with a checksum per part, the whole-file hash and the completion; `sniff.ts`, the browser's format check (Story 1.14) |
| `src/components/uploads` | the guided upload and the upload tray (Story 1.14): `UploadsProvider`, `UploadDialog`, `UploadTray`, their texts built on the server (`upload-texts.ts`) |
| `src/app/(signed-in)/files/[id]` | a material's page (Story 1.14): its name and state; `pages/[page]`, one page of it under review (Story 1.19) |
| `src/app/api/v1/materials/[id]/pages/[page]/picture/route.ts` | the picture relay (Story 1.19): a page's WebP streamed from the backend (`src/server/backend/picture-relay.ts`) |
| `src/app/(signed-in)/questions`, `src/components/conversation` | the conversation screen (Story 2.4): `Conversation` (composer, turns, live region, empty state) and `AnswerMarkdown` |
| `src/app/api/v1/campaigns/[id]/turns/route.ts`, `src/app/api/v1/turns/[id]/events/route.ts` | the question relay and the turn event stream relay (Story 2.4), over `src/server/conversations.ts`; `src/client/conversation.ts` is the browser's side |
| `src/components/PageView.tsx` | one page of a material (Story 1.19): a picture with its text layer as SVG, or a text page |
| `src/components/QualityReport.tsx`, `MaterialActions.tsx` | a material's quality report and the GM's actions on it (Story 1.20); the Server Action is `src/app/(signed-in)/files/[id]/actions.ts` |
| `src/app/terms`, `src/app/privacy` | the terms of use and the privacy notice (Story 10.2), both drawn by `LegalText` |
| `src/app/accept-terms` | the question to an account on an older version of the terms (Story 10.2) |
| `src/terms.ts` | the version of the texts, a date, and how it is written |
| `src/components/IncidentNotice.tsx`, `src/app/(signed-in)/administration/incident` | the security-incident line on every signed-in screen, and the administration tab that publishes, mails and withdraws it (Story 10.3) |
| `src/components/FirstRunGuide.tsx`, `src/app/(signed-in)/first-run.tsx`, `src/app/(signed-in)/first-run-actions.ts`, `src/app/(signed-in)/first-run-state.ts` | the first-run guidance on the conversation screens while the account's `firstRun` is open, its Server Actions, and the Account page's "Guia de início" card that shows it again (Story 10.5) |
| `src/components` | the base components, each with its CSS Module: `PillButton` (and `SolidPillButton`), `ConfirmationDialog`, `Notice`, `PreferencesForm`, `UsernameForm`; the page parts every page is built from (`PageHeader.tsx`: `PageHeader`, `PageSubtitle`, `Tabs`, `Card`, `EmptyState`, with `Page.module.css`) |
| `src/components/notifications` | the notifications (usability pass): `NotificationsProvider` (toasts, the flash cookie's reader) and `NotificationCenter` (the bell and its list) |
| `src/components/AccountMenu.tsx`, `useDisclosure.ts` | the account menu in the bar above the page (the account, theme, language, "Sair"), and the open, Esc and press-outside behaviour it shares with the bell and "Exibição" |
| `src/components/Spinner.tsx`, `LinkPending.tsx`, `ErrorScreen.tsx` | a busy button's or link's spinner, and what a page shows when it could not be built (`error.tsx`) |
| `src/components/ItemList.tsx`, `ViewMenu.tsx`, `Thumbnail.tsx`, `MaterialPreview.tsx` | a list's rows as a list or a grid, its "Exibição" menu, a material's first-page thumbnail, and the preview panel |
| `src/flash-cookie.ts`, `src/server/flash.ts` | what a Server Action says once it has succeeded, carried to the next render in `__Host-gmshield-flash` |
| `src/view-cookie.ts` | how each list is shown, remembered in `__Host-gmshield-view` |
| `src/paging.ts`, `src/server/list-page.ts`, `src/components/Pager.tsx` | a list a page at a time: the page arithmetic, the one call that asks the backend for a page and its total, and the pager |
| `src/server/every-page.ts` | a whole list read through the backend's cursor, for what needs every campaign or system |
| `src/preferences.ts` | the preference cookies: names, allowlists, reading them for a request |
| `src/server` | server-only code: settings, logs, trace context, the backend client, the contract check. Every module starts with `import 'server-only'`, so `next build` fails when a client component imports one |
| `src/server/backend` | the typed backend client; `generated/` holds the generated types (not committed) |
| `src/messages` | every user-facing string, `pt-BR.json` and `en.json`, keyed by screen |
| `src/proxy.ts` | runs before every request (Next.js Proxy) |
| `src/instrumentation.ts` | the start-up check of the settings |
| `contracts/public.json` | the frontend's copy of the backend's public OpenAPI document |
| `stand-in-backend/` | a tiny Node server that answers the contract with examples, for test mode |
| `test/` | Vitest tests |

Next.js finds `proxy.ts` and `instrumentation.ts` only next to `app/`, so with the `src/` layout
they sit in `src/`.

- **Backend calls.** `src/server/backend/client.ts` builds a new client for every request, never
  caches (`cache: 'no-store'`), gives up after 2 seconds, and sends only `accept`,
  `accept-language`, `content-type`, `traceparent` and `x-session-token`, plus
  `Authorization: Bearer <GMSHIELD_FRONTEND_CREDENTIAL>` (Story 1.10), which comes from the settings
  and never from the incoming request: the backend refuses every `/api/v1` call without it
  (`service.unauthenticated`). It forwards the request's W3C `traceparent`
  with a new span id, or starts a new trace. No browser code calls the backend, and no
  `NEXT_PUBLIC_` variable exists.
- **Proxy.** Every answer except Next.js's static files (`/_next/static`, `/_next/image` and
  `/favicon.ico`) and the upload relay (`/api/v1/uploads`, below), which the proxy's matcher skips, carries `Cache-Control: no-store`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, a `Permissions-Policy` that
  turns off camera, microphone and geolocation, `Cross-Origin-Opener-Policy: same-origin` and
  `Cross-Origin-Resource-Policy: same-origin` (security report F13; Google's sign-in is a full-page redirect, which
  needs no opener), `Strict-Transport-Security: max-age=15552000` (6 months, no `includeSubDomains`, no `preload`)
  only when the first `X-Forwarded-Proto` value is `https`, never over plain HTTP, and a Content-Security-Policy that
  allows the site's own origin only, with a new nonce per request for the inline scripts and
  styles of Next.js and `'wasm-unsafe-eval'` on scripts, which allows compiling WebAssembly (the upload's
  whole-file hash, hash-wasm) and no JavaScript eval (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self' https://accounts.google.com`: the sign-in form's post is answered with a
  redirect to Google). POST, PUT, PATCH and DELETE are refused with the 403 problem detail
  `request.cross_origin` unless `Origin` is the site's own origin, or, without `Origin`,
  `Sec-Fetch-Site` is `same-origin`. Behind a proxy that ends TLS, `X-Forwarded-Proto` gives the
  scheme of the site's origin. Before all of this, when `GMSHIELD_ALLOWED_HOSTS` is set (Settings) and the
  frontend is not in test mode, a request whose `Host` is not in it gets the 421 problem detail
  `request.misdirected`, so the site's origin is never built from a host the site does not serve; the upload relay,
  a turn's event stream and the check relays answer the same 421 themselves, and `isSameOrigin` is false for such a
  host. The proxy also renews the session token (below), and names the
  requested path in the request header `x-gmshield-path` (replacing any value the browser sent),
  which the signed-in layout reads to come back to the same page after a session ends.
- **security.txt.** `GET /.well-known/security.txt` (RFC 9116, F13) answers `text/plain; charset=utf-8`:
  `Contact: mailto:` the `GMSHIELD_CONTACT_EMAIL` address, `Expires` 365 days after `next build` (its time is written
  into the code as `GMSHIELD_BUILT_AT` by `next.config.ts`, never read at the request), `Preferred-Languages: en, pt`,
  and `Canonical: https://<host>/.well-known/security.txt` only when the first entry of `GMSHIELD_ALLOWED_HOSTS` is
  a public host name without a port. An image older than a year serves an expired file: release it again.
- **Health.** `GET /api/health` answers 200 `{"status":"UP"}` only when the backend's
  `/api/v1/version` is at least `MINIMUM_BACKEND_CONTRACT_VERSION` (`src/server/contract.ts`), and
  503 `{"status":"DOWN"}` otherwise or when the backend does not answer within 2 seconds.
- **Logs.** One JSON object per line with `timestamp`, `level`, `traceId`, `unit` and `event`,
  then ids, numbers, versions or error types: never content, never a secret.
- **Preferences.** Theme and language are kept before sign-in in two cookies,
  `__Host-gmshield-theme` (`illustrated`, `dark`, `light`) and `__Host-gmshield-lang` (`pt-BR`,
  `en`), both `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, for one year. The root layout reads
  them on every request and renders `<html lang data-theme>`, so no client script runs and the
  wrong theme never flashes. A value off the allowlist is ignored: the theme falls back to
  `illustrated` and the language to the browser's `Accept-Language` (Portuguese by default).
  `PreferencesForm` (two segmented controls of submit buttons; a press applies that one choice at
  once, since the second usability pass) posts to the Server Action `savePreferences`, which sets the
  cookie of the choice posted. Nothing is stored in the backend yet (Epic 8).
  Browsers keep `__Host-` (`Secure`) cookies only over HTTPS or on localhost: over plain HTTP on
  another host the choice is silently dropped. Production is reached only through the HTTPS tunnel.
- **Sign-in with Google (Story 1.9).** The backend alone talks to Google; the frontend relays.
  - `/sign-in` (`/` until Story 10.1) signed out is the sign-in screen: "Continuar com Google" (the one solid pill), links to the
    two texts, and the preferences form. The pill is a plain form post to `POST /sign-in/google`
    (a Route Handler, so the browser always navigates in full): it asks the backend for an attempt
    (`POST /api/v1/sign-in/google`), keeps the attempt token in `__Host-gmshield-sign-in` (600 s)
    and answers 303 to the authorization URL, only when it is Google's
    (`https://accounts.google.com`) or the frontend's own callback path, `/auth/google/callback?…`.
    That same-origin path is what the backend's test-mode stand-in sends; it is accepted in any mode
    and is harmless, since it only leads back to this site.
  - `GET /auth/google/callback` (a top-level GET, so the `SameSite=Lax` cookie comes along and the
    proxy's same-origin rule, which covers state-changing methods only, lets it through) sends the
    cookie's token with `state`, `code` or `error` to `POST /api/v1/sign-in/google/callback`. A known
    account: the session token goes into `__Host-gmshield-session` and the visitor lands on `/questions`, or
    on the page an ended session left (below). A first sign-in: `/sign-in/username`. Anything else: `/sign-in?signIn=<code>`, the attempt cookie
    cleared. `/sign-in` shows only the codes listed in `src/app/sign-in/notice.ts`.
  - `/sign-in/username`: the username and the acceptance of the terms and the privacy notice
    (`UsernameForm`, `useActionState`, which also works without JavaScript). A taken or invalid
    username, or unticked terms, come back under the field; an attempt that is over goes back to
    the sign-in screen.
  - `/sign-in` signed in: `GET /api/v1/me` with the session token in `X-Session-Token`, then
    `/questions`. "Sair" (in the account menu) calls `DELETE /api/v1/session` and
    clears the cookie. An ended session (`session.required`) goes through `GET /sign-in/ended`,
    which clears the stale session cookie and answers 303 to the sign-in screen with "Sua sessão
    terminou.".
  - Every sign-in cookie is `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, and is cleared
    by setting it again with the same attributes and `Max-Age=0`. Nothing logs a token, a code, an
    email address or a username.
- **Sessions that rotate and end (Story 1.10).**
  - `__Host-gmshield-session` holds `<token>.<renew-after in epoch seconds>`, for `expiresInSeconds`
    of the backend's grant: what is left of the session's absolute lifetime, which only the backend
    sets (`GMSHIELD_SESSION_ABSOLUTE_TIMEOUT`, 7 days by default; the cookie follows it up to the
    browsers' 400-day cap, and falls back to 7 days for a grant without a lifetime). A value without the suffix (Story
    1.9) is due for renewal at once. In the session's last renew-after window the backend grants a
    renew-after equal to what is left, and the cookie never gets one beyond its own life, so the
    last window does not renew on every request.
  - `src/proxy.ts` renews a due token on a document visit (a GET or HEAD with
    `Sec-Fetch-Dest: document`, or with no `Sec-Fetch-Dest` header at all, from an older browser) or
    a Server Action (a POST with `Next-Action`), except on `/sign-in`, `/auth`, `/api/health` and
    `/session/renew`: `POST /api/v1/session/renewal` with the old token. On success the new cookie
    is set on the answer and the request goes on with the new token in its own cookie header, so
    nothing visible changes. `session.already_renewed` (another request renewed first) or a backend
    that does not answer: the request goes on with the token it has. `session.required` on a
    document visit: 303 to `/sign-in/ended?next=<path and query>`.
  - Every other request passes through unchanged: router RSC fetches, prefetches and any other
    `fetch` (`Sec-Fetch-Dest: empty`), and the browser's speculative loads (`Sec-Purpose: prefetch`,
    also `prefetch;prerender`, or `Purpose: prefetch`), which say `document` but may be dropped. The router may drop such an answer, and a renewed cookie with
    it, which would leave a token that turns stale once the overlap ends; its page, route or action
    meets the backend's answer itself. Next.js removes its own router headers (`rsc`,
    `next-router-prefetch`) before the proxy runs, so the proxy goes by `Sec-Fetch-Dest` and
    `Next-Action`, which reach it.
  - Only sign-in and renewal replace a token. When the backend answers `session.renewal_required`
    (the account's seal version rose), a page sends the browser to `GET /session/renew?next=<page>`, which
    renews, sets the cookie and goes back; any failure there ends at `/sign-in/ended`.
  - `/sign-in/ended?next=` keeps a safe `next` for an hour in `__Host-gmshield-return`; the next
    sign-in (Google's callback or the username step) lands there and clears it. A `next` that is not
    a path of this site (`//host`, `\`, a scheme, control characters) or that names `/sign-in`,
    `/auth`, `/api` or `/session/renew` becomes `/`.
- **The signed-in shell (Story 1.11).** `/sign-in` shows the sign-in screen to a signed-out visitor and
  sends a signed-in one to `/questions`. Every signed-in page lives in the route group
  `src/app/(signed-in)`, whose layout loads the account (`GET /api/v1/me`) and its current campaign
  (`src/server/library.ts`, `GET /api/v1/campaigns/current`) and handles `session.required` and
  `session.renewal_required` as `/sign-in` does. The shell (`src/components/Shell.tsx`) is, in page and Tab
  order, the sidebar, the context bar ("system › campaign"; the campaign only under 768px) and the
  main column (centred, at most `--width-reading`), with a slot for one right panel.
  - The sidebar (`Sidebar.tsx`, a client component; its texts come translated from the server): the
    logo and name (a link to `/questions`; until the usability pass of 2026-11-21 it opened a menu with
    the preferences and "Sair", now the account menu in the bar above the page), the current
    campaign, the entries Consultas `/questions`, Criação de Regras `/rules`, Minhas Mesas
    `/campaigns`, Sistemas `/systems`, Personagens `/characters`, Meus Arquivos `/files`, and
    "Adicionar Arquivo" at the bottom, which opens the guided upload (Story 1.14). Each entry's page still to
    be built says what will be there. An entry is marked current (`aria-current="page"`) on its page and on
    every page below it (Story 3.1: Sistemas on `/systems/new` and `/systems/<id>`).
  - From 1280px its collapse control or Ctrl+B / ⌘B closes it to the handle "Abrir menu" and the
    logo mark; the state is kept in `__Host-gmshield-sidebar` (`open` | `closed`, a year, not
    `HttpOnly`: the sidebar writes it, the server reads it so nothing flashes). Under 1280px it always
    starts closed and opens over the main column, as a full-screen sheet under 768px, and closes
    after a choice or on Esc. CSS decides the layout; the component keeps the two states.
  - The sign-in's username step sends the interface's language, which names the new account's first
    system and campaign.
  - **The chat sidebar (2026-12-10).** The sidebar holds the chats only, and replaces what the bullets above say of
    its entries. Public contract 1.93.0 (the creation assistants' areas, `kind: auto`, the recents read).
    - **Sidebar.** The logo, "Nova conversa" (`/{area}/new` of the chosen type), then the six chat types
      (`CHAT_ENTRIES`): Consultas `/questions`, then under the heading "Criação" the creation assistants by their
      short names (`shell.shortEntries`), each spoken by its full name (`aria-label`): Regras `/rules`, Histórias
      `/stories`, Personagens `/character-creation`, Monstros `/monsters`, Encontros `/encounters`. An entry's key is
      its area, its route, its message, its icon and its guide mark; the characters' assistant is
      `character-creation` because `characters` is the library's page. Under the types, "Recentes · {type}": its five
      most recent conversations (`RECENT_CHATS`; six types and five conversations fit a 768px window without
      scrolling) and, when there are more, "Ver todas" (`/{area}/history`). The layout reads every type's list in one
      call (`recentConversations`, `GET /api/v1/campaigns/{id}/conversations/recent?limit=5`), and the campaign
      page's "Conversas" tab counts the areas with the same call (`limit=1`); a conversation started in this tab is
      added on the window event `gmshield:conversation-started` (`CONVERSATION_STARTED`), since a first question
      does not render the layout again. The campaign switcher is in the bar only.
    - **Routes.** `/{area}` and `/{area}/new` are a new conversation with its suggestions (or the first-run
      guidance); `/{area}/history` is the paged list that `/{area}` was; `/{area}/{id}` and `/{area}/{id}/edit` are
      as before. A conversation's back link and a campaign page's "Abrir" lead to the history; a deletion leads to
      `/{area}`. GMshield-pipeline's e2e driver knows both places of "Adicionar Arquivo".
    - **Criação de Histórias.** A conversation of the area `stories`, whose new conversation offers six preparation
      steps as suggestions (the problem, the antagonist, the challenge, the effect on the world, the likely paths,
      the places and events); a step fills the composer and leaves it to the GM to send.
    - **Criação de Personagens, de Monstros, de Encontros.** Conversations of the areas `character-creation`
      (characters, classes, abilities, skills), `monsters` and `encounters`: each with its intro, three suggestions
      (`conversation.examples.<area>`), placeholder (`conversation.composer.placeholders.<area>`) and history; the
      route files are those of `stories` with their area.
    - **No switch between asking and creating.** The composer's "Perguntar / Criar rascunho" control is gone (and
      `conversation.mode.*` with it; `MODE_PREFIX` stays in `browser-drafts.ts` only so that sign-out still clears
      what older pages stored). In every area that takes drafts (all but `rules`) a question is posted with
      `kind: "auto"` (`AskedKind`; `ASKED_KINDS` in the route `api/v1/campaigns/[id]/turns`), and the worker tells
      a question from a request to create. The `done` event's `kind` (`Done.kind`, `parseDone`) says what the turn
      became: a draft gets its "Rascunho" label and its save card then, not while it is written; an event without
      `kind` leaves the turn a question. "Tentar de novo" asks a failed turn as `auto` again, and a turn stored as a
      draft as a draft. In `rules` the question is posted without a kind. The intro of a drafts area says so in one
      sentence (`conversation.intro.auto`).
    - **Profile menu** (`AccountMenu`, the avatar in the bar). Groups with a heading each: Biblioteca (Minhas
      Mesas, Sistemas, Personagens, Meus Arquivos, "Adicionar Arquivo"), Conta ("Minha conta", theme, language),
      Administração (an administrator only), "Guias" (on a phone, where the bar has no room for its button) and "Sair". On the four library lists, `LibraryNav` shows the
      same four as a tab row over the page, so one leads to the other without the menu.
    - **Files in progress** (`ActivityPanel` with `UploadTray`). Out of the sidebar: a panel fixed at the window's
      bottom right (`--layer-activity`, under the right panel, the sidebar sheet and the popovers), present only
      while a file is in motion or needs the GM. It starts folded to a mark with the count when the server is only
      reading files, and opens by itself for an upload of this tab, an interrupted or expired one and a photo set.
      Folded, it tells the page its room (`--activity-room`, set through the CSSOM), which pages without a composer
      dock keep free at their end.
    - **Guides.** Library steps point at the profile menu's row (`LIBRARY(key)`: the row when the menu is open, the
      avatar when it is not); there are twelve guides with "Criar uma história" and "Criar personagens, monstros e
      encontros" (`creation`), and no step points at the removed switch.
    - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.93.0. Deploy order: the worker first (it must know the job kind
      `conversation.turn`), then the backend, then the frontend.
- **Resumable upload (Story 1.13, AD-16).** The browser talks tus 1.0.0 to this site's
  `/api/v1/uploads/**`, never to the backend:
  - The relay (`src/app/api/v1/uploads/[[...path]]/route.ts`, Node runtime, `force-dynamic`) sends the
    request to the same backend path as a stream (`duplex: 'half'`, no timeout on the body; a browser that
    leaves aborts the call) and streams the answer back. Only `Tus-Resumable`, `Upload-Length`,
    `Upload-Metadata`, `Upload-Offset`, `Upload-Checksum`, `Content-Type` and `Content-Length` go out, with
    the service credential, the session cookie's token as `X-Session-Token` and a `traceparent`; only
    `Location`, `Tus-*`, `Upload-*` and `Content-Type` come back, always `no-store`. Only the three upload
    shapes (`/api/v1/uploads`, `/{id}`, `/{id}/completion`) are relayed; anything else is
    `request.not_found`. The proxy's matcher skips these paths, because when the proxy runs Next.js
    holds up to 10 MB of every body in memory; the relay refuses a POST, PUT, PATCH or DELETE from another
    origin itself with the proxy's `isSameOrigin` (403 `request.cross_origin`); a HEAD is not checked, as
    browsers send no `Origin` on a same-origin HEAD and `Sec-Fetch-Site` only to secure origins. Spike (2026-11-16): bodies of 256 MiB, 2 GiB and 6 GiB
    through the relay kept the server's RSS at 180 to 193 MB.
  - The browser module (`src/client/upload`, `startUpload(file, options)`) uses tus-js-client 4.3.1:
    64 MiB parts, `metadata.filename`, the upload URL kept under the file's fingerprint (the hex SHA-256 of
    its name, type, size and date with the endpoint, so the stored key names nothing) for
    `findPreviousUploads` and `resumeFromPreviousUpload`, removed only after the completion answered 201
    (an upload already whole on resume goes straight to its completion), and `retryDelays`
    (a part refused with 409, 423 or 460, or a server failure, is tried again). Its HTTP stack adds
    `Upload-Checksum: sha256 <Base64>` of each part's own bytes (`crypto.subtle.digest`). Meanwhile
    hash-wasm hashes the whole file 16 MiB at a time; once the last part is stored the module posts
    the hash to `<upload>/completion` (tried again after a 5xx or 423) and resolves with `{materialId, versionId, state}`. A failure is
    an `UploadError` with the status and the problem detail, for `errorText`. Story 1.14 adds the
    dialog and the tray.
- **The guided upload and the upload tray (Story 1.14).** Public contract 1.5.0.
  - "Adicionar Arquivo" opens `UploadDialog`: a 560px native `<dialog>` (`--width-upload-dialog`) built like
    `ConfirmationDialog` (`showModal()`, Tab kept inside, Esc closes and is marked handled, focus back to
    "Adicionar Arquivo", or to the handle when the sidebar is closed). Under 1280px it closes the sidebar
    sheet first; it never opens another dialog. "Passo N de 4": the files, what they are (`kind`), where
    they belong (the current campaign, or its system; nothing without a campaign), their language
    (`pt-BR`, `en`, `detect`); then the progress. Each choice is a full-width radio row with its
    explanation. Each file becomes its own material with the same answers, sent one after another as tus
    metadata (`kind`, `language`, `campaign` or `system`).
  - A chosen file is checked in the browser at once (`src/client/upload/sniff.ts`): the backend
    `FormatSniffer`'s rules over the first 4 KiB, and the 2 GiB limit. A refused file is named with its
    reason and the accepted formats, announced at once, and never sent; the server's 415 still counts
    and shows in the progress step.
  - `UploadsProvider` (in the shell, so uploads go on while the GM moves inside the app; a reload loses
    them) runs the uploads and announces through two live regions: each state change and every 10 %
    politely, a refusal at once.
  - `UploadTray`, just above "Adicionar Arquivo": the signed-in layout reads `GET
    /api/v1/materials?state=uploading&state=waiting&state=processing&state=needs_review&state=failed&limit=50`
    (`src/server/materials.ts`) and the tray merges those rows with this tab's live uploads. Each row: the
    name, a link to `/files/{id}` once there is one, a state pill (enviando, aguardando, processando,
    precisa de revisão, pronto, falhou; the colour in a mark beside the word) and a 2px `<progress>` of
    bytes. A row `uploading` with no live upload here reads "Envio interrompido." with its expiry and
    "Retomar", which asks for the same file (another name or size is refused in the row) and resumes
    `/api/v1/uploads/{id}` with `startUpload(file, {resumeUrl})`, which never creates an upload. Past
    `expiresAt`, or for a stored resume entry older than 6 h with no server row, the row says the
    unfinished upload is gone and "Dispensar" clears it.
  - While a row is uploading, waiting or processing and the tab is visible, the tray calls
    `router.refresh()` every 5 s: an RSC fetch, which the proxy never renews a session on, so a forgotten
    tab still reaches the idle end.
  - `/files/[id]`: the material's name and its state pill (`GET /api/v1/materials/{id}`); anything not
    found is the single "Não encontrado." page.
- **Page pictures with a text layer (Story 1.19).** Public contract 1.8.0.
  - The material page links "Ver páginas" to `/files/{id}/pages/1` once the material needs review or is ready.
    `/files/[id]/pages/[page]` reads `GET /api/v1/materials/{id}/pages/{page}?ground=review` (`getPage` in
    `src/server/materials.ts`) and the material's name; it shows the name (back to the material), `PageView` with
    "Página 13 de 364", and "Página anterior" and "Próxima página", hidden at the first and the last page. A page the
    backend does not serve, or a page number that is not one, is the single "Não encontrado." page.
  - `PageView` draws a PDF page as one `<svg viewBox="0 0 width height">` in the picture's pixels: a frame, the
    `<image>`, and one `<text>` per line, placed with SVG attributes only (the Content-Security-Policy allows no style
    attribute): `x` at the box's left, the baseline at 80 % of its height, `font-size` 90 % of it, and `textLength`
    with `lengthAdjust="spacingAndGlyphs"` fitted to its width. The text is transparent by class, so it can be
    selected and copied, a screen reader reads it, and it stays over its words at any zoom. The frame and the page
    number show before the picture arrives. A text page is its text in a `pre-wrap` block. Line and page text are React
    text, never HTML.
  - The picture comes through this site: `GET /api/v1/materials/{id}/pages/{page}/picture?ground=review` is relayed
    by `relayPicture` like the upload relay: the id must be a UUID, the page a number from 1 and the ground a plain
    word, or it answers "not found" without the backend; only the service credential, the session and a
    `traceparent` go to the backend, and the WebP streams back as `image/webp` with `Cache-Control: no-store` and
    `X-Content-Type-Options: nosniff` (`img-src 'self'` allows it). The proxy runs on this GET as on any page.
- **The quality report and the GM's review (Story 1.20).** Public contract 1.9.0.
  - Each material carries `actions`, the subset of `accept`, `reprocess`, `retry` and `discard` the backend allows
    now; the material page shows only those, so the rules stay in the backend.
  - A material that needs review shows its quality report (`GET /api/v1/materials/{id}/report`, `getReport`): three
    large numerals (pages processed = `pages.done`, read by OCR, unreadable) in the title type with their labels in
    the meta type; the warnings written as facts ("3 páginas não puderam ser lidas.", an unknown code left out); the
    unreadable pages as links to their page (a run reads "Páginas 40 a 41" and links to its first page); and the
    outline as a plain list indented by level through classes (`level0` to `level6`, relative to the shallowest),
    never style attributes. A ready material shows the report read-only. The pages read directly, by OCR and still
    waiting are listed while processing only.
  - The actions (`MaterialActions`): "Aceitar" the one solid pill, "Reprocessar páginas com falha" and "Descartar"
    pills; a failed material says why (`failureText`), then "Tentar de novo" (solid) and "Descartar". Each is a native
    button posting to the Server Action `materialAction` (the form's `id` and `action`), which calls
    `POST /api/v1/materials/{id}/{action}` (`actOnMaterial`) and then `refresh()` (`next/cache`), so the page shows the
    state the backend answered and polling resumes while it moves; a refusal comes back through `errorText` as an
    alert under the pills. "Descartar" first opens the 440px `ConfirmationDialog`, which names what goes with its
    count ("Saem as 444 páginas lidas deste arquivo, …"). Every action works from the keyboard.
  - The page route shows a picture page beside a "Texto extraído" column holding its lines' text, or "Nenhum texto
    foi extraído desta página."; an unreadable page whose reading crashed (no picture and no text) says it could not
    be opened, with its number and the page links.
  - The signed-in layout showed a dismissible warning notice "{name} precisa de revisão." linking to the newest
    material that needs review. Since the usability pass of 2026-11-21 that is the bell's: every material that needs
    review or failed is listed under it, and a toast says so when one appears during the visit.
- **Photos as the pages of one material (Story 1.21).** Public contract 1.10.0.
  - The dialog's step count follows its questions. With two or more images chosen (JPG, PNG, WebP, TIFF, BMP or HEIC,
    as the browser's check found them), a step asks "Páginas de um material" (the default) or "Cada imagem é um
    material"; other files in the same pick stay materials of their own. As pages, an order step follows: the
    material's name (a text field, the first page's file name without its extension until the GM edits it; a blank
    name stops the step) and the images as a list, each row with its thumbnail, its page number, its name and
    "Subir"/"Descer". Rows move by native drag events (no library), by those buttons, or by Alt+↑/Alt+↓ on the focused
    row; each move is announced politely ("foto-2.jpg, página 3 de 5") and focus stays on what moved. A thumbnail is
    drawn on a canvas (`createImageBitmap`, upright by EXIF; the policy allows no image source) for JPG, PNG, WebP and
    BMP; HEIC and TIFF show their format's name. Past 500 images or 2 GB in all the step says so with the limit and
    stops there.
  - "Enviar" confirms the order. `UploadsProvider.send({files, sets})` sends the other files as before, then each set:
    the Server Action `createImageSetAction` (`src/app/(signed-in)/image-set-actions.ts`, given to the provider by the
    shell) checks what the browser sent and calls `POST /api/v1/image-sets` (`createImageSet` in
    `src/server/materials.ts`), which answers one upload id per image; each image then goes through the upload relay
    to `/api/v1/uploads/{id}` with `startUpload(file, {resumeUrl})`, one after another, so no other upload is ever
    created. "Cada imagem é um material" and an image chosen alone are each a set of one, named as a file is. The set
    is announced as one (when it starts sending and when its last image is verified); a failed image is said at once.
  - The tray shows a set still uploading as one row (`Material.imageSet` from the server, merged with this tab's
    uploads of its images): the bytes of all its images on one line, then each failed image named with its place and
    reason, with "Substituir" (another image for that place, checked in the browser first; `replaceSetImageAction`,
    `POST /api/v1/image-sets/{id}/images/{position}`, then that file to the new upload) and "Continuar sem ela"
    (`dropSetImageAction`, `DELETE …/images/{position}`, then `refresh()`). Images still missing with no upload in this
    tab read "Envio interrompido: faltam N de M fotos." with "Retomar as fotos", which asks for those files and
    resumes each one matched by its name and size.
- **Ask a question and read the answer as it is written (Story 2.4).** Public contract 1.11.0.
  - `/questions` is the conversation screen. The page (a server component) loads `GET /api/v1/conversations/current`
    (`currentConversation` in `src/server/conversations.ts`: the campaign and `hasSources`) and the newest material
    that needs review, and renders the client `Conversation`. Only the turns asked since the page opened are shown:
    past turns are stored, and listed from Story 3.10.
  - The composer is a 48px pill textarea: Enter sends, Shift+Enter adds a line, and it grows to six lines (its `rows`
    by line count, and `field-sizing: content` where the browser has it; no style attribute). The send button is a
    48px outlined circle with an arrow, spoken "Enviar". The draft is kept per campaign in `localStorage`
    (`gmshield:draft:<campaignId>`, every access in try/catch) and cleared on send. The unsent drafts, composer modes
    and unsaved save cards (`gmshield:draft:*`, `gmshield:mode:*`, `gmshield:save:*`, `src/client/browser-drafts.ts`)
    leave the browser when "Sair" is pressed (`SignOutForm`, before the Server Action) and when the sign-in screen or the
    landing page shows without a session cookie (`ClearBrowserDrafts`, F19); the pending rolls (`gmshield:rolls:*`) stay. Under 768px the composer stays pinned at the bottom
    (sticky) and answers use the body size.
  - On send the question shows at once in `--color-text-muted` with "Procurando nas fontes…" (no spinner). The browser
    posts it to `POST /api/v1/campaigns/{id}/turns` of this site (`postQuestion`, `src/client/conversation.ts`; the
    only `fetch` outside `src/server`, to a relative `/api/v1/` path, which `test/boundaries.test.ts` allows), whose
    route checks the origin, reads the session cookie and calls the backend through the typed client. Then it opens
    `EventSource` on `/api/v1/turns/{turnId}/events` and closes it on `done` or `error`.
  - The stream relay (`relayTurnEvents`) checks the origin, sends the service credential, the session as
    `X-Session-Token` and a numeric `Last-Event-ID`, uses a raw `fetch` with no time limit, streams the body back
    unbuffered (`no-store`, `nosniff`, `X-Accel-Buffering: no`) and aborts the backend request when the browser leaves.
    `src/proxy.ts`'s matcher skips `/api/v1/turns/{id}/events`.
  - The answer streams in as Markdown (`react-markdown` with `skipHtml`; images dropped; a link shown as "{text}
    ({address})", never an anchor; nothing set as HTML) in `--font-answer-size`, with no bubble, card or avatar, and a
    full-width rule once it ends. An answer whose `language` differs from the interface's gets `lang` and a visible
    "Resposta em inglês" / "Answer in Portuguese". A polite live region says "Respondendo…" at the start and the whole
    answer once at `done`; an `error` event shows its own failure text (Story 2.6, below).
  - With `hasSources` false, a line above the composer says "Esta campanha ainda não tem fontes aceitas." with
    "Enviar um arquivo", which opens the guided upload (`openUpload` of the uploads context, which now holds the
    dialog's open state), and "Revisar {name}" when a material needs review. The composer stays enabled.
- **Sources under every answer (Story 2.5).** Public contract 1.12.0.
  - The `done` event's data is `{silent, references: [{number, materialName, sectionPath: […], page, passageIds: […],
    removed}]}` (`TurnDoneEvent`, `TurnSourceReference`): the backend expands the cited passage ids into numbered
    references when the answer completes, stores them with the turn, and builds the data when it streams `done`, so a
    replay shows `removed` as of then. `parseDone` (`src/client/conversation.ts`) keeps only well-formed references,
    and an answer with none left is silent whatever the event said.
  - The screen keeps each turn's `citation` events (`parseCitation`: a passage id and a code-point offset) and shows
    nothing of them while the answer streams. At `done`, when not silent, each citation whose passage id is in a
    reference becomes a superscript with that reference's number in `--color-accent`, at its code-point offset in the
    Markdown text (`AnswerMarkdown`: each mark travels through the parser as one private-use code point, U+F0000 plus
    the number, which the model's own text never keeps, and a small rehype step turns it into `<sup>`). A citation
    with no matching reference shows nothing. Under the answer and above the closing rule, `References` lists the
    references in label type, one line each: the material's name, the section path joined with " › ", and "p. N"; a
    removed one is struck through, followed by "fonte removida" / "source removed". Story 2.7 opens the others.
  - A silent answer (`silent: true`) replaces whatever streamed with "As fontes não dizem nada sobre isso." / "The
    sources say nothing about this.", in the turn's language (the interface's when it is null): no list, no
    superscript and no language label.
  - The polite region says the finished answer, then the references as a list (or the silent sentence alone).
  - The frontend renders only what it receives: it never builds a reference from a passage id.
- **Stop an answer, and answers that fail clearly (Story 2.6).** Public contract 1.13.0.
  - Stop: while a turn is `sending`, `searching` or `answering`, the send button is Stop (a filled square, labelled
    "Parar" / "Stop"), and Esc anywhere on the conversation screen does the same. Enter sends nothing then, and the
    draft stays. The browser posts `POST /api/v1/turns/{id}/stop` (`stopTurn` in `src/client/conversation.ts`) to the
    relay `src/app/api/v1/turns/[id]/stop/route.ts` (same-origin check, `isId`, session; `stopTurn` in
    `src/server/conversations.ts` through the typed client; 204 or the backend's problem). A stop pressed before the
    turn's id is known is sent as soon as the id arrives.
  - The `done` event carries `stopped` (always present); `silent` is true exactly when the answer was not stopped and
    has no reference. `parseDone` never makes a stopped answer silent. A stopped answer keeps the text received so far,
    its superscripts and references (when it has any), and is marked "Interrompida" / "Stopped" under the text; it is
    never replaced by the silent sentence. The polite region says the answer, then "Interrompida".
  - Lost connection: an `error` with no data while the stream reconnects shows "Conexão perdida. Tentando de novo…" /
    "Connection lost. Trying again…" under the text (also said politely); the next `open` removes it. When the browser
    gives up (`CLOSED`), the page reopens the stream itself from the last event id, waiting 1 s, 2 s, 4 s… up to 15 s.
    The id goes as `?lastEventId=` (`turnEventsUrl(turnId, lastEventId)`), which the events relay forwards as
    `Last-Event-ID` when the header is absent, with the same sequence check. An event whose id is not after the last
    one is ignored, so no text repeats. After 2 minutes without an `open`, the line becomes "Não foi possível
    reconectar." / "Could not reconnect." with "Tentar de novo", which reopens the stream.
  - Failures: an `error` event's code has its own text, said at once by an assertive region (`role="alert"`).
    `model.refused`: "O modelo recusou este pedido. Reformule a pergunta e envie de novo.", the question back in the
    composer when it is empty, no retry. `model.truncated`: the partial text stays, followed by "A resposta foi cortada
    antes do fim." and "Tentar de novo". `model.question_flagged` and `model.source_flagged` act like
    `model.refused`, each with its own text (Story 2.8, below). Any other code (`model.unavailable`,
    `job.provider_unavailable`, `job.attempts_exhausted`, `job.claim_lapsed`, …): "O serviço de IA está indisponível
    agora." with "Tentar de novo". A refusal and an outage hide any partial text. "Tentar de novo" asks the same question again as a new turn,
    in place of the failed one.
- **Open the cited page in the source view (Story 2.7).** Public contract 1.14.0.
  - The line of a reference that is not removed is a button named by its line; a removed one stays struck through and
    opens nothing, and the superscripts stay plain text. Selecting it opens `SourceView`
    (`src/components/SourceView.tsx`) at once with the empty frame and "p. N"; selecting another reference replaces its
    page and its focus target.
  - The page comes from `GET /api/v1/turns/{id}/references/{number}/pages/{page}` (`fetchReferencePage` in
    `src/client/conversation.ts`) through the relay
    `src/app/api/v1/turns/[id]/references/[number]/pages/[page]/route.ts` (same-origin check, `isId` and `isNumber`,
    session; `referencePage` in `src/server/conversations.ts` through the typed client; no-store). Its picture comes
    from `.../picture` through the picture relay (`relayReferencePicture` in `src/server/backend/picture-relay.ts`,
    whose path is its ground). A malformed id or number answers "not found" without reaching the backend. The backend
    checks the turn, its campaign and the reference, and serves the version the reference names.
  - `PageView` takes the picture's address (`pictureSrc`) and `cited`, the reference's passage ids. On a picture page
    each box of a cited passage is an SVG `<rect>` filled with `--color-passage-mark` (a translucent accent in every
    theme), and the lines within a cited box sit in a group named "trecho citado" / "cited passage"; on a text page each
    cited code-point `range` is a `<mark>` in such a group. A page without a cited passage marks nothing.
  - A page that fails to load (404, 401, 5xx, no network: `fetchReferencePage` answers null) shows "Não foi possível
    carregar esta página." / "This page could not be loaded." with "Tentar de novo" / "Try again", which loads the same
    page again. An unreadable page with nothing on it (`picture` and `text` both null) shows `pageView.unopened`.
  - The panel is a non-modal `<dialog>` named by its source line. On open focus goes to its close control; with focus in
    it ← and → move one page, as the footer's controls do (disabled at the first and last page; a control that becomes
    disabled hands focus to the other); with Alt, Ctrl, Meta or Shift the arrows are left to the browser. Esc or the
    close control closes it and focus goes back to the reference; selecting the open reference again reopens it at its
    cited page. The conversation's Esc listener skips a dialog, so that Esc never stops a running answer.
  - The shell's panel slot is `ShellFrame` (`src/components/ShellPanel.tsx`), which the conversation fills from the
    browser with `ShellPanel` (a portal; in place outside a shell). At 1280px and more it is a 560px column and the main
    column narrows, with nothing inert; under 1280px it opens over the main column, which is inert while it is open
    (`data-behind-panel`; `setInertBy` keeps the sidebar's and the panel's inert apart); under 768px it is a full-screen
    sheet.
  - The stand-in backend answers reference 1 with the picture page of Story 1.19 and reference 2, added to its `done`,
    with a text page whose cited range is marked.
- **Text in a material is never an instruction (Story 2.8).** No contract change. `AnswerMarkdown` keeps every link's
  address as written (`urlTransform`, `addressAsText`), so a `javascript:` link shows as "{text} (javascript:…)" like
  any other instead of losing its address; links are still spans, never anchors, and image URLs are dropped. Guards:
  `react/no-danger` is an error in `eslint.config.mjs` for every `js, jsx, mjs, cjs, ts, tsx, mts, cts` file, and
  `test/boundaries.test.ts` fails on `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`,
  `document.write`, `srcdoc`/`srcDoc`, `parseFromString`, `createContextualFragment` or `setHTMLUnsafe` in any such
  file under `src/`, except the generated backend types (`src/server/backend/generated/`, also outside the lint).
  Tests: a hostile answer (an autolink, a `javascript:` link, an `<iframe>`, a reference-style image, a link) renders
  no `a`, `img`, `iframe` or `script` and nothing with `src` or `href` (`test/conversation.test.tsx`); HTML in a
  material name or section path is text in `References` and the `SourceView` heading (`test/components.test.tsx`).
  A provider's prompt filter has its own `error` codes (codes are opaque to the backend, so no contract change), each
  shown like `model.refused` (the partial text hidden, no "Tentar de novo", the question back in the composer when it
  is empty, said at once): `model.question_flagged` (Azure's jailbreak check flagged the question): "O filtro de
  segurança do provedor de IA bloqueou esta pergunta porque ela parece tentar mudar as instruções do assistente.
  Reformule a pergunta e envie de novo."; `model.source_flagged` (its indirect-attack check flagged a passage): "O
  filtro de segurança do provedor de IA bloqueou esta pergunta porque um trecho das fontes consultadas parece uma
  instrução ao assistente. Revise os arquivos usados como fonte ou reformule a pergunta." English in
  `src/messages/en.json`. Deploy order: this frontend before or with the worker that sends these codes (the change is
  backward compatible; an older frontend shows them as an outage with "Tentar de novo").
- **The indexing notice.** Public contract 1.15.0; the failure line from 1.16.0.
  - The signed-in layout (`src/app/(signed-in)/layout.tsx`) reads `GET /api/v1/conversations/current`
    (`currentConversation`) beside the account, the campaign and the tray. While its `indexing` is `{remaining}`, a
    warning at the top of the main column says "Preparando as fontes para busca: faltam {remaining} trechos" /
    "Preparing your sources for search: {remaining} passages left" (`notice.indexing`), on every signed-in page. The
    backend counts; the frontend only shows the number. A conversation that cannot be loaded (no campaign: 404) shows
    no notice.
  - The notice is the client component `IndexingNotice` (`src/components/IndexingNotice.tsx`), given that first count.
    It has no dismiss control (`Notice`'s `dismissible={false}`) and is not a live region (`live={false}` drops
    `role="status"`), so its changing number is never announced again.
  - It keeps its own count. Polling: while the tab is visible, every 5 s, it reads `indexing` through the same-site
    relay `GET /api/v1/conversations/current` (`src/app/api/v1/conversations/current/route.ts`: same-origin check, the
    session, `no-store`, `nosniff`) with `fetchIndexing` (`src/client/conversation.ts`), each read bounded to 4 s. A new
    number replaces the shown one; null hides the notice and stops polling; a failed (or hung) read keeps the number and
    changes nothing else; after 10 minutes of successful reads without a change polling stops and the line stays; a new
    count from the page (the layout rendered again by another refresh) shows at once and starts polling again. It never
    calls `router.refresh()`, so a page (the questions page's turns) is never re-rendered for it.
  - The number is formatted for the language ("2.000" / "2,000"), and one passage left has its own sentence
    (`notice.indexingOne`: "falta 1 trecho" / "1 passage left").
  - The Shell's notice slot is a list (`notices`), one line each, in this order: a campaign that cannot be loaded
    (danger), then the indexing notice. (A material that needs review was a line here until the usability pass of
    2026-11-21; it is now under the bell.)
  - **Passages that could not be prepared (public contract 1.16.0).** The current conversation also carries
    `indexingFailed`, `{passages, retrying}` or null: the in-scope passages whose index change failed, and whether the
    backend will try one of them again (every 10 minutes, at most 3 times). The layout renders `IndexingNotice` when
    either value is set, and it shows up to two stacked lines, the failure line second, neither dismissible nor live:
    - while a retry remains, a warning: "Não foi possível preparar {count} trechos para busca; nova tentativa em alguns
      minutos." / "Could not prepare {count} passages for search; trying again in a few minutes."
      (`notice.indexingRetrying`, `notice.indexingRetryingOne` for one);
    - after the last retry, an error (`Notice`'s `danger`, the word "Erro" / "Error"): "Não foi possível preparar
      {count} trechos para busca." / "Could not prepare {count} passages for search." (`notice.indexingFailed`,
      `notice.indexingFailedOne`).
    `fetchIndexing` returns both values (`{kind: 'read', remaining, failed}`, each null when there is none, or
    `{kind: 'failed'}`). The notice keeps polling, with the same 5 s and 4 s rules, while anything is pending or a retry
    remains, and stops when only a final failure is left (that line stays) or nothing is (the notice goes). The
    10-minute stall applies only while no failure is retrying; while one is, the notice polls until the state changes
    (at most about 40 minutes over 3 retries).
  - The stand-in backend answers `indexing: null` and `indexingFailed: null` (its sources are indexed), so a test-mode
    shell shows no indexing notice and reads no count.
- **Systems (Story 3.1, part A).** Public contract 1.17.0. "Sistemas" lists, creates and edits the GM's systems;
  deleting one is part B (below).
  - `src/server/library.ts` gains `listSystems`, `getSystem`, `createSystem`, `changeSystem` (`PATCH` with the version
    the form was read at) and `listCampaigns` (a system's campaigns); `listMaterials` takes `system` to list a system's
    materials (attached to it or to one of its campaigns).
  - `/systems`: the title "Sistemas", one solid pill "Novo sistema", and the systems newest first, each row its name
    and edition, opening `/systems/<id>`. Empty, one sentence says what a system holds ("Um sistema reúne as campanhas e
    os materiais de um jogo.") and "Novo sistema" is the only action.
  - Lists (`src/components/ItemList.tsx`, a client component): the server gives the rows of one page, and `Pager`
    under them (and a small one in the toolbar) links to the others (`?page=`). Until the third round of the usability
    pass (2026-11-21) a "Carregar mais" pill added the backend's next page under the rows; see "Third pass" below.
  - `/systems/new` and `/systems/<id>/edit` are pages of the main column with `SystemForm`: Nome (`aria-required`),
    Edição (opcional) and Descrição (opcional), with no `maxLength` (the backend counts code points after trimming:
    120, 60 and 2000; CRLF line breaks are sent as LF), "Criar sistema" or "Salvar" (the screen's one
    solid pill) and "Cancelar". The backend checks every field; each of its field codes (`request.system_name_invalid`,
    `request.system_edition_invalid`, `request.system_description_invalid`, `request.system_name_taken`) comes back as
    text under that field (`role="alert"`, `aria-describedby`), with what was typed kept; any other problem under the
    form. A saved system opens its page. The edit sends every field with the version, so a cleared edition or
    description is removed. A stale version (`request.stale_version`) brings the system's current values and version
    into the form, which says above its fields that the system was changed elsewhere.
  - `/systems/<id>`: the name, the edition ("Edição 5.2.1"), the description with its line breaks, "Editar" (the one
    solid pill) and two tabs as links, campaigns (the default) and materials, chosen by `?tab=` and marked with
    `aria-current="page"`. The campaigns tab lists the system's campaigns in use, each opening its page (Story 3.2); the
    materials tab lists its materials in every state but `superseded` and `discarded`, each with its state pill and
    opening `/files/<id>`. An empty tab says so in one sentence. Another owner's id, an unknown one or a malformed one
    is the single "Não encontrado." page. A new name shows in the list and in the context bar on their next load.
  - The stand-in backend lists the starter system (no edition, no description, version 0) with its one campaign,
    creates "D&D" 5.2.1, and answers an edit with the starter system at version 1.
- **Delete a system (Story 3.1, part B).** Public contract 1.18.0. `src/server/library.ts` gains `systemDeletion`
  (`GET /api/v1/systems/{id}/deletion`: `{campaigns, conversations, materials}`) and `deleteSystem` (`DELETE`, 202 with
  no body, which `call` reads as ok).
  - `/systems/<id>` reads the counts with the tab's list and shows "Excluir", a danger pill next to "Editar"
    (`src/components/SystemActions.tsx`, a client component). It opens the `ConfirmationDialog`: "Excluir este
    sistema?", "Vão junto: 2 campanhas, 3 conversas e 1 material ligado só a ele. Isso não pode ser desfeito." (each
    count with its singular for one and its plural otherwise, zero included; `systems.delete.*` in both catalogues;
    without the counts, it names what goes in words), "Cancelar" and the danger pill "Excluir sistema". Cancelar or Esc
    closes it and focus goes back to "Excluir".
  - "Excluir sistema" posts the id to the Server Action `deleteSystemAction` (`src/app/(signed-in)/systems/actions.ts`),
    which deletes the system and opens `/systems` without it; the backend removes its campaigns, their conversations and
    the materials attached only to it in the background (they leave every list at once, Meus Arquivos included). A
    refusal (`request.not_found` for a system already deleted or another owner's) shows its `errorText` as an alert
    under the pill; a malformed id never reaches the backend. Deleting the system of the only campaign leaves the shell
    with no campaign: the conversation pages show their "no campaign" state, the composer disabled.
  - The stand-in backend counts one campaign, one conversation and no material for the starter system, and answers a
    delete with 202.
- **Campaigns and the campaign switcher (Story 3.2, part A).** Public contract 1.19.0. "Minhas Mesas" lists, creates,
  renames, archives and restores the GM's campaigns, and the switcher makes one current; deleting a campaign is part B
  (below).
  - `src/server/library.ts`: `listCampaigns(token, {system?, archived?, cursor?, limit?})` (every campaign of the
    account, or a system's; the archived ones with `archived: true`), `getCampaign`, `createCampaign` (it becomes the
    current campaign), `changeCampaign` (`{version, name?, archived?}`) and `chooseCampaign` (`PUT
    /api/v1/campaigns/current`). `src/server/conversations.ts`: `campaignConversation` (`{id, questions}`). The current
    campaign is the backend's: nothing about it is kept in the browser.
  - `/campaigns`: the title "Minhas Mesas", one solid pill "Nova campanha", a filter of two links ("Em uso", the default,
    and "Arquivadas", `?archived=true`, marked with `aria-current="page"`), and the campaigns newest first, each row its
    name and its system ("D&D 5.2.1"), opening `/campaigns/<id>`. Empty, one sentence ("Uma campanha reúne as conversas
    e os materiais de uma mesa de jogo." or "Nenhuma campanha arquivada."). The list is paged within its filter
    (`?archived=true&page=2`).
  - `/campaigns/new` (`?system=` chooses the system, as a system's page can link it; otherwise the newest): `CampaignForm`
    with Nome and a `<select>` of the account's systems (the first 50). Saved, the campaign is current and its page
    opens. `request.campaign_name_invalid` and `request.campaign_name_taken` come back under the name, a system gone
    meanwhile (`request.not_found`) under the system. With no system, one sentence ("Uma campanha pertence a um
    sistema, e você ainda não tem nenhum.") and a link to `/systems/new`.
  - `/campaigns/<id>`: the name; "Usar esta campanha" (the one solid pill, only when the campaign is in use and not the
    current one; the current one says "Esta é a campanha atual."), "Renomear" (`/campaigns/<id>/edit`), and "Arquivar"
    or "Restaurar" (reversible, so no confirmation; each posts the version the page was read at, and the page is
    refreshed; a stale version says it changed elsewhere and the refresh shows the current values). Three tabs by
    `?tab=`: overview (the default: name, the system linking to its page, "Arquivada" when archived), scope (the four
    settings in words, read-only until Story 3.6), conversations (the campaign's conversation with its question count
    and "Abrir", which makes the campaign current and opens Consultas; none for an archived campaign, which cannot be
    current; one sentence when there is no conversation). An archived campaign still opens. Another owner's id is the
    single "Não encontrado." page. `/campaigns/<id>/edit` renames on the version; a stale one brings the current name.
  - The switcher (`src/components/CampaignSwitcher.tsx`, a client component, the disclosure pattern `useDisclosure` now shares)
    replaces the static name under the logo and the context bar's campaign link (under 768px the bar still shows the
    campaign name only). Its button is the current campaign's name ("Nenhuma campanha" with none); open, it lists the
    campaigns in use (the first 50, read by the signed-in layout) with their system, the current one marked "atual"
    in words (`aria-current`), then "Ver todas as mesas" and "Nova campanha". Picking one posts it to
    `chooseCampaignAction`, which makes it current and refreshes the page (the conversation, the context bar and the
    switcher act on it); the list closes on success and shows a refusal as an alert otherwise. Esc closes it, gives
    focus back to the button and is marked handled, so the sidebar sheet stays open.
  - Consultas with no campaign (every one archived or gone: `GET /api/v1/conversations/current` is 404) shows the
    composer disabled (`NoCampaignConversation`), the reason above it ("Não há campanha em uso: crie uma para fazer
    perguntas.", which the field names with `aria-describedby`) and a link "Nova campanha" to `/campaigns/new`.
  - "Minhas Mesas" is marked current on `/campaigns` and every page below it. New codes: `request.campaign_name_invalid`
    (`{min}`, `{max}`) and `request.campaign_name_taken`, in both catalogues.
  - The stand-in backend lists the starter campaign with its system, creates "Mesa de quinta", answers a change with the
    starter campaign at version 1 and a choice with the starter campaign, and its conversation holds one question.
- **Delete a campaign (Story 3.2, part B).** Public contract 1.20.0. `src/server/library.ts` gains `campaignDeletion`
  (`GET /api/v1/campaigns/{id}/deletion`: `{conversations, materials}`) and `deleteCampaign` (`DELETE`, 202 with no
  body).
  - `/campaigns/<id>` reads the counts with the campaign and shows "Excluir", a danger pill last in the header, for any
    campaign (in use, current, archived or the last one) (`src/components/CampaignDeleteAction.tsx`, a client
    component). It opens the `ConfirmationDialog`: "Excluir esta campanha?", "Vão junto: 1 conversa e 2 materiais desta
    campanha. Isso não pode ser desfeito." (each count with its singular for one and its plural otherwise, zero
    included; `campaigns.delete.*` in both catalogues; without the counts, it names what goes in words), "Cancelar" and
    the danger pill "Excluir campanha". Cancelar or Esc closes it and focus goes back to "Excluir".
  - "Excluir campanha" posts the id to the Server Action `deleteCampaignAction`
    (`src/app/(signed-in)/campaigns/actions.ts`), which deletes the campaign, revalidates the shared layout (the switcher
    and the context bar no longer show it; the current campaign has fallen back, or there is none and Consultas shows the
    composer disabled) and opens `/campaigns` without it; the backend removes its conversation and its materials in the
    background. A refusal (`request.not_found` for a campaign already deleted or another owner's) shows its `errorText`
    as an alert under the pill; a malformed id never reaches the backend.
  - The stand-in backend counts one conversation and no material for the starter campaign, and answers a delete with
    202.
- **Where a material belongs (Story 3.3).** Public contract 1.21.0. A material belongs to one campaign or to one or
  more systems; the GM can change it, and it applies from the next question. `src/server/materials.ts` gains
  `changeMaterial` (`PATCH /api/v1/materials/{id}` `{version, belonging: {campaign} | {systems}}`) and `FILE_STATES`
  (every state but `discarded`); a material now carries `version`, `size` (absent until known) and `belonging`
  (`{campaign: {id, name, system} | null, systems: [{id, name}]}`). `src/server/library.ts` gains `listAllSystems` and
  `listAllCampaigns` (50 a page, every page, at most 20).
  - The pickers (`src/components/PlacePicker.tsx`, a client component) are three full-width choice rows, each with its
    explanation and its picker: "Uma campanha" (a select of the campaigns in use, in `optgroup`s by system), "Um
    sistema" (a select) and "Vários sistemas" (checkboxes, posted in the systems' order). A row shows only when it has
    something to pick; with no campaign and no system, the one row is "Em nenhum lugar por enquanto". Picking in a row's
    picker chooses that row, and each row keeps its value while another is chosen. An archived campaign is never
    offered (the API still takes one). Texts: `upload.dialog.belonging.*`.
  - The guided upload's "where it belongs" step uses them, fed by the signed-in layout with every campaign in use and
    every system (`Belonging = {campaigns, systems, current}`), the current campaign chosen first. Several systems with
    none ticked cannot go on ("Marque pelo menos um sistema."). A file sends `campaign` or `systems` (comma-separated
    ids) as tus metadata; an image set sends `campaign` or `systems` (an array), which `createImageSetAction` checks (1
    to 100 ids, never with a campaign).
  - `/files` ("Meus Arquivos") is a list page in the shared shape: "Adicionar Arquivo" (`AddFileButton`, the one solid
    pill) opens the guided upload; each row has the material's name, its state pill, then its size, pages and place
    ("1,2 MB · 320 páginas · Campanha X", `files/rows.ts`), and opens `/files/{id}`; the list is paged (`?page=`); an
    empty list says so in one sentence.
  - A material's page shows "Onde pertence" (`src/components/MaterialPlace.tsx`): the place in a sentence and
    "Alterar", which opens the pickers on the current place; a place they cannot show (an archived campaign, a system
    not offered) or no place opens with nothing picked, "Em nenhum lugar" is never offered, and "Salvar" waits for a
    pick. When the campaigns and systems could not be loaded, the reason shows instead of "Alterar". "Salvar" posts to `changePlaceAction`
    (`files/[id]/actions.ts`) on the version the page read, which refreshes the page; the form closes, focus goes back to
    "Alterar" and a polite status says "Vale a partir da próxima pergunta.". A stale save (`request.stale_version`)
    brings the current place and version with the stale line, the form open; any other refusal shows its text with the
    choice kept. The form is posted from `onSubmit` in a transition, not through `action`, so React's reset after an
    action never puts the selects back to their first option while the form stays open.
  - The system page's materials tab names each row's place: "Sistema" (this system alone), "Campanha X", or the names
    of its systems.
  - New code `material.belonging_invalid`, in both catalogues. The stand-in backend's material belongs to the starter
    campaign at version 0, and a change answers it in the starter system at version 1.
- **The usability pass (2026-11-21).** No contract change. Dalton asked for a review of every screen against UI and UX
  practice (hierarchy and contrast, spacing, feedback after actions, one notification system, file previews, view
  options), with the prototype as a starting point and not a limit. DESIGN.md and EXPERIENCE.md were revised with it.
  - **Page structure.** Every signed-in page starts with `PageHeader`: the way back to the list or the item it belongs
    to (a link above the title), the title (the page's one `<h1>`, in the page-title size), muted lines under it, and
    its actions on the right. Under it come `Tabs` (a page's sections on a rule, or a list's filters as chips), cards
    (`Card`, and the cards of the material page) and `EmptyState` (an icon, one sentence, at most one action). The main
    column sets one gutter (32px, 16px on a phone) and one gap between a page's blocks (24px), so no page part carries a
    margin of its own. A bar of a fixed height above the page holds the context bar on the left and the bell on the
    right.
  - **The sidebar.** 296px wide. Entries read from the left, each with an icon; the current one has the active
    background, a heavier weight and a bar on its left edge. The campaign switcher is a bordered box with a chevron
    under its label. Under 768px the handle is a round menu button at the top left, in the bar, and the page keeps its
    whole width; from 768px to 1279px it was still a tab at mid-height on the left edge until the fourth pass (below).
  - **Buttons and fields.** A pill is outlined (`default`), filled with the text colour (`solid`, the one main action),
    outlined in the danger colour (`danger`, a destructive action; the confirmation dialog fills its own) or without an
    outline (`quiet`). Every one has hover, pressed and disabled states. A field is a bordered box in the field colour
    with a 12px radius, never the control colour of a button; an invalid one has a 2px danger edge and its text under it.
  - **Feedback after actions.** A Server Action that succeeds calls `flash(status, text)` (`src/server/flash.ts`) before
    its `redirect` or `refresh`: creating, changing and deleting a system; creating, renaming, archiving, restoring,
    choosing and deleting a campaign; accepting, reprocessing, retrying and discarding a material. The text, already
    translated, goes in `__Host-gmshield-flash` (`Secure`, `SameSite=Lax`, `Path=/`, 30 seconds, not `HttpOnly`: the
    page reads it). It holds a status and at most 300 characters, never an identifier or a secret. A refusal sets
    nothing: the form or the control says it, as before.
  - **Notifications.** `NotificationsProvider` wraps the shell. `useNotifications().notify({ status, message, link })`
    shows a toast at the top of the window, in the middle, and keeps a line in the bell's list for the visit (in
    memory only, 30 at most). A toast goes after 6 seconds (10 for a warning), waits while the pointer or the focus is
    on it, and an error stays until dismissed; three show at most. Each is a live region (`status`, or `alert` for an
    error) with its status as a word beside its icon. After every render and on every change of page the provider reads
    the flash cookie once, tells it and clears it. The uploads tell the end and the failure of an upload the same way
    (`quiet`: their own live region already announces it). The bell (`NotificationCenter`) counts what waits and what is
    new, and its list shows first what waits for the GM (every material that needs review or failed, from the layout),
    then the visit's notifications with their time; opening it marks them seen and takes the toasts away, "Limpar"
    empties the visit's list.
  - **View options.** A list's toolbar holds its filters on the left and "Exibição" (`ViewMenu`) on the right: list or
    grid, comfortable or compact, and for lists with thumbnails, whether they show. A choice applies at once and is
    written to `__Host-gmshield-view` (`files:grid:compact:1|campaigns:…|systems:…`, a year, not `HttpOnly`), which the
    server reads (`currentViews`), so the next render already has it. "Meus Arquivos" filters by state through
    `?state=` (`all`, `ready`, `review`, `progress`, `failed`; `files/filters.ts`): the backend filters, and the page
    links keep the filter. There is no sorting: the backend lists newest first only.
  - **File previews.** A material that needs review or is ready and has pages carries its first page's picture address
    in its row (`previewOf`, `files/rows.ts`): `Thumbnail` shows it (a plain lazy `<img>` from the picture relay, which
    needs the session cookie; the list's icon when there is no picture). "Pré-visualizar" beside the row opens
    `MaterialPreview` in the shell's right panel slot: the material's pages from the first, read one at a time through
    the Server Action `previewPageAction` and shown with `PageView`, with previous and next (← and →), "Abrir arquivo"
    and Esc to close; focus goes back to the control that opened it. The material's own page shows its first page beside
    its facts, with "Ver páginas" under it.
  - **The conversation.** The column is 800px wide at most. With nothing asked yet, the middle of the screen says what
    it is for; the composer stays at the bottom of the window. A question heads its turn in a heavier weight behind a
    bar, and Send is the solid main action.
  - **Second pass, same day**, after Dalton's review of the first: the sidebar did not reach the bottom of a long
    page, the theme and language controls were badly placed, and the upload still had problems.
    - **Sidebar and panel height.** Both were `position: sticky` inside the shell's grid, so they stopped short of the
      window's bottom whenever the document was taller than the grid (in development, Next.js's own indicator adds
      46px under it). They are now `position: fixed`, top to bottom, and the grid keeps their room through two custom
      properties (`--sidebar-track`, set by `.shell:has(> [data-wide='open'])` from 1280px; `--panel-track`, set by
      `data-panel`). The page itself still scrolls.
    - **Account menu.** `AccountMenu` (a round button with the username's initial, at the right end of the bar) holds
      who is signed in, `PreferencesForm` and "Sair". The logo in the sidebar is a link to `/questions`; `LogoMenu` is
      gone. `PreferencesForm` is two segmented controls of submit buttons (`name="theme"` or `name="language"`,
      `aria-pressed` on the current one): a press posts that one choice, which applies at once and leaves the menu
      open; it still works without JavaScript, and there is no "Aplicar". The sign-in screen shows it at its top right
      (`layout="inline"`), outside the card. `useDisclosure` (`src/components/useDisclosure.ts`) is the shared
      open, Esc and press-outside behaviour of the account menu, the bell and "Exibição".
    - **Guided upload.** The files step has a drop area (`data-testid="upload-drop"`: files dragged from the computer
      are added as the button adds them, it lights up while files are over it, and anything else dragged is ignored);
      the chosen files are rows with an icon, what the check said and an icon button "Remover {name}"; the step count
      is also drawn as marks; the actions sit at the dialog's bottom with "Voltar" on the left; a file being sent shows
      its percentage, never under 0 or over 100.
    - **Upload tray.** The layout gives it only the materials in motion (uploading, waiting, processing). One that
      needs review or failed is listed under the bell, not also as "in progress".
    - **Busy states.** `PillButton` takes `pending` (a `Spinner` before its text and `aria-busy`); forms and actions
      pass it while their Server Action runs. `LinkPending` (Next.js's `useLinkStatus`) shows a spinner at the end of
      a sidebar entry and in place of a list row's arrow while the page it leads to is on its way.
    - **Titles, skip link, errors.** The root metadata has a title template ("%s · GMshield"); each section's pages
      are titled after its sidebar entry (`(signed-in)/section-metadata.ts`, a `layout.tsx` in `files`, `systems` and
      `campaigns`, and `generateMetadata` in the single pages). "Pular para o conteúdo" is the shell's first Tab stop
      and leads to `#content`, the main column. `error.tsx` at the root and inside `(signed-in)` renders `ErrorScreen`:
      the page could not be shown, in the interface's language, with "Tentar de novo" (`retry`) and the way home; the
      not-found page is a card with its title and the way home, and still says nothing more.
    - **Material pages.** A page of a material has "Página anterior" and "Próxima página" in its header as well as
      under the page; a material being read shows a progress bar over its page counts.
  - **Third pass, same day**, after Dalton asked to remove unnecessary scrolling and to page what needs it.
    - **The scroll that was not the app's.** In `next dev` every signed-in screen scrolled by 46px: Next.js puts its
      development indicator under the page. `next.config.ts` sets `devIndicators: false` (compile and runtime errors
      still show), so what scrolls in development is what scrolls in production.
    - **Paged lists.** "Meus Arquivos", "Sistemas", "Minhas Mesas" and the two tabs of a system's page show one page
      of rows, 10 unless "Exibição" says 20 or 50 ("Por página"; the size is the fifth field of the view cookie:
      `files:list:comfortable:1:20`). The page is in the address (`?page=3`, with the filter or the tab kept), so it
      can be linked and reloaded, and the pager is links: it works without JavaScript. `Pager`
      (`src/components/Pager.tsx`) under the rows says which rows show ("21–30 de 61"), then "Anterior", the page
      numbers (the first, the last, the current one and its neighbours; `aria-current` on the current one) and
      "Próxima"; at an end the arrow that leads nowhere stays in place, dimmed and not a link. On a phone the numbers
      give way to "Página 3 de 7". A compact pager in the toolbar (the range and the two arrows) turns the page
      without scrolling to the end of the rows. A list of one page shows only its count ("7 itens"). A page past the
      end is the last one; anything that is not a page number is the first (`src/paging.ts`: `pageParam`, `pageOf`,
      `pageWindow`, `pageHref`). "Carregar mais" and its Server Actions (`moreFiles`, `moreSystems`, `moreCampaigns`,
      `moreMaterials`, `moreCampaignsAction`) are gone.
    - **Where the pages come from.** One call a page since public contract 1.22.0: `listPage`
      (`src/server/list-page.ts`) asks the list for `limit` (the page's size) and `offset` (its start; none on the
      first page) and takes the list's `total` from the answer, so the pager numbers the pages without reading the
      list. A page past the end is asked again as the last page; the furthest start is 100,000, the backend's limit.
      Until that contract the screens read a whole list through its cursor to cut a page out of it; `everyPage`
      (`src/server/every-page.ts`) remains for what needs a whole list: the campaigns and systems a material can be
      given, and the campaign switcher.
    - **The quality report.** A book's outline has hundreds of sections and a poor scan dozens of unreadable runs, and
      the material's page listed them all. The outline shows 10 at a time and the unreadable pages 12 runs, each with a
      compact pager beside its heading (`?outline=`, `?unreadable=`; each keeps the other, and turning one does not
      move the page: `scroll={false}`). Indents come from the whole outline. "Onde pertence" is one row while its form
      is closed.
    - **The page view.** The header has "Ir para a página": a number field and "Ir" between the two page links, a
      plain GET form to `/files/{id}/pages?page=N`, which answers with the page's own address (past the last page: the
      last page), so it works without JavaScript. From 901px the picture is as tall as the window leaves and the
      extracted text scrolls within the same height, so the page is seen whole and nothing is turned by scrolling; the
      links under the page remain for one column.
    - **Pages that fit their room.** `PageView` takes `fit`: the SVG then carries a size of its own in the picture's
      shape (attributes, larger than any screen), and two CSS limits (the column's width, `--page-height` set by the
      screen that holds it) bring it down, as for a picture. The page view, the source view and the preview panel use
      it, so a cited passage is in view when the source view opens, with no scroll inside the panel.
    - **The conversation.** A question just asked comes to the top of the window (`scrollIntoView`, without gliding
      under reduced motion), and the newest turn is as tall as the window above the composer, so its answer is written
      in view; only a new turn moves the page, never a piece of the answer. Before, a new question landed under the
      docked composer once the conversation was longer than the window.
    - **One thing scrolls at a time.** The guided upload scrolls its step, not the whole dialog: the title, the step
      count and the actions stay in view with twenty files chosen, and the drop area becomes one row once files are
      chosen. "Vários sistemas" lays its checkboxes in columns (a library of 23 systems made the place form 2,700px
      tall). The bell shows the first five things that wait and one link to the rest ("Mais 7 em Meus Arquivos",
      to the list filtered by state), and still counts them all.
  - **Fourth pass, same day**: a walk through every completed story's screens and states (with the demo backend's
    conversation states, an empty first-day account and long lists), which found two more menus in the wrong place.
    - **The closed sidebar's handle.** From 768px it was a tab at mid-height on the left edge, far from the control
      that closes the sidebar, with the logo mark alone at the top left and a 76px gutter kept for both. At every width
      it is now the round menu button at the top left, in the bar, where the phone already had it; the bar keeps its
      room under 1280px, the page keeps the ordinary gutter, and the mark is not shown while the sidebar is closed.
    - **The campaign switcher in the sidebar.** Its list opened in place and pushed the navigation down, with a
      scroll area inside the sidebar's own. It floats under its button now, as the one in the bar does.
- **Numbered pages from the backend.** Public contract 1.22.0 (the minimum this frontend worked with until 1.23.0): the three
  lists answer `total` and take `offset`. "Meus Arquivos", "Sistemas", "Minhas Mesas" and a system's two tabs ask for
  one page each (`listPage`); nothing a user sees changes, except that a library of any size costs one call a page.
  The stand-in backend's lists carry a `total`. Deploy order: the backend first (its health check fails this frontend
  against a 1.21.0 backend).
- **Replace a material (Story 3.4, part A).** Public contract 1.23.0. A material shows its current version (the newest
  one not discarded); `Material.serving` (`{pages, size}`) is its ready version while a new one is on its way, else
  null. Read a missing `serving` (a backend before 1.23.0) as null.
  - A ready material's page offers two plain pills in `MaterialActions` (`ready`): "Substituir" opens the guided upload
    in replace mode (`openUpload({replace: {materialId, name}})`, through `useOptionalUploads`) and "Reprocessar" posts
    `reprocess` at once, with no confirmation (nothing is removed: the backend reads a new version from the stored
    original while the accepted one keeps serving). "Reprocessar páginas com falha" stays the label while it needs
    review. While `serving` is set, a line under the state says "A versão anterior (N páginas) continua em uso enquanto a
    nova não for aceita." (`material.serving.*`).
  - Replace mode (`UploadsProvider.replace`, `replaceMaterial`): the dialog's title is "Substituir {name}"; it asks for
    one file or one photo set ("Escolha um só arquivo, ou só fotos." otherwise, and "Enviar" waits), several photos go
    through the order step with no name to give, then it sends: a file through tus with the metadata `material` alone,
    a photo set through `createImageSetAction` with `{name, material, images}` (which refuses a kind, language or place
    beside it). There is no kind, place or language step; the material keeps its own. The tray pairs the new version's
    row with the material as for any upload. Closing it gives focus back to "Substituir".
  - New codes `material.version_in_progress` and `material.not_ready`, in both catalogues. The stand-in backend's
    materials carry `serving: null`; an accepted (or moved) one is ready with `actions: ['reprocess']`, and a reprocess
    answers a new version `waiting` with the 444 pages of the accepted one serving.
- **Delete a material, remove a previous version (Story 3.4, part B).** Public contract 1.24.0. `Material.superseded`
  (`[{id, createdAt, pages, size}]`, newest first) names the material's superseded versions; read a missing one (a
  backend before 1.24.0) as none. `src/server/materials.ts` adds `materialDeletion` (`{versions, pages}`),
  `deleteMaterial` and `removeVersion` (both 202, no body).
  - "Excluir" is a danger pill in the material page's `PageHeader` (`MaterialDeleteAction`, after `CampaignDeleteAction`):
    its `ConfirmationDialog` is titled "Excluir «{name}»?", says "Vão junto: {versions} e {pages}, com as imagens e o
    texto extraído. As respostas que citaram este arquivo mostram «fonte removida». Isso não pode ser desfeito." (one and
    other forms, "1 página lida" / "{count} páginas lidas"; the versions alone, with the uploaded file, when no page was
    read; in words when the count cannot be read) and confirms with "Excluir arquivo". `deleteMaterialAction`
    reads the material for its name, deletes it, flashes "Arquivo «{name}» excluído.", revalidates the layout and
    redirects to `/files`.
  - "Versões anteriores" (`SupersededVersions`) is a card in the facts column, after "Onde pertence", shown only when
    `superseded` is not empty: one row per version ("Enviada em {date} · {pages} páginas · {size}", the day in UTC so
    the server and the browser agree), each with a danger pill "Remover" (its spoken name adds the day). One
    `ConfirmationDialog` for every row ("Remover esta versão?", the pages that go, "Remover versão").
    `removeVersionAction` removes it, flashes "Versão anterior removida." and refreshes the page;
    `material.version_not_removable` comes back in words.
  - The stand-in backend answers `superseded: []`, the material's deletion count (`{versions: 1, pages: 444}`) and both
    deletes (202).
- **The campaign's version leads (Story 3.7).** Public contract 1.26.0 (the minimum backend contract too).
  - When the sources disagree, the backend relays a `tier` event (`TurnTierEvent` `{tier, offset}`, tier `campaign`,
    `system` or `other`) where each tier's version of the answer starts: the campaign's first, then each other tier's as
    an alternative. `parseTier` (`src/client/conversation.ts`) keeps only a tier the backend writes at an offset from 0;
    the screen keeps the events like citations (a replayed one is ignored by its sequence) and shows nothing of them
    while the answer streams.
  - At `done`, by the same rule as the superscripts, each one becomes a `TierLabel` pill ("Campanha" / "Sistema" /
    "Outros", "Campaign" / "System" / "Other": the `shell.scope.*` words, in the interface's language) at its offset in
    the Markdown text (`AnswerMarkdown`'s tier marks): moved forward over whitespace so it opens the version's first
    paragraph, before an emphasis or link that starts it, before a code block it opens, after the superscripts of the
    version before it. A pill at or past the end of the text is left out. Since a pill says the sources disagree, a
    marker repeating the tier before it is dropped, and no inline pill is drawn unless two tiers are left. The polite
    region says the same pills, and each reference line after its tier's word.
  - `TurnSourceReference.tier` is optional (none on a reference stored before 1.26.0): `References` draws the pill
    before the line, and none without a tier; `isReference` leaves out a reference with any other tier. A removed source
    keeps its tier.
  - `TierLabel` (`src/components/TierLabel.tsx`): an outlined span, no fill, the meta type, edge and word in
    `--color-text-muted`, `--radius-full`, followed by a visually hidden ": " so a reader never runs the word into the
    text. It is not focusable and has no role of its own, so it is read as its word.
  - The stand-in backend's answer is the campaign's house rule ("Notas da campanha.md", reference 1, the text page)
    under a campaign `tier` event, then the book's rule ("Livro do Jogador.pdf", reference 2, the picture page) under a
    system one; each reference carries its tier.
- **Model knowledge only when I turn it on (Story 3.8).** Public contract 1.27.0 (the minimum backend contract too).
  - The scope controls' model-knowledge switch is enabled (the "Chega em breve" note is gone): a press saves the whole
    settings with it turned, like any switch, and "Vale a partir da próxima pergunta." confirms it.
  - `TurnTierEvent.tier` may be `model` (`TurnTier`, `MODEL_TIER`, `TURN_TIERS` in `src/client/conversation.ts`):
    the model's own knowledge starts there. A reference never carries it (`TIERS` keeps three words).
    `TurnDoneEvent.modelKnowledge` is the turn's frozen switch; `parseDone(data, modelPart)` reads it (true only when
    it is `true`) and does not force a silent answer when the turn had a `model` tier event.
  - The `model` pill reads "Conhecimento do modelo" / "Model knowledge" (`campaigns.scope.modelKnowledge`) and is drawn
    even when it is the only marker (the rule of two tiers is for campaign, system and other only). A reader hears
    "Do conhecimento do modelo, sem fonte." / "From model knowledge, no source." (`conversation.modelSource`, the pill
    itself `aria-hidden`), and the same sentence closes that part as a muted `p` (`AnswerMarkdown`'s `modelEnd`) after
    the top-level block holding its end: before the next tier's pill, or at the answer's end. Neither takes focus.
  - Under a silent answer whose `done.modelKnowledge` is false, a muted line "Ampliar as fontes ou ligar o conhecimento
    do modelo" with a link-style button "Abrir o escopo" ("Widen the sources or turn on model knowledge" / "Open the
    scope"); the polite region says the line after the silent sentence, both in the turn's language. The button opens the context bar's scope
    popover with focus on its first switch through `ScopePopoverProvider` (`src/components/ScopePopoverContext.tsx`,
    provided by `Shell`; `ScopePopover` registers its opener). Without a popover to open, the line shows without the
    button. Under 768px the summary's button is hidden but the popover stays, so it still opens under the bar.
  - The stand-in backend's `done` carries `modelKnowledge: false`.
  - Deploy order: backend → worker → frontend. The worker before this frontend (the old frontend cannot turn the
    switch on, so nothing it can set is ignored), and this frontend last so the switch only turns on once the worker
    honours it.
- **Search the library (Story 3.9).** Public contract 1.28.0 (the minimum backend contract too).
  - **The field.** The context bar holds a search field (`src/components/search/SearchField.tsx`), after where the GM
    is and before the bell. A search runs on Enter only, never while typing: it opens `/search?q=…` (a plain form to
    `/search` without JavaScript). Esc in the field clears it. `/` focuses it when no field, editable text or dialog has
    focus (`focusSearchField` in `search-address.ts`: the first search field that can be seen, so on a phone the
    search page's own). Under 768px the field gives way to a search button that opens `/search`.
  - **The page.** `/search` (`src/app/(signed-in)/search/page.tsx`, `src/components/search/SearchPage.tsx`) has its own
    field at its top at every width, prefilled with the query. With a query and no stored search, it starts one through
    `POST /api/v1/campaigns/{id}/searches` (the relay, `createSearch` in `src/server/conversations.ts`) and replaces the
    address with `&s=<id>`, so a reload and a page turned read the stored search; it then reads
    `GET /api/v1/searches/{id}` (`getSearch`) every 500 ms for up to 30 s, a muted "Procurando nas fontes…" meanwhile.
    A failed search, or one not done in time, says so with "Tentar de novo"; a query the backend refuses is said beside
    the field; another account's search is "Não encontrado.". A stored search of another campaign (the GM switched
    since) is started again for the current one.
  - **The results.** Up to 20, ten a page (`?page=`, the shared `Pager`): the passage's first words, its tier
    (`TierLabel`) and its place as a reference line ("Material, Seção › Sub, p. N"). Selecting one opens `SourceView` in
    the right panel at that page, its passage marked, on the ground of the current scope: `SourceView` takes
    `ground={{kind: 'scope', campaignId, versionId}}` beside its turn ground (`turnId`, unchanged), and reads the page
    from `GET /api/v1/campaigns/{id}/sources/{versionId}/pages/{page}` and its picture from `.../picture` (the relays,
    `scopeSourcePage` and `relayScopePicture`). Closing it (Esc too) gives focus back to the result.
  - **The filters.** Chips for the tiers switched on only (and "Todas"), and a select of the materials switched on in
    them; a change starts a new, narrowed search from page 1 (the backend narrows the scope; the page never hides
    rows). A search that found nothing says so in one sentence naming the scope searched (`scopeTiers`, the tiers part
    of `scopeSummary`, and the filters).
  - Every string is in `search.*` and `shell.search.*`, in pt-BR and en. The stand-in backend records a search (202) and
    reads it done with two results, the campaign's notes (a text page) and the book (a picture page), each page
    answering on the current-scope path.
  - Deploy order: backend → worker → frontend.
- **Delete a conversation (Story 3.10 part B).** Public contract 1.30.0 (the minimum backend contract too).
  - **Where.** An opened conversation's slim top line holds "Excluir" after "Renomear", a danger pill
    (`src/components/conversation/ConversationDeleteAction.tsx`) that opens the shared `ConfirmationDialog`: "Excluir
    esta conversa?", "Vão junto: {n} perguntas e suas respostas. Isso não pode ser desfeito." (one question: "Vai
    junto: 1 pergunta e sua resposta."), and the confirm pill "Excluir conversa"; focus starts on "Cancelar".
  - **The count.** `openedConversationPage` reads `GET /api/v1/conversations/{id}/deletion` (`conversationDeletion` in
    `src/server/conversations.ts`) with the conversation; the dialog adds the questions the backend recorded on the
    page since. A conversation made on the page (its id from its first question), or one whose count could not be read,
    gets the words-only consequence ("Vão junto: as perguntas desta conversa e suas respostas.").
  - **The action.** `deleteConversationAction` (`conversation-actions.ts`) reads the conversation for its name and
    area, calls `DELETE /api/v1/conversations/{id}` (`deleteConversation`, 202), flashes "Conversa «{name}» excluída.",
    revalidates the layout and opens `/{area}`; a refusal is its text under the pill. A malformed id never reaches the
    backend. A deleted conversation's address then shows "Não encontrado.".
  - Every string is in `conversations.delete.*` and `feedback.conversationDeleted`, in pt-BR and en. The stand-in
    backend answers the preview (`{questions: 1}`) and the delete (202, no body).
  - Deploy order: backend → frontend.
- **Dismiss an answer (Story 3.11).** Public contract 1.31.0 (the minimum backend contract too).
  - **Where.** Under the rule of each finished (`done`) or stopped answer, right-aligned, a 28px circle filled with the
    text colour, with an X (`dismiss` in `Icons.tsx`) and a 44px hit area, spoken "Dispensar resposta". None while an
    answer is written, nor on a failed turn; the row leaves room before it for 3.12's bookmark.
  - **The relay.** `src/app/api/v1/turns/[id]/dismissal/route.ts`: `PUT` dismisses, `DELETE` undoes (`dismissTurn` and
    `restoreTurn` in `src/server/conversations.ts`), same-origin only, a malformed id "not found" without reaching the
    backend, no session `session.required`; the backend's 204 or problem goes back as it is. The browser calls it with
    `setDismissal(turnId, 'dismiss' | 'restore')` (`src/client/conversation.ts`).
  - **Dismiss.** The question and answer are replaced at once by "Resposta dispensada." and a "Desfazer" pill, which
    takes focus while the polite region says the line; the PUT is sent. A refused PUT brings the answer back with the
    refusal under its actions (focus on its dismiss button when it was on the pill).
  - **Undo.** "Desfazer" within `UNDO_MS` (10 s) sends the DELETE once the PUT has answered (it never overtakes it), its
    pill pending meanwhile; on 204 the turn shows again where it was, with focus on its dismiss button. A refused DELETE
    keeps the line with the refusal in it until the time ends. The time does not end a line whose undo is under way:
    that undo's answer does (refused after the time, the line goes then).
  - **After `UNDO_MS`** the line goes; focus on its pill moves to the composer. Dismissed turns stay in the component's
    state behind a flag, so the count of questions asked here still works; the delete dialog's count leaves them out,
    and a conversation whose every turn is gone shows its intro again, as a reload would.
  - Strings `conversation.dismiss`, `conversation.dismissed` and `conversation.undo`, and the errors category
    `conversation` with `conversation.turn_running` ("Esta resposta ainda está sendo escrita. Espere ela terminar para
    dispensá-la."), in pt-BR and en.
  - Deploy order: backend → frontend.
- **Bookmark answers and find them again (Story 3.12).** Public contract 1.32.0 (the minimum backend contract too).
  - **The bookmark.** Before dismiss, under each `done` answer that is not silent (none on a silent, stopped, failed or
    running one; a silent answer cannot be saved, and the backend refuses it too): unset, a
    filled 28px circle with an outlined bookmark (`bookmark` in `Icons.tsx`), spoken "Salvar resposta"; set, an
    outlined circle with a filled bookmark (`bookmarkFilled`, drawn filled), spoken "Remover dos itens salvos", with
    `aria-pressed`. A press changes it at once, then sends `setBookmark(turnId, 'save' | 'remove')`
    (`src/client/conversation.ts`) after any change still under way for that turn; a refusal of the latest press puts
    it back and shows its text under the actions (`conversation.turn_not_done`: "Só uma resposta concluída pode ser
    salva."). Each stored turn's `bookmarked` sets it when the conversation opens.
  - **The relays.** `src/app/api/v1/turns/[id]/bookmark/route.ts` (`PUT` saves, `DELETE` removes: `bookmarkTurn`,
    `unbookmarkTurn`) and `src/app/api/v1/saved-answers/route.ts` (`GET`, `savedAnswers` calling the backend's `listSavedAnswers`; `limit` 1–50 and `offset`
    0–100000 checked before the backend, else `request.invalid`), same-origin only, no session `session.required`.
    The browser reads a page with `loadSavedAnswers(offset, limit)`.
  - **The panel.** `src/components/saved/`: `SavedItemsProvider` (beside `ShellFrame`) holds whether it is open, the
    current campaign and a count `savedChanged()` raises after each bookmark change, so the open panel reads its list
    again. `SavedItemsButton` sits in the bar before the bell ("Itens salvos"); Ctrl+Shift+S or ⌘⇧S opens or closes it
    from any signed-in screen, even while a field has focus. `SavedItemsPanel` fills the right slot (`ShellPanel
    kind="saved"`, `data-panel="saved"`): 340px beside the page at 1280px and more, over it (inert behind) under
    1280px, a full-screen sheet under 768px. Focus starts on its close control; Esc or the close control closes it and
    gives focus back to what opened it. Entries newest first, ten a page with a `<Pager compact>` at its foot (the page
    is the panel's own state, not the address): a meta-line (`area › conversation`, led by the campaign when it is not
    the current one), the excerpt clamped to three lines, and "Ir". With none saved, one sentence.
  - **One right panel at a time.** `ShellFrame`'s claim takes the panel's kind and an `onReplaced`: a new claim calls
    the previous holder's, which closes it without giving focus back (the source view, the search page's source view,
    a material preview, or the saved items).
  - **"Ir".** In the current campaign, a link to `/questions/{id}?turn={turnId}` or `/rules/{id}?turn={turnId}`; in
    another, a form whose Server Action `openSavedAnswerAction` (`campaigns/actions.ts`) chooses that campaign, flashes
    "Campanha trocada para «…».", revalidates the layout and redirects there (a refusal shows under the pill). Under
    1280px the panel closes: at once for a link, when the new page arrives for the form. The conversation page passes
    `?turn=` as `focusTurn`: each turn's `<li>` is `turn-<id>`, and that one is scrolled into view instead of the last
    and takes focus (`tabIndex={-1}`, never a keyboard stop); a turn not among those loaded leaves it at the last turn.
  - Strings `conversation.bookmark`, `conversation.unbookmark`, `saved.*` and `errors.codes.conversation.turn_not_done`,
    in pt-BR and en; the new colour pairs (the set bookmark's outline and icon, the meta-line) are in
    `test/contrast.test.ts`. The stand-in backend answers `bookmarked: false` on its stored turn, 204 for a bookmark,
    and two saved answers (one of another campaign).
  - Deploy order: backend → frontend.
- **The core vocabulary in every system (Story 4.1).** Public contract 1.33.0 (the minimum backend contract too).
  - **Two more tabs** on a system's page, after "Materiais": "Registros" and "Propostas de ontologia" (`?tab=records`,
    `?tab=proposals`; any other value is the campaigns tab). Each tab is a link, so each is reached and opened from the
    keyboard.
  - **"Registros"** lists the system's record types through `listRecordTypes` (`src/server/library.ts`, the backend's
    `GET /api/v1/systems/{id}/record-types` with `limit` and `offset`): the eight core types first, in their fixed order.
    A row (`recordTypeRow`, `systems/rows.ts`) is a core type's name in the interface's language
    (`systems.recordTypes.<core>`: Regra, Magia, Item, Criatura, Ficha de personagem, Encontro, Masmorra, Nota; Rule,
    Spell, Item, Creature, Character sheet, Encounter, Dungeon, Note), never its stored name, and its record count
    ("1 registro", "N registros"). A row opens nothing until the records list exists (Story 4.3) and offers no action: a
    core type can be neither renamed nor removed. The list is paged and has its own "Exibição" view (`recordTypes` in
    the view cookie).
  - **"Propostas de ontologia"** reads nothing and says in one sentence that there is nothing to review yet (Story 4.4
    fills it).
  - Strings `systems.page.records`, `.proposals`, `.recordTypeList`, `.noRecordTypes`, `.noProposals`,
    `.recordsOne`, `.recordsOther`, `systems.recordTypes.*`, and the category `errors.categories.ontology` with
    `errors.codes.ontology.core_record_type`, `.record_type_name_invalid` and `.record_type_name_taken`, in pt-BR and
    en. The stand-in backend answers the eight core types, none with records.
  - Deploy order: backend → frontend.
- **Records found by type (Story 4.2 part A).** Public contract 1.34.0 (the minimum backend contract too).
  - The quality report (`QualityReport`) gains, after its warnings, "Registros encontrados": a plain list of each
    record type's name in the interface's language (`CORE_NAMES`, `src/record-types.ts`, shared with the records tab)
    and its count, in the backend's order, or "Nenhum registro." when the version has none. A type this release does not know is left
    out, never shown as its key. The warning `report.records_unread` says how many pages' records could not be read
    (their passages were kept).
  - The records tab's counts come from the backend unchanged: from contract 1.34.0 they are the records of the
    system's accepted versions.
  - Strings `material.report.records`, `.recordsNone`, `material.report.warning.records_unread.{one,other}` and
    `errors.codes.ontology.record_type_in_use`, in pt-BR and en. The stand-in backend's report carries records of three
    types and the unread warning.
  - Deploy order: backend → worker → frontend.
- **Browse records (Story 4.3 part A).** Public contract 1.35.0 (the minimum backend contract too).
  - A row of the system's records tab opens `/systems/{id}/record-types/{typeId}`: the type's name as the title, the
    system's name as the way back to its records tab, and the type's records (`listRecords`) in an `ItemList` with the
    "Exibição" menu (view key `records`) and the pager; each row shows the record's name, with "material, p. N" as the
    detail. An empty type says in one sentence that records come from accepted materials, with no action.
  - A record row opens `/systems/{id}/records/{recordId}` (`getRecord`): the name under its record type (the way back
    to the type's list), its fields as a two-column `<dl>` closed by a rule (none drawn when it has no field), then its
    source references (`RecordReferences`), each a button that opens the source view (`SourceView`, ground
    `{kind: 'record', systemId, recordId}`) at that page in the right panel, the reference's `passageIds` (the record's
    passages on that page) marked as an answer's cited passages are; Esc gives focus back to the reference.
  - Relays: `GET /api/v1/systems/{id}/records/{recordId}/pages/{page}` and `.../picture` (`relayRecordPicture`).
  - Strings `systems.records.*` in pt-BR and en. The stand-in backend answers three records of a type, a record with
    four fields and two references (the first names the passage of its version's text page), and that text page.
  - Deploy order: backend → frontend.
- **Records in library search (Story 4.3 part B).** Public contract 1.36.0 (the minimum backend contract too).
  - A search result has a `kind`. A passage's row is as before; a record's row (`SearchPage`) shows the record's name
    (label weight), its record type as a filled pill (`recordTypeName`, moved from `systems/rows.ts` to
    `src/record-types.ts` with `CORE_KEYS` and `isCoreKey`), its tier and its place line (its first page), and is a link
    to `/search/records/{recordId}` with the search's address (`searchRecordHref`), so its way back is the same search.
    `isResult` (`src/client/search.ts`) checks both kinds; anything else makes the answer none.
  - A type `<select>` sits beside the material select, listing "Todos os tipos" and the eight core types; a choice
    starts a new search from page 1 with `type=<core key>` in the address (`search-address.ts`), sent as `recordType`
    (`startSearch`, the relay `campaigns/[id]/searches`); it combines with the tier chips and the material, and the
    sentence of an empty search names it. The page parses its address with `search-params.ts` (`searchAddressOf`), shared
    with the record page.
  - `/search/records/[recordId]` reads the record from the current campaign (`getCampaignRecord`,
    `GET /api/v1/campaigns/{id}/records/{recordId}`): its name as the title, its record type as the subtitle, its fields
    (`RecordFields`, shared with part A's page) and its references (`RecordReferences`, whose `ground` is now
    `{kind: 'record', systemId, recordId}` or `{kind: 'scope', campaignId}`), each opening the source view on the scope's
    ground with the record's passages marked. The way back is the search's address, labelled "Busca". A record outside
    the scope, or no current campaign, is "Não encontrado."; another failure is a notice under the header.
  - Strings `search.type` and `search.allTypes` in pt-BR and en. The stand-in backend's search leads with the record
    "Fire Bolt" and answers it from the campaign as well.
  - Deploy order: backend → worker → frontend.
- **Records in answers (Story 4.3 part C).** Public contract 1.37.0 (the minimum backend contract too).
  - A reference of the `done` event has a `kind` (`passage` or `record`; one without a kind reads as a place's). A
    record's reference also has `recordId`, `recordType` (a core key), `name` and `fields`, as they were when the answer
    was written (`isReference` checks both kinds, `isRecordReference` tells them apart). A `recordType` this
    interface does not know is kept and shown as its key (`referenceTypeName`), so no reference or number is lost. A `citation` event names a
    `passageId` or a `recordId`, exactly one (`parseCitation`).
  - `marksOf`: a record's citation takes its record entry's number; a passage's citation only a place's reference
    (a record's reference lists its passages too, for the source view).
  - `References`: a record is its own numbered entry: its tier's pill, its name and its type's chip (`coreTypeName`),
    its fields as `RecordFields` without the closing rule (`rule={false}`; names in label type, values in body type),
    then its source line, which alone is a button and opens the source view at the record's first page on the turn's
    ground, its passages marked; the name opens nothing. A removed source's line is struck through and opens nothing,
    and its fields stay. The polite region says "name, type." before the source line. A passage's reference is one line
    as before. No new string.
  - The stand-in backend's answer also cites the Fire Bolt record (reference 3). The demo backend's "magia" question
    answers with a passage and a record.
  - Deploy order: backend → worker → frontend.
- **Ontology proposals and terms (Story 4.4 part A).** Public contract 1.38.0 (the minimum backend contract too).
  - The system page's last tab is "Ontologia" (`?tab=proposals`): "Propostas pendentes", the system's pending proposals
    (`listSystemProposals`, paged on `?page=`), then "Termos aprovados" (`listTerms`, an `ItemList` with its own
    "Exibição" key `terms`, paged on `?terms=`: `ListPaging.field`). Each says in one sentence when it is empty.
  - `ProposalList` (`src/components/ProposalList.tsx`): a row shows the name, its kind, where it comes from ("De
    {material}", "material removido", and the system on a material in several), a term's definition and the examples
    with their pages, then "Aprovar", "Renomear" (an inline bordered field, then "Aprovar como"), "Mesclar" (a select of
    the system's record types or terms of the same kind, `mergeTargets`, then "Mesclar") and "Rejeitar". Every control
    is a button, a field or a select, so the row works from the keyboard; a decided row that held the focus hands it to
    the next row's first pill.
  - `decideProposalAction` (`src/app/(signed-in)/proposal-actions.ts`) posts the decision on the version read
    (`decideProposal`), then `flash()`, `revalidatePath` of the system's and the material's pages and `refresh()`. A
    stale answer shows "Este item mudou em outra aba." with "Ver a versão atual" (a refresh); any other refusal its
    text (`ontology.name_taken`, `ontology.name_invalid`, `ontology.merge_target_invalid` are new texts).
  - A material's page lists its pending proposals after the quality report (`listMaterialProposals`, paged on
    `?proposals=`), with the same decisions; nothing shows while none is pending.
  - The stand-in and the demo backend (`docs/tools/frontend-demo-backend.mjs`) answer proposals and terms.
- **Records of approved types (Story 4.4 part B).** Public contract 1.39.0; the minimum backend contract stays 1.38.0,
  since this release names any key and a backend of 1.38.0 sends core keys only (deploy the frontend before the
  backend).
  - A record type key is any `^[a-z][a-z0-9_]{0,31}$` (`isRecordTypeKey`). No contract field carries a type's name:
    `typeLabel(key, types, t)` (`src/record-types.ts`) names a key by its core translation, else by the name of the
    record type with that key in the list the screen read, else by the key itself.
  - Search: `search/page.tsx` reads the campaign's system's record types (`systemRecordTypes`, every page); the type
    select offers them (the core ones translated, then the approved ones by name; the core keys when unread, and the
    address's own key when it is none of them), and a record result names its key from them. `?type=` takes any key.
  - Answers: the conversation pages read the campaign's system's approved types (`getCampaign`, then
    `systemRecordTypes`) and `References` names a cited record's key from them, for the eye and the screen reader.
  - Quality report: a key that is not core follows the core types under its type's name ("Talento: 3"), read from the
    record types of the material's systems only when the report has such a key; an unknown key shows as itself, never
    left out. `RecordTypeOfRecord.core` may be null (an approved type), and the record page shows its stored name.
  - The stand-in answers the approved type "Talento" in the system's record types, a `talento` search result and a
    report count; the demo backend has it approved with three records (search "ataque", ask about a "talento").
- **Correct a record (Story 4.5 part A).** Public contract 1.40.0 (the minimum backend contract too: a record's
  `version` and the two `PATCH` routes are new; deploy the backend first).
  - `RecordCorrection` (`src/components/RecordCorrection.tsx`), on a system's record page and on a search's record page:
    the record's fields (`RecordFields`, its children) and "Corrigir" under them. "Corrigir" opens a form in their place
    with the `SystemForm` bordered fields: the name, the type (a select of the page's system's record types, core and
    approved, `systemRecordTypes`; the campaign's system on the search page), and each field as a name, a value and
    "Remover campo", then "Adicionar campo", "Salvar" (the solid pill) and "Cancelar". The form takes the focus on the
    name, a new field on its name, and "Corrigir" gets it back when the form closes; every control is a button, a field
    or a select. A row is one column on a phone.
  - `correctRecordAction` (`src/app/(signed-in)/records/actions.ts`) sends the name, type key and fields on the
    version read (`correctRecord`, `correctCampaignRecord`), then `flash()` "Registro corrigido.", `revalidatePath` of
    the systems' and the search's pages and `refresh()`. A stale answer reads the record again and answers `{stale,
    currentVersion}`: the form keeps the GM's edits and says "Este item mudou em outra aba." with "Ver a versão atual"
    (the page read again, the form closed) and "Manter a minha como nova versão" (the GM's edits sent again on the
    current version).
    Another refusal shows under its part: `record.name_invalid`, `record.type_invalid`, `record.fields_invalid`, and
    `record.field_name_invalid` / `record.field_value_invalid` under the field their `index` names. The category
    `record` is new.
  - The stand-in answers both `PATCH` routes with the record at version 1; the demo backend
    (`docs/tools/frontend-demo-backend.mjs`) corrects its records in memory, refuses the limits as the backend does, and
    answers a save on an old version (two tabs) as stale; a name with "outra aba" in it plays another tab saving first.
- **Delete a record (Story 4.5 part B).** Public contract 1.41.0 (the minimum backend contract too: the two `DELETE`
  routes are new; deploy the worker, then the backend, then this frontend).
  - `RecordCorrection` takes `deletion`: "Excluir", a danger `PillButton`, sits beside "Corrigir" on both record pages
    and opens `ConfirmationDialog` as a campaign's delete does ("Excluir «{name}»?", what the delete does, "Excluir
    registro"; "Cancelar" or Esc closes it and the focus goes back to "Excluir", which stays focusable with
    `aria-disabled` while the delete runs). A refusal shows as an alert under the pills.
  - `deleteRecordAction` (`src/app/(signed-in)/records/actions.ts`) sends no version (`deleteRecord`,
    `deleteCampaignRecord`), then `flash()` "Registro excluído.", `revalidatePath('/', 'layout')` and `redirect`: to the
    record type's list on a system's page (the type's id posted with it), back to the search on a search's page (its
    posted address kept only when it is `/search?…`, else `/search`). A `request.not_found` (already deleted in another
    tab) moves the page on the same way, without the toast. Messages `systems.records.delete.*`.
  - The stand-in answers both `DELETE` routes with 204 from the contract; the demo backend deletes its records in
    memory (lists, counts, record pages and search follow) and refuses a record named "Falha ao excluir" with 404.
- **Write an artifact by hand (Story 5.1 part A).** Public contract 1.42.0 (the minimum backend contract too: the
  three artifact routes are new; deploy the backend, then this frontend). `src/server/artifacts.ts` calls them:
  `createArtifact`, `listArtifacts`, `getArtifact`, and `artifactsPage` (a list page with the record types in use).
  - A campaign's page gains the tab "Artefatos" (`?tab=artifacts`, read only on that tab): "Novo artefato" (a solid
    pill), then the campaign's artifacts newest first in `ItemList` (`viewKey="artifacts"`, paged with `listPage` and
    `?page=`), each row the artifact's name and its record type (`typeLabel`: a core type translated, an approved one by
    the name its system gives it), opening its page. The type chips (`Tabs variant="chips"`: "Todos", then each type in
    use with its count, from the list's `types`) narrow it with `?type=`, which the page links keep. An empty campaign
    says so in one sentence with "Novo artefato"; a type with none leads back to all.
  - `/campaigns/[id]/artifacts/new` (`?type=` chooses the type, else a note) is `ArtifactForm`: the record's editable
    body, `RecordFieldsEditor` (the name, the type among the campaign's system's record types, the field rows with
    "Remover campo" and "Adicionar campo"), now shared with `RecordCorrection`, whose behaviour is unchanged; then
    "Conteúdo", a bordered textarea; then "Salvar" and "Cancelar". `createArtifactAction`
    (`campaigns/[id]/artifacts/actions.ts`) reads the post with `valuesOf` (moved with `fieldOf` to
    `records/form-values.ts`, which both actions use), then `flash()` "Artefato salvo.", `revalidatePath('/',
    'layout')` and `redirect` to the artifact's page. A `request.invalid` naming `params.field` shows its own text
    (`artifacts.errors.*`, with its limits) under that part, the focus moved there, with what was typed kept.
  - `/campaigns/[id]/artifacts/[artifactId]`: `PageHeader` (back to the artifacts tab, the type as the subtitle), the
    fields (`RecordFields`), the content as plain text (line breaks kept, never HTML), and "Fontes", which says a
    hand-written artifact has none.
  - "Personagens" (`/characters`) lists the current campaign's character sheets (`?recordType=character_sheet`) the
    same way, with "Nova ficha" (the form with `character_sheet` chosen); with no sheet, one sentence and "Nova ficha";
    with no current campaign, one sentence and a link to the campaigns. Its rows and "Nova ficha" carry
    `from=characters` (the only value taken), so the form's "Cancelar", the artifact page's way back and the page a save
    opens lead back to "Personagens"; otherwise both pages lead back to the artifacts tab, labelled "Artefatos". The
    new-artifact page is titled "Novo artefato" and an artifact's page by its name (`generateMetadata`). The placeholder
    component is gone: no entry page is a placeholder any more.
  - The system's and the campaign's delete dialogs (`SystemActions`, `CampaignDeleteAction`) name the artifacts that go
    with the others, from the deletion counts' new `artifacts` (`systems.delete.*` and `campaigns.delete.*` gain
    `{artifacts}`, `artifactsOne` and `artifactsOther`).
  - Messages `campaigns.page.artifacts`, `artifacts.*`, `characters.*`, `feedback.artifactSaved`. The stand-in
    answers the three routes (two character sheets and an item); the demo backend (`docs/tools/frontend-demo-backend.mjs`)
    keeps artifacts in memory with the backend's checks.
- **Save a draft through the save confirmation (Story 5.4 part A).** Public contract 1.48.0 (the minimum backend
  contract too: the save routes and `saving` are new; deploy the backend, then this frontend).
  - **The card.** `SaveConfirmation` (`src/components/conversation/SaveConfirmation.tsx`) under a draft that is done and
    neither stopped nor silent (never while it streams), after the turn's actions: a surface card with a 1px accent
    outline, "Salvar como artefato?", the bordered name and record type fields (`SystemForm.module.css`; the type list is
    every core and approved type of the system, `saveTypes` from `conversation-pages.tsx` through
    `artifactTypeOptions`, starting empty without a proposed type), then "Editar conteúdo" (`aria-pressed`; the draft
    becomes a bordered textarea in place, `SaveContentField`), "Salvar" (solid, with its spinner) and "Agora não". The
    proposal comes from `done.proposal` (`parseDone`), the state from a stored turn's `saving` (`savingOf`). A streamed
    draft's card is said after the draft in the polite region; focus stays in the composer.
  - **Saving.** `saveDraft` posts `{name, recordType, content?}` (the content only when edited) to the relay
    `src/app/api/v1/turns/[id]/artifact/route.ts`. Saved: the toast "Artefato salvo." (`notify`), and the card becomes
    the link "Salvo como artefato: «name»", which takes focus. A refusal naming a field shows on it (`artifacts.errors.*`),
    the content one under the textarea, with what was typed kept; `conversation.turn_saved` (another tab) shows the link
    and calls `router.refresh()`, whose new `stored` and `savedNames` the conversation merges.
  - **Declining.** "Agora não" (`setSaveDecline(turnId, 'decline')`, relay `.../save-decline/route.ts`, `PUT`) hides the
    card and puts "Salvar como artefato" in the actions, which takes focus and brings the card back (`DELETE`).
  - **Unsaved edits** are kept per turn under `gmshield:save:<turnId>` (`SAVE_PREFIX`, every access in try/catch) until
    saved or declined; reopened, they show (a kept content edit opens the textarea).
  - **The artifact page.** The content is rendered by `AnswerMarkdown` with `hardBreaks` (a small remark step turns
    single line breaks outside code into `br`; no package), "Fontes" lists a saved draft's references with `References`
    (a removed source struck through, "fonte removida", no link; `noSources` when there are none), and a saved draft
    links to its conversation. The conversation page reads the saved drafts' artifact names for their links.
  - Messages `conversation.save.*`, `artifacts.page.conversation`, `errors.codes.conversation.turn_not_saveable` and
    `turn_saved`. The stand-in answers the save (a saved draft artifact) and both decline routes, its stored draft is
    offered with its proposal; the demo backend keeps each draft's save state.
- **Shields in a campaign (Story 6.1 part A).** Public contract 1.55.0 (the minimum backend contract too: the Shield
  routes are new; deploy the backend, then this frontend). `src/server/shields.ts` calls them: `listShields` (oldest
  first) with `shieldsPage`, `getShield`, `createShield`, `renameShield`.
  - A campaign's page gains the tab "Escudos" (`?tab=shields`, after "Escopo"): "Novo escudo" (a solid pill), then the
    Shields in `ItemList` (`viewKey="shields"`, a new list of the view cookie, paged with `?page=`), each opening its
    screen. The first Shield is unnamed (`name: null`) until renamed, and is shown as "Escudo do Mestre" / "GM's Shield"
    (`shieldName` in `campaigns/rows.ts`).
  - Three routes: `/campaigns/[id]/shields/new`, `/campaigns/[id]/shields/[shieldId]` (`PageHeader` back to the tab,
    "Renomear", and the `EmptyState` "Este escudo ainda não tem notas.") and `/campaigns/[id]/shields/[shieldId]/edit`.
    Both forms are `ShieldForm` (a bordered name field; the rename starts from the stored name, the default name only
    as the placeholder). `createShieldAction` and `renameShieldAction` (`campaigns/[id]/shields/actions.ts`) `flash()`,
    `revalidatePath('/', 'layout')` and open the Shield's screen; `request.shield_name_invalid` and
    `request.shield_name_taken` show under the name, and a stale rename brings the current name and version back.
  - Messages `campaigns.page.shields`, `shields.*`, `feedback.shieldCreated` and `shieldRenamed`. The stand-in answers
    the four routes (an unnamed first Shield and "Combate"); the demo backend keeps each campaign's Shields.
- **Delete a Shield (Story 6.1 part B).** Public contract 1.56.0 (the minimum backend contract too). `shieldDeletion`
  reads what goes (`{notes, rolls, last}`; the counts are 0 until notes and rolls exist) and `deleteShield` deletes at once
  (204).
  - The Shield's screen reads the preview with the Shield and puts `ShieldDeleteAction`, a danger "Excluir", last in
    the header after "Renomear". For the campaign's only Shield (`last`) a press opens no dialog and shows "Uma campanha
    precisa de pelo menos um escudo." under the pill (`role="alert"`). Otherwise it opens `ConfirmationDialog`, which
    says "O escudo está vazio." when both counts are 0, else "Vão junto: {n} notas e {n} rolagens deste escudo." (One and
    Other forms), or names them in words when the preview could not be read.
  - `deleteShieldAction` (`campaigns/[id]/shields/actions.ts`) `flash()`es "Escudo excluído.", revalidates the layout
    and opens the campaign's `?tab=shields`. A `request.last_shield` (another tab deleted the other Shield meanwhile)
    comes back as the same inline reason with no toast; a `request.not_found` (already gone) moves to the tab with no
    toast. No delete control in the tab's rows.
  - Messages `shields.delete.*`, `feedback.shieldDeleted` and `errors.codes.request.last_shield`. The stand-in answers
    the preview (no notes, no rolls, not the last) and the deletion (204; 202 from Story 6.2 part B); the demo backend
    refuses the last Shield.
- **Notes in a Shield (Story 6.2 part A).** Public contract 1.57.0 (the minimum backend contract too: the note routes
  and `shieldId` are new; deploy the backend, then this frontend). A note is an artifact of type `note` that names its
  Shield (`shieldId` on `Artifact` and `ArtifactSummary`). `src/server/shields.ts` adds `listShieldNotes` (newest first)
  with `shieldNotesPage`, and `createShieldNote`.
  - The Shield's screen puts "Nova nota" first in the header (the screen's one solid pill), then "Renomear" and
    "Excluir", and lists the Shield's notes in `ItemList` (`viewKey="notes"`, a new list of the view cookie, paged with
    `?page=`), each row the note's title opening its artifact page (`noteRow` in `campaigns/rows.ts`); with no note it
    keeps the `EmptyState` "Este escudo ainda não tem notas.".
  - `/campaigns/[id]/shields/[shieldId]/notes/new` is `NoteForm` ("Título" and "Texto", bordered; "Salvar nota").
    `createNoteAction` (`campaigns/[id]/shields/actions.ts`) `flash()`es "Nota «…» criada.", revalidates the layout and
    opens the note's artifact page; a title or text outside its limits shows under its field (`shields.notes.errors.*`).
  - The artifact page reads the Shield of a held note and says "No escudo «Nome»", a link to its screen; its editor
    gets that one type, which `RecordFieldsEditor` shows as fixed text (no select) with a hidden `recordType`.
    `request.note_type_fixed` (a retype the backend refuses) shows under the editor.
  - Offline: `useOnline` (`navigator.onLine` with the `online`/`offline` events; online while rendering on the server).
    While it is false, `ArtifactEditor` and `NoteForm` show "Sem conexão" (`role="status"`), make their save pills
    `aria-disabled` and send nothing (also "Manter a minha como nova versão"); what was typed stays in their state, and
    saving works again once the connection is back. Nothing is written to browser storage.
  - Messages `shields.notes.*`, `feedback.noteCreated`, `artifacts.edit.offline` and
    `errors.codes.request.note_type_fixed`. The stand-in answers the two routes (the first Shield's one note, "Pistas da
    cripta", whose artifact page reads as itself) and gives every other artifact `shieldId: null`; the demo backend
    keeps each Shield's notes.
- **Move a note, and delete a Shield with its notes (Story 6.2 part B).** Public contract 1.58.0 (the minimum backend
  contract too: the move route is new and a Shield's deletion answers 202; deploy the backend, then this frontend).
  `src/server/artifacts.ts` adds `moveNote` (`PUT …/artifacts/{artifactId}/shield` `{shieldId}`), and
  `src/server/shields.ts` adds `everyShield` (the campaign's whole Shield list, 50 a call).
  - On a held note's current-version page, `NoteMove` (`components/artifacts/NoteMove.tsx`) puts a "Mover" pill in the
    "No escudo «…»" block. It opens an inline form: a bordered select of the campaign's other live Shields ("Mover
    para"), a solid "Mover" and "Cancelar" (the focus goes to the select, and back to "Mover" on cancel); with no other
    Shield it says "Esta campanha não tem outro escudo." instead of the select. An earlier version's page shows the line
    alone and reads no Shield list. When the list cannot be read, the line shows without the pill.
  - `moveNoteAction` (`campaigns/[id]/artifacts/actions.ts`) `flash()`es "Nota «…» movida.", revalidates the layout
    and refreshes; the page stays and is read again under the new Shield (the block mounts again by its key). A refusal
    shows under the form as an alert; a `request.not_found` (a Shield deleted or a note moved meanwhile) also reads the
    page again, so a Shield that is gone leaves the select.
  - A Shield's deletion is the backend's recorded process: its dialog names the real counts (`notes` counts the
    Shield's live notes), and the 202 counts as success with the same toast and redirect (`call` reads any 2xx as done).
    The Shield and its notes leave every list at once.
  - Messages `shields.notes.move.*` and `feedback.noteMoved`. The stand-in answers the move (the note held by
    "Combate"), previews one note, and the deletion with 202; the demo backend moves a note between a campaign's
    Shields and deletes a Shield with its notes.
- **Roll dice in the browser (Story 6.3).** Frontend only: no contract, backend or worker change. The dice roller is
  the only part of GMshield that works offline: once a Shield's screen has loaded, rolling needs no connection, because
  it makes no request, calls no Server Action and writes nothing to browser storage (Story 6.4 keeps the rolls).
  - `src/dice.ts` is the one place for the dice rules, which Story 6.4's backend check copies. `DICE` (d4, d6, d8, d10,
    d12, d20, d100), `parseFormula(text)` (a `Formula` with its normalised `text` and `terms`, or null), `singleDie`,
    `roll(formula, random?)` (each die's result in the formula's order, and the total), `drawDie(sides, random?)` and
    `rollSentence(roll, template)`. The grammar: a sum of terms joined by `+` or `-` ("1d8+2d6+3", "4d6-1", "d20"); a
    term is a dice group `[N]dS` (no N means 1) or a whole-number modifier; the first term has no sign and at least one
    dice group is needed. Terms come in any order and number: a modifier may come first ("3+1d6"), a dice group may be
    subtracted ("2d6-1d4"), and several modifiers are allowed and kept as written. S is 4, 6, 8, 10, 12, 20 or 100, N
    runs from 1 to 100 and a modifier from 0 to 1000, with at most 100 dice in all; the number of terms is not capped.
    Numbers have no leading zero ("02d6", "2d06", "2d6+03" are refused). White space (tabs and line breaks too) may
    stand only at either end and around a `+` or `-` (" 2D6 + 3 "); inside a term it is refused, between two digits
    ("1d10 0", "2d6+1 0", "1 2d6"), between a digit and `d` ("1 d12") or between `d` and a digit ("1d 12"). `D` reads as
    `d`. The normalised form (no white space, the count written, "1d20") is what the screen shows.
  - Each die is drawn by rejection sampling over `Uint32` values from `crypto.getRandomValues` (`cryptoUint32`, the
    default `random`): a value at or above the largest multiple of S under 2^32 is drawn again, so there is no modulo
    bias. `Math.random` is never used.
  - `DiceRoller` (`components/DiceRoller.tsx`, a client component with labels translated on the server) is a `Card`: a
    row of 44px square die buttons (`--radius-md`, each rolling one die of its kind), then the bordered "Fórmula" field
    and an outlined "Rolar" pill (Enter submits). Only the latest roll shows, at once and with no animation: its formula,
    the total in the title type and the dice beside it in muted text. A polite live region says it as one sentence,
    "2d6+3: 4, 5, total 12", again for an identical roll (the sentence is a new node each time). A formula that does not
    read keeps its text, gets `aria-invalid` and "Use o formato 2d6+3." under it (`role="alert"`, `aria-describedby`),
    rolls nothing and leaves the last result; the message clears when the text changes or a die button rolls.
  - **Password rules with a live checklist (2026-12-11, public contract 1.95.0).** Dalton asked for an uppercase
    letter, a number and a special character, with feedback while typing, and found that the old hint's sentence on breached passwords
    read as a promise of a breach scanner.
    - The hint under the new password on sign-up, reset and change (`signUp.passwordHint`) is gone. In its place
      `PasswordStrength` (the field's `aria-describedby`) shows a checklist (12 to 128 characters, an uppercase letter,
      a number, a special character), each item met or not met by its mark and in words for screen readers, and a
      four-step meter, "Força: fraca / razoável / boa / forte". Only the level is `aria-live="polite"`, so typing is not
      interrupted on every keystroke; the checklist is read through `aria-describedby`.
    - `src/password-rules.ts` mirrors the backend's `PasswordRules` on the NFC form, in code points: uppercase is
      `\p{Uppercase}`, a number `\p{Nd}`, special any code point that is neither a letter nor an `Nd` digit, spaces
      included. The score is local, with no library: a rule missing (over 128 characters included) is weak; all four met is fair, and 16 or more
      characters, 20 or more, and 10 or more distinct characters each add a step, up to strong.
    - It guides only: every form still submits, and the backend decides. `request.password_too_simple` comes back under
      the field, its `params.missing` (`uppercase`, `digit`, `special`) said in words as one list ("A senha precisa de
      uma letra maiúscula e um número."); unknown kinds are left out. The breach refusal stays a server error, shown
      only when the backend refuses. Each form tags what was typed with its action state, so after a refusal (React
      empties the fields) the checklist follows the emptied field; a submit clears it too, since an accepted change
      may redirect back to the same page with no new state.
    - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.95.0. Deploy order: the backend first.
  - **Any die, multiplication, and long formulas made visible (2026-12-10, public contract 1.94.0).** Dalton asked to
    roll non-standard dice such as d2 and d3, formulas such as "2d12+5+4d6+1d8+1d6", and then multiplication.
    - A term is now a product of factors joined by `*` ("2d6*3", "2*1d8", "1d4*1d6"): a `Term` is `{sign, factors}`
      and a `Factor` a dice group or a number. Multiplication is worked out before addition and subtraction
      ("1d8*2+3" is twice the die, plus 3), and there are no parentheses. A dice group is worth the sum of its dice.
      White space may also stand around a `*`. The largest total a formula could reach (every die at its highest,
      every term added) is at most one billion (`MAX_TOTAL`), so a product stays exact here and in the backend.
    - S is now any whole number from 2 to 1000 (`MIN_SIDES`, `MAX_SIDES`; the most is a limit of size, not of a game
      system), so "d3", "1d7" and "2d30" read. `DICE` is now the dice that have a button: d2 and d3 join the row, before
      d4. `drawDie` refuses any other number of sides.
    - The grammar already took any number of terms, so the long formula read before; the screen did not say so. Now
      the "Fórmula" field has a row of its own, its placeholder is "2d12+5+4d6", and a line under the fields says
      what a formula takes, with the example "2d12+5+4d6*2" kept on one line (`shields.dice.hint`, the field's `aria-describedby`). A formula that does not read shows
      `shields.dice.invalid` in the hint's place, with the same example and the limits.
    - A roll of several dice groups shows each group's dice by name, in the latest roll and in the log:
      "2d12: 7, 3 · 4d6: 1, 4, 6, 2 · 1d8: 5 · 1d6: 2" (`diceGroups`, `RollResults`; the first group of a subtracted
      term keeps the minus sign, and the numbers added or multiplied are not repeated). One dice group still shows its results alone ("4, 5"). The spoken sentence
      joins the groups with ";".
    - The backend's copy of the rules changes with it: `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.94.0. Deploy order:
      the backend first. An older backend refuses a roll of a new die (`request.roll_invalid`), and the log then
      marks it "não foi possível salvar".
  - The Shield's screen puts the roller first, under the header, in the page's order and on screen: a side column on
    the left of the notes once the main column itself is at least 50rem wide (a container query, so a docked sidebar or
    an open source view counts; the roller gets 26rem, the notes at least 22rem), so the paged notes beside it do not
    push the page into scrolling; above the notes when narrower (on a phone the controls wrap with no sideways scroll).
    It stays when the notes cannot be read.
  - Messages `shields.dice.*` (`title`, `formula`, `roll`, `invalid`, `sentence`, `die`). The stand-in and the demo backend
    need no change.
- **Keep the rolls (Story 6.4 part A, public contract 1.59.0).** The backend stores each roll with its Shield; the
  browser still draws the dice and shows each roll at once.
  - Every roll gets a key from `crypto.randomUUID()` and goes, with its normalised formula, results, optional label and
    time (`toISOString()`), through the relay `src/app/api/v1/campaigns/[id]/shields/[shieldId]/rolls/route.ts` (POST,
    and GET and DELETE for the log; same origin, the session cookie, ids checked, a body of the wrong shape or a
    malformed `limit`/`cursor` refused as `request.invalid` before the backend) and `src/client/rolls.ts`
    (`sendRoll`, `readRolls`, `clearRolls`), never a Server Action. The relay answers 201 for a roll stored now and 200
    for one already held under its key (`src/server/shields.ts` `keepRoll` keeps the backend's status); `listRolls` and
    `clearRolls` sit beside it.
  - `DiceRoller` gains the optional "Rótulo" field beside "Fórmula" (at most 80 characters): it applies to the next roll,
    from a die button or the formula, and empties after it. Its props now name the campaign, the Shield, the
    interface's language and `firstPage`, the newest 10 stored rolls the Shield's page reads with the Shield (null when
    that read fails: the roller still works and the log says "Não foi possível carregar as rolagens salvas.").
  - `RollLog` (`components/RollLog.tsx`), under the latest result: the newest 10 lines and "Mostrar mais" for 10 more
    (from the rolls already in memory, else the next stored page by cursor). A line is the time (hour:minute in the
    browser's own time zone, with the day and month when not from today; it shows once the page runs in the browser),
    the label, the formula, the dice and the total. A roll not confirmed yet reads "ainda não salva"; a refusal or no
    answer makes it "não foi possível salvar" with a 44px remove control named "Remover a rolagem {formula} das
    {time}" (part A kept it in memory only; part B below adds the pending list and resending). An empty log reads
    "Nenhuma rolagem ainda.". "Limpar rolagens" (shown while the log holds something) opens the 440px confirmation,
    titled with the count ("Limpar 3 rolagens?"); confirming clears the stored rolls and the log and says
    "Rolagens limpas." in a toast. The log merges the stored pages and this visit's rolls once each by key, newest
    first (part B adds this browser's waiting rolls).
  - Messages `shields.dice.*` gain `label`, `log`, `empty`, `unsaved`, `failed`, `remove`, `more`, `moreFailed`,
    `loadFailed`, `clear`, `clearTitle`, `clearConsequence`, `clearConfirm`, `cleared`, `clearFailed`, `rollsOne` and
    `rollsOther`. `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.59.0. The stand-in lists one stored roll, answers a roll sent
    with it (201) and counts it in the deletion preview; the demo backend keeps the rolls of each Shield in memory.
- **Rolls that wait and are sent again (Story 6.4 part B, AD-31, public contract 1.60.0).** A roll the backend has not
  confirmed stays in this browser and is sent again (no Service Worker, never a cookie).
  - `src/client/pending-rolls.ts` holds the list and the one sender, and keeps nothing else in browser storage. Each
    Shield's list is in `localStorage` under `gmshield:rolls:{accountId}:{shieldId}`, an array of `{key, campaignId,
    formula, results, total, label, rolledAt, state: 'pending' | 'refused'}`. Every read and write is guarded: when
    storage cannot be reached or a write fails, the list lives in the tab's memory (part A's behaviour); malformed data
    under a key is ignored. Without an account id (the account could not be read) the list is the tab's only.
  - `addPending` writes a new roll as `pending` before its POST; `flush(accountId)` sends every pending roll of the
    account, across its Shields, through `sendRoll` (15 s timeout), never the same key twice at once in one tab (another
    tab may send it too; the backend answers a held key with the stored roll, so a repeat is harmless), and nothing
    while `navigator.onLine` is false. 200 or 201 removes the roll; 400, 404 or 409 (with or without a problem body)
    makes it `refused`, kept until the GM removes it (`removeRoll`): nothing leaves storage without the GM, so a stale
    tab of another account or a proxy's 404 never deletes a roll (refused rolls of a Shield deleted elsewhere may stay
    unseen). 401, another status, a timeout or no connection keeps it `pending`. `subscribe` (for
    `useSyncExternalStore`, with the `storage` event for other tabs), `pendingFor`, `sendingFor`, `onOutcome`,
    `dropShield` and `restoreRolls` serve the screen. Another account's lists are never read, sent or removed; signing
    out leaves them in place.
  - `PendingRollsSync` (`components/PendingRollsSync.tsx`), in the signed-in layout with `Me.id`, flushes when the
    layout mounts (a full page load: the next sign-in, or a tab closed before its rolls were saved; a client navigation
    keeps it mounted), on `online`, when the tab becomes visible, and every 30 s while it is visible (a flush with
    nothing pending or offline does nothing); it renders nothing. The layout and the Shield's page share one read of the
    account per request (`requestAccount`, a React `cache()`), which gives `DiceRoller` its `accountId`.
  - `DiceRoller` keeps each new roll with `addPending`, then flushes; it also flushes when it opens and on `online`. The
    log merges the stored rolls with this browser's pending and refused rolls of the Shield, once each by key: a
    pending one reads "ainda não salva", a refused one "não foi possível salvar" with its remove control. The marks
    follow the sender's results with no reload. While `useOnline()` is false, "Sem conexão. As rolagens serão salvas
    quando ela voltar." stands above the log's lines (`shields.dice.offline`). "Limpar rolagens" waits while a roll of
    the Shield is in flight in this tab, and confirming checks again; its dialog counts the waiting rolls, and confirming
    drops them from storage before the DELETE and puts them back, each as it was, when the clear fails.
  - `useRefreshWhileMoving` no longer refreshes while the browser is offline: a `router.refresh()` offline throws the
    page to the browser's error page, which took the Shield's screen away from offline rolling.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.60.0 (`Me.id`); the stand-in answers the contract's example id.
- **The party's size and level (Story 7.1, public contract 1.61.0).** A campaign's overview shows "Jogadores" and "Nível
  do grupo" in its details (`Campaign.partySize`, `partyLevel`; "Não definido", muted, while not set), then, while
  either is not set, one sentence on what they are for (fitting loot and encounters to the group), and "Alterar".
  - `PartyForm` (`components/PartyForm.tsx`, the `MaterialPlace` model) opens an inline form with two bordered fields
    (`SystemForm.module.css`), side by side from 768px; empty means not set. They are text boxes with the number
    keyboard (`inputMode="numeric"`), because a number input posts a letter as empty, which here would clear the value.
    The level's hint says "Na maioria dos sistemas, de 1 a 20; suplementos podem ir além.": a recommendation, never a
    refusal.
  - `changePartyAction` (`campaigns/actions.ts`) sends `{version, size|null, level|null}` through
    `changeCampaignParty` (`PUT /api/v1/campaigns/{id}/party`). A value that is not digits only (a letter, a sign, or a
    decimal such as "4.0", "2,5" or "1.000") is refused beside its field before the backend is called; the backend
    checks the range. On success
    `flash('success', "Grupo salvo. Vale a partir da próxima pergunta.")` and `refresh()`; the form closes and focus
    goes back to "Alterar". `request.party_size_invalid` / `request.party_level_invalid` stay beside their field; a stale
    version re-reads the campaign and keeps the form open on its current values with `campaigns.party.stale`.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.61.0. The stand-in's starter campaign has no party, and a party change
    answers 4 players at level 5; the demo backend keeps each campaign's party in memory, with a stale 409.
- **Check a rule against the rules in play (Story 7.5 part A, public contract 1.64.0).** A rule artifact's page (its
  newest version of type `rule`, in its own campaign) has "Conflitos" (`RuleCheckSection`) after "Substituição", on
  every version shown: before any check one sentence and "Verificar conflitos"; pending "Verificando as regras em
  escopo…", the page read again every 5 s (`useRefreshWhileMoving`); done with none "Nenhuma regra em escopo contradiz
  esta."; each conflict a row with the warning-coloured "conflito", the record's name, the sentence, its reference (as
  `References` draws one) and "Marcar como substituição" (`setOverrideAction`, only for a live record of the system
  tier, its refusal shown in that row) and "Editar" (opens the page's
  `ArtifactEditor` through `openArtifactEditor`; none on an earlier version's page); a failure one sentence by its code;
  a check of an older version names it; "Verificar de novo", while pending too (a check no worker takes can be
  started again). `startRuleCheckAction` (`startRuleCheck`,
  `POST …/rule-checks`) toasts "Verificação de conflitos iniciada." (`artifacts.ruleCheck.*`, `feedback.ruleCheckStarted`).
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.64.0. The stand-in's artifacts have `ruleCheck: null`, and a check answers
    202 with an id.
- **Check a rule before it is saved (Story 7.5 part B, public contract 1.65.0).** The conflict rows are one component,
  `RuleCheckRows`, used by the page's "Conflitos", a draft's save card and the hand-written form; `RuleCheckResult`
  draws a check of a rule not saved yet with three pills per conflict ("Marcar como substituição", only on a live record
  of the system tier; "Editar"; "Salvar assim"). `useRuleCheck` starts it (`client/ruleCheck.ts` → `POST
  /api/v1/campaigns/{id}/rule-checks`, relayed by `createUnsavedRuleCheck`) and reads it every second (`GET
  /api/v1/rule-checks/{id}`, relayed by `getRuleCheck`) until done or failed; after 90 s it stops and says "A
  verificação continua; o resultado aparece na página do artefato depois de salvar." A 404, 401 or 403 read ends it
  failed; an outage is read again. Nothing of the check is kept in the browser. On the card and the form
  `artifact.override_target` reads `artifacts.ruleCheck.overrideTarget` (there is no list to pick from).
  - Save card (`DraftRuleCheck`, type `rule` only): checked when the card appears, when the type becomes `rule` and
    when the GM leaves the content editor (`SaveContentField` blur) with the content changed since the last check; the
    editor itself still never closes (Story 5.4). Every save of a rule sends the newest `ruleCheckId`, waiting only
    for a start under way to be answered (its 202, never the result); the pills keep the focus (no mousedown focus
    change), so a click right after editing acts;
    "Marcar como substituição" saves with `overrides`, "Editar" opens the content editor, "Salvar assim" saves. The
    `/turns/{id}/artifact` relay passes `ruleCheckId` and `overrides` on; an override refusal reads as the override's
    own text.
  - Hand-written form (`ArtifactForm`, Q2 = A): for a rule the first "Salvar" only checks and shows the result in place,
    with "Salvar assim" at once; it and "Salvar" then post the hidden `ruleCheckId` ("Salvar assim" and the override
    wait for a start under way to be answered), and "Marcar como substituição" adds
    `overrides` for that one post (`createArtifactAction` passes both). "Editar" focuses "Conteúdo"; any change of the
    name, type, a field or the content hides the result, so the next "Salvar" checks again. A check refused as
    `request.invalid` lets the save itself say what is wrong. Other types save as before.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.65.0. The stand-in answers a check of an unsaved rule with the same id, and
    reads it done with no conflict and no version.
- **Check an artifact's balance against content of the same level (Story 7.6 part A, public contract 1.66.0).** The
  page of an artifact of its own campaign whose newest version is of an offered type (`balanceOffered` in
  `record-types.ts`: the core item, spell and creature, and every approved type; never a rule, note, encounter, dungeon
  or character sheet) has "Equilíbrio" (`BalanceCheckSection`) after "Conflitos", on every version shown: before any
  check one sentence and "Verificar equilíbrio"; pending "Comparando com o conteúdo do mesmo nível…", the page read
  again every 5 s (`useRefreshWhileMoving`), with no pill until the check has shown pending for 90 s (`STUCK_MS`), when
  "Verificar de novo" comes back; done, its result (`BalanceCheckResult`, reusable by part B's save card): a verdict
  reads "Nível: {level}", one line per value (the word "dentro", "acima" or "abaixo", the value's name and the model's
  line on the range; with none, "Nenhum valor deste conteúdo aparece nos registros comparados."), then "Comparado com" and
  the records as `References` draws them; `too_few` reads the level, "Há menos de três registros do mesmo nível em
  escopo, então não há veredito." and the records found; `no_level` reads "As fontes em
  escopo não dão um nível ou patamar para este conteúdo."; a failure one sentence by its code; a check of an older
  version names it. `shownBalanceCheck` (`balanceCheckView.tsx`) prepares it. `startBalanceCheckAction`
  (`startBalanceCheck`, `POST …/balance-checks`) toasts "Verificação de equilíbrio iniciada."; `balance_check.not_offered`
  reads `artifacts.balanceCheck.notOffered` (`artifacts.balanceCheck.*`, `feedback.balanceCheckStarted`).
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.66.0. The stand-in's artifacts have `balanceCheck: null`, and a check
    answers 202 with an id.
- **Check a finished draft's balance on its save card (Story 7.6 part B, public contract 1.67.0).** While a draft's save
  card has an offered type (`balanceOffered`; a type not chosen yet is not one), `DraftBalanceCheck` compares its name,
  type and content (no fields) with the content of the same level in scope: when the card appears, when the type becomes
  an offered one or changes to another offered one, and when the GM leaves "Editar conteúdo" with the content changed
  since the last check. "Equilíbrio" shows in the card's result area (the `checks` slot, beside `DraftRuleCheck`; a rule
  is never offered, so one of the two shows at most): pending "Comparando com o conteúdo do mesmo nível…", part A's
  `BalanceCheckResult` once done, a failure's sentence, and after 90 s "A verificação continua; o resultado aparece na
  página do artefato depois de salvar." (`artifacts.balanceCheck.continues`). No row action. `useBalanceCheck` polls
  every second (a 404, 401 or 403 read ends it failed). "Salvar" never waits for it: each save of an offered type sends
  the newest `balanceCheckId`, waiting only for a start under way to be answered. The browser calls
  `startBalanceCheck`/`readBalanceCheck` (`client/balanceCheck.ts`) through the relays
  `POST /api/v1/campaigns/{id}/balance-checks` and `GET /api/v1/balance-checks/{id}`; the draft-save relay passes
  `balanceCheckId` on. The hand-written form does not check balance. The rule check's client, hook and relays now share
  `client/unsavedCheck.ts`, `components/artifacts/useUnsavedCheck.ts` and `server/check-relay.ts` with it.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.67.0. The stand-in answers a check of a draft with the same id, and reads it
    done with no level, of no version.
- **Sign up with a password and confirm the address (Story 8.1 parts A and B, public contracts 1.68.0 and 1.69.0).** `/sign-in` asks the backend
  whether password sign-up is open (`signUpOpen`, `GET /api/v1/sign-up`; false when closed, refused or unreachable) and,
  only then, links "Criar conta com e-mail e senha" to `/sign-up`. `/sign-up` shows `SignUpForm` (username, email,
  password with its rules as hints, the terms with both texts linked, and "Criar conta", the screen's one solid pill),
  then "ou" and "Continuar com Google" (the same plain post to `/sign-in/google`, an outlined pill) and the way back to
  `/sign-in`; while closed it says "O cadastro ainda não está aberto" with no form. `signUpAction` sends what was typed (the
  username and the address trimmed, the password as typed) with the interface's language: the same 202 whatever the
  address leads to `/sign-up/sent` ("Confirme seu endereço pelo link que enviamos.", naming no address); a refusal
  comes back under its field (`username_taken`/`username_invalid`, `email_invalid`, `password_too_short`/`_too_long`/
  `_too_simple`/`_breached`, `terms_required`; anything else above the form), with the username, the address and the terms kept and
  the password typed again; `sign_up_closed` goes back to `/sign-up`. A signed-in visitor at `/sign-up` goes on to
  `/questions`. The username and password fields have no `maxLength` (a cut would hide a pasted value); the backend
  refuses with its code. The mail's link opens `/confirm?token=` (`src/app/confirm/page.tsx`), a page that changes
  nothing, so a mail scanner uses nothing up: "Confirme sua conta", the password chosen at sign-up and "Confirmar" (the
  one solid pill, `ConfirmSignUpForm`). A token that is not 43 characters of Base64url goes straight to
  `/sign-in?signIn=request.confirmation_invalid` and never reaches the backend. `confirmSignUpAction` (same-origin) posts
  `{token, password}` to `POST /api/v1/sign-up/confirm`: the right password grants the first session, any session the
  browser already had is ended first (`endSession`), the new cookie is set, the return cookie cleared, the layout
  revalidated, and the visitor lands on `/questions`. A wrong password (`request.password_wrong`) comes back under the
  field and the link stays usable; a bad, expired or used link goes to `/sign-in?signIn=request.confirmation_invalid` (a known
  notice); a closed sign-up to `/sign-up`; anything else stays above the form. `/sign-up` and `/confirm` never renew
  (`NO_RENEWAL_PATHS`) and are never a return path (`safeReturnPath`). Nothing logs a password, a token or an address.
  - The stand-in answers sign-up open, a sign-up with 202 (with a pending, part B below), and a confirmation (token and
    password) with the example session.
  - "Enviar de novo" (part B, public contract 1.69.0): every 202 of the sign-up carries `pending` (43 characters of
    Base64url), which `signUpAction` keeps in `__Host-gmshield-pending` (HttpOnly, Secure, SameSite=Lax, Path=/,
    Max-Age 3600) before going to `/sign-up/sent`; an answer without a usable one clears an earlier cookie. While the
    cookie holds a pending, `/sign-up/sent` shows `ResendSignUpForm`: "Enviar de novo", an outlined pill posting to
    `resendSignUpAction` (same-origin), which sends `{pending, language}` to `POST /api/v1/sign-up/resend` and answers
    with an inline `Notice` (signed-out pages have no toasts): "Enviamos o link de novo." on success;
    `request.pending_invalid` (or no cookie) clears the cookie and says "Este pedido expirou." with the link "Cadastre-se
    de novo." to `/sign-up` (the button goes); `sign_up_closed` goes to `/sign-up`; any other failure is said above the
    button and the cookie stays. A successful confirmation clears the cookie. The pending never reaches the page, a URL
    or a log line. `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.69.0; the stand-in answers a sign-up with a fixed pending and a
    resend with 202 and no body.
- **Sign in with a password (Story 8.2 part A, public contract 1.70.0).** While password sign-up is open, `/sign-in` shows
  `PasswordSignInForm` first ("Nome de usuário ou e-mail", "Senha" and "Entrar", the screen's one solid pill; no
  `maxLength`), then "ou" and "Continuar com Google" as an outlined pill, as on `/sign-up`; while closed, Google alone,
  solid, as before. `passwordSignInAction` (same-origin, works without JavaScript) sends `{login, password, language}`
  (the login trimmed, the password as typed) to `POST /api/v1/sign-in/password`:
  - `signed_in`: any session the browser had is ended first (`endSession`), the new cookie is set, the pending
    sign-up's cookie cleared, the layout revalidated, and the visitor goes to the return path (`__Host-gmshield-return`, then cleared) or `/questions`.
  - `unconfirmed`: its `pending` goes into `__Host-gmshield-pending` (an unusable one clears the cookie) and the visitor
    goes to `/sign-up/sent`, with "Enviar de novo".
  - `request.account_blocked` (403): `/sign-in?signIn=request.account_blocked`, a known notice that says "Esta conta está
    bloqueada." with a `mailto:` link "Fale conosco: <address>"; Google's relay leads to the same notice.
  - `request.sign_up_closed`: back to `/sign-in`, which then has no form.
  - `request.credentials_wrong` (the one answer for every wrong case) or any other failure: the message above the form,
    the login kept and the password typed again.
  - The contact address is the setting `GMSHIELD_CONTACT_EMAIL` (`resenhasecretarpg@gmail.com` by default).
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.70.0. The stand-in signs in any login with the example session; a login that
    holds "pendente" answers `unconfirmed` with the sign-up's pending, "bloqueada" 403 `request.account_blocked`, and
    "errada" 400 `request.credentials_wrong` (only that route's login is read from a body).
- **Recover a forgotten password (Story 8.3, public contract 1.71.0).** While password sign-up is open, `/sign-in` shows
  "Esqueci minha senha" under the password form, linking to `/forgot-password`; while closed, no link.
  - `/forgot-password` (`ForgotPasswordForm`: "E-mail" and "Enviar link", the screen's one solid pill, then the way back
    to `/sign-in`; a signed-in visitor goes on to `/questions`; while closed, "A recuperação de senha ainda não está aberta"
    with no form). `requestRecoveryAction` (same-origin, works without JavaScript) sends `{email, language}` (the
    address trimmed) to `POST /api/v1/password-recovery`: the same 202 whatever the address leads to
    `/forgot-password/sent` ("Se houver uma conta com este endereço, enviamos um link. Ele vale por 30 minutos.",
    naming no address); `request.email_invalid` comes back under the field with the address kept; `sign_up_closed`
    back to `/forgot-password`; anything else above the form.
  - The mail's link opens `/reset-password?token=`, which checks it without using it (`POST
    /api/v1/password-recovery/check`). A usable link shows "Nova senha" (with sign-up's password rules as the hint) and
    "Salvar senha", the one solid pill (`ResetPasswordForm`, the token in a hidden field). A token that is not 43
    characters of Base64url (never sent), or one the backend calls `request.recovery_invalid`, shows "Este link não vale
    mais" with "Pedir outro link" (solid, to `/forgot-password`); `sign_up_closed` says recovery is not open; any other
    failure says the link could not be opened, with the reason. A signed-in visitor may use the page too.
  - `resetPasswordAction` (same-origin) posts `{token, password}` (the password as typed) to `POST
    /api/v1/password-recovery/reset`. Accepted (every session of the account ended by the backend): any session the
    browser had is ended first (`endSession`), the new cookie is set, the return and pending sign-up cookies are
    cleared, the layout revalidated, and the visitor lands on `/questions`, as after a confirmation. A password the
    rules refuse (`password_too_short`, `_too_long`, `_too_simple`, `_breached`) comes back under the field and the link stays usable;
    `recovery_invalid` goes to `/reset-password` without the token (the dead-link page), `sign_up_closed` to
    `/forgot-password` (which says recovery is not open); anything else above the form.
  - `/forgot-password` and `/reset-password` never renew (`NO_RENEWAL_PATHS`) and are never a return path
    (`safeReturnPath`). Nothing logs an address, a token or a password.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.71.0. The stand-in answers a request with 202, every check with 204, and a
    reset with the example session.
- **The Account page (Story 8.4 part A, public contract 1.72.0).** "Conta" in the account menu (a pill above the
  preferences; moving to another page closes the menu) opens `/account`, a signed-in page with the shared header and
  cards, usable without JavaScript and at 390 px:
  - It reads `GET /api/v1/account` (`accountDetails`): the username, the address, how the account signs in ("Senha",
    "Google", "Senha e Google") and the tier as a word (`ordinary` "Comum"; a tier the interface does not name is shown
    as spelled). `session.required` goes through `/sign-in/ended`, `session.renewal_required` through `/session/renew`,
    both back to `/account`; any other failure says why, and the preferences and links still show.
  - "Senha": "Senha atual" (`current-password`), "Nova senha" (`new-password`, with sign-up's rules as the hint) and
    "Salvar senha", the page's one solid pill (`ChangePasswordForm`). `changePasswordAction` posts `{currentPassword,
    newPassword, language}` (as typed) to `POST /api/v1/account/password`. Accepted: the new grant replaces the session
    cookie (and its stored preferences the cookies), the layout is revalidated, the toast says "Senha alterada." and the
    visitor stays on `/account`; the backend has ended every other session. `current_password_wrong` comes back under
    "Senha atual", `password_too_short`, `_too_long`, `_too_simple` and `_breached` under "Nova senha", anything else above the form.
    An account without a password shows "Esta conta entra com Google. Ela não tem senha para alterar." and no form.
  - "Preferências" is the account menu's `PreferencesForm`, and both post to `savePreferences`: the cookie is set at
    once (no "Aplicar") and, signed in, the one changed value is stored with `PATCH /api/v1/account/preferences`
    (`storePreferences`); a failed store keeps the cookie and flashes an error toast.
  - At every sign-in (Google callback, username step, password sign-in, confirmation, recovery, password change)
    `setPreferenceCookies` writes the grant's `language` and `theme` into their cookies; an absent or null value, or one
    off the allowlist, leaves its cookie alone.
  - Signed out (no session cookie), any signed-in page goes through `/sign-in/return?next=<page>` (`signedOutPath`),
    which keeps a safe page in `__Host-gmshield-return` for an hour (clears it for `/` or an unsafe one) and answers 303
    to `/sign-in` with no notice, so signing in lands back on that page.
  - "Documentos" links to `/terms` and `/privacy`. Usage meters, export (8.6) and deletion (8.7) come with their
    stories.
  - The stand-in reads a password account with nothing chosen, answers a preference change with 204 and a password
    change with the example session; every stand-in grant carries no stored preference.
- **Change the email address (Story 8.4 part B, public contract 1.73.0).** The change takes effect only once a link
  mailed to the new address is confirmed:
  - On `/account`, the "E-mail" card (`ChangeEmailForm`): "Novo e-mail" (`email`), "Senha atual" (`current-password`)
    and "Enviar link", an outlined pill ("Salvar senha" stays the page's one solid pill). `changeEmailAction` posts
    `{email (trimmed), currentPassword (as typed), language}` to `POST /api/v1/account/email` (`requestEmailChange`).
    The 202 shows "Enviamos um link para o novo endereço. Ele vale por 24 horas." above the emptied form; the details
    card keeps the current address. `email_invalid` and `email_unchanged` come back under "Novo e-mail" as typed,
    `current_password_wrong` under "Senha atual", anything else above the form; `session.required` and
    `session.renewal_required` go the usual ways back to `/account`. An account linked to Google shows "Este endereço
    vem da sua conta Google e só muda por lá." and no form (the backend answers `email_managed_by_google`).
  - `/confirm-email?token=` checks the link without using it (`POST /api/v1/account/email/check`, `checkEmailChange`;
    mail scanners open links) and shows "Confirmar novo e-mail", the one solid pill (`ConfirmEmailForm`), which posts
    the token and the interface's language to `POST /api/v1/account/email/confirm` (`confirmEmailChange`), no session
    needed. Confirmed in a browser signed in: the toast "E-mail alterado.", the layout revalidated, `/account` (which
    renews the session under the new seal version). Signed out: `/sign-in?notice=email_changed`, where the sign-in screen says
    "E-mail alterado. Entre com o novo endereço." (only that value is ever shown). A malformed, unknown, expired, used
    or replaced link, or an address taken meanwhile (`email_change_invalid`), shows "Este link não vale mais" with
    "Voltar para a conta"; a backend away says why above the button (the backend may already have used the link up,
    so the user may need to ask for a new one).
  - `/confirm-email` is public, in `NO_RENEWAL_PATHS` (`/confirm` does not cover it) and refused by `safeReturnPath`.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.73.0. The stand-in answers a request with 202, a check and a confirmation
    with 204.
- **Slow down guessing and message abuse (Story 8.5, public contract 1.74.0).** The backend refuses too many failed
  sign-ins or current passwords, sign-ups or recovery requests with 429 `request.too_many_attempts`, and the requests
  that mail at its day total with 429 `request.mail_limit`, both with `params.retryAfterSeconds`:
  - Sign-in, sign-up, "Enviar de novo", recovery and the password and email forms on `/account` show it above the form,
    with what was typed kept and no field marked, as any other refusal (`errorText`): "Muitas tentativas. Tente de novo
    em 2 minutos." or "Não conseguimos enviar e-mails agora. Tente de novo em 3 horas." (`errors.codes.request.*`).
    `errorText` fills `{wait}` from `retryAfterSeconds` (`waitText`): whole minutes rounded up, at least one, and whole
    hours rounded up above 90 minutes, in the interface's language (`Intl.NumberFormat` units). A 429 without a usable
    wait shows the request category's text.
  - The visitor's address: `backend/client.ts` never forwards `x-client-address` (it is not on `FORWARDED_HEADERS`) and
    sets it itself, after the list, from the incoming header the setting `GMSHIELD_CLIENT_ADDRESS_HEADER` names, when
    that holds one literal IPv4 or IPv6 address (`clientAddressFrom`, Node's `isIP`). `server/accounts.ts` reads it
    from the request's headers; a call outside a request (the proxy) sends none. Unset, no address is sent.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.74.0. The stand-in answers a password sign-in whose login holds "muitas"
    with 429 `request.too_many_attempts`, `retryAfterSeconds` 120 and `Retry-After: 120`.
- **Download the original of a material (Story 8.6 part A, public contract 1.75.0).** A material's page shows
  "Baixar original" in its header, before "Excluir", when the material has an original (`Material.original`,
  `{format, sizeBytes}`, read with the material; null in a list row and before the first version's clean step). It is
  a plain link with `download` to `GET /api/v1/materials/{id}/original` (`MaterialOriginalLink`), so the browser saves
  the stream to disk under the backend's name; its accessible name adds the format and the size ("Baixar original
  (PDF, 134,2 MB)", `material.original.*`).
  - The relay (`server/backend/original-relay.ts`, route `app/api/v1/materials/[id]/original/route.ts`) is built like
    the export relay: a malformed id is `request.not_found` without reaching the backend; only the service credential,
    the session as `X-Session-Token` and a `traceparent` go out; the body streams back unbuffered with only its type
    (`application/pdf`, `text/plain;charset=utf-8`, `text/markdown;charset=utf-8`, else an octet stream), its length,
    an ASCII attachment `Content-Disposition`, `no-store` and `nosniff`. No `Range`. Lines `original.relayed`
    (`backendStatus`) and `original.backend_unreachable` name no file.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.75.0 (1.76.0 from part B). The stand-in's book has a PDF original, and `.../original` answers a
    one-page PDF named "Livro do Jogador.pdf".
  - Deploy order: the backend (public contract 1.75.0) first, then the frontend: its minimum contract is 1.75.0, so its
    health check reports unhealthy against a 1.74.0 backend.
- **Export my data (Story 8.6 part B, public contract 1.76.0).** `/account` has an "Exportar dados" card between the
  password and the preferences (`DataExportCard`), reading `GET /api/v1/account/export` (`server/data-export.ts`; a 404
  is "no export").
  - With no export it offers "Preparar exportação"; while one is `preparing` it says so and the page refreshes itself
    every 5 s (`ExportRefresher`, as `MaterialRefresher`) until it is ready or has failed; `ready`, it offers "Baixar
    exportação" (a plain link with `download` to the relay route; its accessible name adds "ZIP" and the size) and until
    when it is kept (`LocalTime`: UTC from the server, the reader's own time once the page runs); `failed`, it says so
    and offers "Tentar de novo". "Preparar exportação" and "Tentar de novo" post a plain form to
    `requestExportAction` (`POST /api/v1/account/export` with the interface's language, then `revalidatePath`, a
    toast, and back to `/account`), so they work without JavaScript; only the self-refresh needs it. An ended session
    goes through `/sign-in/ended`, a risen seal version through `/session/renew`.
  - Under it, "Originais dos materiais" lists the materials in states `ready` and `needs_review` (`GET
    /api/v1/materials`, paged with `listPage` on its own `?originals=` field): a list row carries no `original`, but
    ingestion stores the cleaned original before review, so they always have one. Each row links "Baixar original" to
    part A's route with `download`. The originals are never in the archive.
  - The relay (`server/backend/data-export-relay.ts`, route `app/api/v1/account/exports/[id]/file/route.ts`) is built
    like part A's: a malformed id is `request.not_found` without reaching the backend; only the service credential,
    the session as `X-Session-Token` and a `traceparent` go out; the archive streams back unbuffered as
    `application/zip` (any other type as an octet stream) with its length, an ASCII attachment `Content-Disposition`,
    `no-store` and `nosniff`. One complete download removes the export in the backend: a second is "not found". Lines
    `export_file.relayed` (`backendStatus`) and `export_file.backend_unreachable` name no file.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.76.0 (1.77.0 from Story 8.7 part B). The stand-in's export is ready (`POST` answers it preparing) and its
    file is a small ZIP named "gmshield-export-2026-12-01.zip". The demo backend (`docs/tools/frontend-demo-backend.mjs`)
    takes `DEMO_EXPORT=preparing|ready|failed`.
  - Deploy order: the backend (public contract 1.76.0) first, then the frontend.
- **Delete my account (Story 8.7 part B, public contract 1.77.0).** `/account` ends with an "Excluir conta" card, the last
  before the documents (`AccountDeleteCard`, shown only when the account was read). It says the account and everything
  in it go for good within 24 hours, with no undo, and that the user signs in again first.
  - Its outlined danger pill posts a plain form to `startAccountDeletionAction`: the backend session ends (`DELETE
    /api/v1/session`, whatever it answers), the session cookie expires, the return cookie holds
    `/account?delete=confirm` for 10 minutes (the backend's freshness window), and the sign-in screen opens with
    `?signIn=session.reauthentication_required`, an informational notice ("Entre de novo para excluir sua conta.";
    `Notice` gained the `info` status). Password and Google sign-in then land back on `/account?delete=confirm`. The
    card also points to the export above, to keep a copy first.
  - There, and only there, the page reads the counts (`GET /api/v1/account/deletion`, `accountDeletionCounts`) and
    `AccountDeleteDialog` opens at once: "Excluir conta?", each non-zero count with its plural (`Intl.NumberFormat`, `Intl.ListFormat`),
    "nothing yet" wording when all are zero, wording without numbers when the counts fail. "Cancelar" or Esc closes it
    and replaces the address with `/account`. A signed-out, ended or renewed visit to `/account?delete=confirm` comes
    back to it.
  - Its filled danger "Excluir conta" runs `deleteAccountAction` (`DELETE /api/v1/account`). 204: the session and
    return cookies expire and the sign-in screen says "Conta excluída." as a success notice
    (`?signIn=account.deleted`; a signed-out screen has no toasts). 403 `session.reauthentication_required`: an alert
    in the dialog with "Entrar de novo" (the same re-sign-in action), the confirmation no longer pressable.
    `session.required` goes to `/sign-in/ended` and `session.renewal_required` to `/session/renew`, both back to
    the confirmation; any other refusal is an alert from `errorText`.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.77.0 (1.78.0 from Story 9.1). The stand-in's deletion counts are 1 system, 2 campaigns, no material,
    1 artifact, 3 conversations and 5 rolls, and `DELETE /api/v1/account` answers 204. The demo backend takes
    `DEMO_DELETE=fresh|stale` (204 or 403).
  - Deploy order: worker, then the backend (public contract 1.77.0), then the frontend.
- **Administration: the audit log (Story 9.1, public contract 1.78.0).** Only when `GET /api/v1/me` says
  `administrator`, the account menu links to "Administração" (`/administration`, which redirects to
  `/administration/accounts` from Story 9.5). Anyone else gets the not-found page on both, and no page title.
  - Each row of the paged list (newest first) says what happened in words, when (with the year), who did it and which
    account it concerns. An action without words shows its code; a deleted account is "Conta excluída". With no actor,
    who is "Instalação" for the first administrator's entry, "Não registrado" for something a user did before actors
    were kept, and "Sistema" for the rest. There is no edit or delete control.
  - The filters (the action, and the username of the account concerned) are a GET form, kept in the address and in the
    page links. Filters that match nothing say so and offer "Limpar filtros".
  - `/account` names the tier `allowlisted` ("Lista de permissão" / "Allowlisted").
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.78.0. The stand-in's account is ordinary and its log holds two entries; the
    demo backend's account is an administrator unless `DEMO_ORDINARY=1`.
  - Deploy order: the backend (public contract 1.78.0) first, then the frontend.
  - **Only with Google (security report F15, public contract 1.91.0).** The backend says `administrator` only in a
    session signed in with Google. For an administrator in a password session it says `administrationNeedsGoogle`
    instead, and the account menu shows, where the link would be, "Para administrar, entre com o Google." / "To
    administer, sign in with Google." (`shell.administrationNeedsGoogle`). The second factor is the two-step setting of
    the administrator's Google account, which neither the backend nor the frontend can see; passkeys or TOTP remain the
    proper fix. An administrator's address does not change: the Account page's "Enviar link" answers
    `request.account_allowlisted` with its own words (`account.emailAdministrator`: take the account off the allowlist
    first). `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.91.0; the stand-in's account is ordinary in every session. Deploy
    order: the backend first, then the frontend. Rolling back: the frontend first, then the backend (this frontend
    requires 1.91.0). A session the earlier backend renews loses its sign-in method, so after rolling forward again
    administrators sign in again with Google.
- **Administration: the accounts and the server (Story 9.5, public contract 1.81.0).** "Administração" has three tabs:
  Contas (`/administration/accounts`, where it opens), Servidor (`/administration/server`) and Registro de auditoria.
  Anyone but an administrator gets the not-found page.
  - Contas is a `DataTable`, one column per value, newest account first. The filters (exact username, tier, state) are a
    GET form, kept in the address with the page. A row whose seal failed is "Conta ilegível"; one being deleted is "Sem
    nome de usuário". No activity yet is "—". Costs have two decimals, and "< US$ 0,01" for less than a cent.
  - `DataTable` scrolls sideways in its own frame when the page is narrow. The rows a page holds and the spacing are kept
    under `accounts` in the view cookie.
  - Servidor shows the jobs, the disk, the memory and the AI spending of the month. A disk or memory that could not be
    read says so in its own card.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.81.0 (1.82.0 from Story 9.6).
  - Deploy order: the backend (public contract 1.81.0) first, then the frontend.
- **Administration: managing the allowlist (Story 9.6, public contract 1.82.0).** The last column of Contas has one
  action: "Adicionar à lista de permissão" for an active ordinary account, "Remover da lista de permissão" for an
  allowlisted one that is not being deleted, and nothing for any other row.
  - `AllowlistAction` asks for confirmation, then posts to `changeAllowlistAction`. Done, a toast says so and the list is
    read again in place, filters and page kept. A refusal is an alert under the button, never a code.
  - Removing oneself goes to the home page with the toast. The action renews the session itself: Next.js follows an
    action's redirect on the server, so one to `/session/renew` would renew there and the browser would never get the
    new cookie. It does the same for `session.renewal_required`, then comes back to the list.
  - The audit log has words for `account.allowlist_removed`.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.82.0 (1.83.0 from Story 9.7). The demo backend (`docs/tools/frontend-demo-backend.mjs` in the
    workspace beside this clone, not `stand-in-backend/` here) changes its accounts, renews who removed themselves,
    and refuses as the backend does.
  - Deploy order: the backend (public contract 1.82.0) first, then the frontend.
- **Administration: blocking, unblocking and deleting an account (Story 9.7, public contract 1.83.0).** The last column of
  Contas is one pill, "Ações", with what applies to the account; none applies, no pill. An ordinary account: the allowlist
  and "Bloquear" (active), "Desbloquear" (blocked), "Excluir conta" (not while being deleted). An allowlisted one:
  "Remover da lista de permissão", and "Desbloquear" when blocked.
  - `AccountActions` (was `AllowlistAction`) posts to `changeAccountAction` (was `changeAllowlistAction`). Its menu is a
    popover in the top layer, placed by script, because the table's frame scrolls and would cut it.
  - A deletion refused for an old sign-in says so in the row, with "Entrar de novo". `signInAgainFor`
    (`src/app/sign-in/again.ts`, shared with `/account`) comes back to the list with its filters and page.
  - `request.last_administrator` also shows in the dialog of `/account`. The audit log has words for `account.blocked` and
    `account.unblocked`.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.83.0 (1.84.0 from Story 9.8). Deploy order: the backend first, then the frontend.
- **Administration: automatic blocks (Story 9.8, public contract 1.84.0).** An account blocked by itself for 24 hours reads
  "bloqueada (automático)" in Contas, and "Ações" starts with "Ver bloqueio".
  - The dialog (`BlockDetails`) has the reason, the start, the end, the time left when it opened and the last events. It
    offers "Desbloquear" and "Manter bloqueada" (`keep`), through `changeAccountAction`. After a keep the row says plain
    "Bloqueada", with no "Ver bloqueio".
  - The audit log says why, until when and the last events (`blockText`; `ItemList` rows take `moments`).
  - A sign-in refused with `params.until` (password or Google) goes to `/sign-in?signIn=request.account_blocked&until=<instant>`,
    and `BlockedNotice` says it in the visitor's time zone. Anything but an instant is dropped (`blockedUntil`).
  - The stand-in refuses a login holding "automatica" that way. `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.84.0 (1.85.0 from Story 9.9). Deploy order:
    the backend first, then the frontend.
- **Administration: the limits (Story 9.9, public contract 1.85.0).** The tab Limites (`/administration/limits`) has three
  cards, each with its own "Salvar": the limits of ordinary accounts, the automatic blocks and the AI spending ceiling.
  - `src/setting-values.ts` turns the backend's units (bytes, seconds, cents) into the fields' (MB, minutes, dollars) and
    back, in the language's way of writing numbers. Sizes are typed in whole MB.
  - `SettingsForm` sends only the fields someone typed in, each with the version it was read at. A field left alone shows
    the newest value known, so saving one never takes back what another administrator changed.
  - A conflict keeps what was typed and says the value now in force; the next save is over it. A refused value says why
    beside its field.
  - The audit log says which setting changed, from what to what, with units.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.85.0 (1.86.0 from Story 9.10). Deploy order: the backend first, then the frontend.
- **The AI spending ceiling (Story 9.10, public contract 1.86.0).** Only administrators see amounts.
  - **Notice:** while the ceiling is reached, `SpendingNotice` says so at the top of every signed-in screen, for every
    account, with the time it ends in Brasília time. The layout gives the first reading. The component reads again, through
    the relay `GET /api/v1/spending`, on each change of page and when the tab becomes visible. A save in Limites renders the
    layout again. A failed reading shows no notice. Closed, it stays closed until the next full load.
  - **Warning:** from 80% of the ceiling every Administration tab says the cost and the ceiling under the tabs
    (`administration/spending.ts`). When it cannot be read the tab shows without it.
  - **Server tab:** the spending card has this month's cost and the ceiling. With a ceiling, it also has the percent used
    (cut, so 99.9% reads 99%) and the level in words.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.86.0 (1.87.0 from Story 10.2). Deploy order: the backend first, then the frontend.
- **The terms of use and the privacy notice (Story 10.2, public contract 1.87.0).** `/terms` and `/privacy` show the
  published texts in both languages, with their date and the contact address (`contactEmail()`), to anyone.
  - The texts are `legal.terms.sections` and `legal.privacy.sections`; `{contact}` becomes a `mailto:` link.
  - Both share one version, `TERMS_VERSION` in `src/terms.ts`. A change of either text is a new date, there and in the
    backend (`SignIn.TERMS_VERSION`). A test fails when it differs from the one in `contracts/public.json`.
  - Sign-up and the username step send the version they showed. `request.terms_outdated` comes back under the box, with the
    box empty, the rest kept, and the current version to accept next.
  - An account on an older version (`Me.termsAccepted` false) is sent by the signed-in layout to `/accept-terms?next=`,
    and goes on to `next` after accepting. There it can also sign out, read the texts or open `/account`, which then shows
    in `AccountOnly`, with none of the app's navigation. A page already open is asked at its next full load.
  - An unsafe `next` becomes `/questions`. No session, an ended one or one to renew comes back to the question.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.87.0 (1.88.0 from Story 10.3). Deploy order of this story: the backend first,
    then the frontend.
  - A later release that only changes the texts ships the frontend first, then the backend, and does not raise
    `MINIMUM_BACKEND_CONTRACT_VERSION`. The other order would send every account to `/accept-terms` with an old date the
    backend refuses. Until the backend follows, only new sign-ups (and accounts still on an even older version) are refused.
  - Versions: `2026-12-03` (Story 10.2), then `2026-12-11` (launch task L10: the privacy notice names Cloudflare, which
    carries the site's traffic and keeps the backup copies held outside the server, encrypted). Contract unchanged (1.94.0).
- **Security-incident notices (Story 10.3, public contract 1.88.0).** An administrator publishes a notice in pt-BR and en;
  every signed-in account sees it until it is withdrawn.
  - **Line:** `IncidentNotice` is the first line of the main column, above the other notices, and also in `AccountOnly`.
    It is one `warning` line, in the interface's language, that cannot be closed. The text is plain text after the words
    "Incidente de segurança:", never markup or a link, and a long word wraps. As `SpendingNotice`, the layout gives the
    first reading (`src/server/incident-notice.ts`); the component reads again through the relay
    `GET /api/v1/incident-notice` on each change of page and when the tab becomes visible. A failed or malformed re-read
    keeps the line as it was (only an answer replaces it, null included); a failed read by the layout shows no line.
  - **Administration tab "Aviso de incidente"** (`administration/incident`): with no notice shown, the form (two text
    areas, "Também enviar por e-mail", "Publicar") and the last notice withdrawn, with "Parado depois de N de M" when its
    mailing was stopped. With one shown: its texts, its mailing's state (sending, waiting with "Retoma a partir de" (the earliest time it goes on), finished,
    stopped), sent, failed and total, and "Enviar por e-mail" (when never mailed) and "Retirar", each through
    `ConfirmationDialog`. Progress is read when the page opens.
  - The Server Actions refuse an empty text, one over 500 characters (counted as code points, as the backend does) and a
    line break or other control character beside its field, before calling the backend; Enter adds no line break.
    `request.notice_published` and `request.notice_not_sendable` come back as text and read the page again.
  - The audit log names `incident.published`, `incident.mail_started`, `incident.mail_finished` (the system's) and
    `incident.withdrawn`.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.88.0, and a test fails when `contracts/public.json` says another version.
    Deploy order: the backend first, then the frontend.
- **The landing page (Story 10.1).** `/` is public and looks the same in every theme. The sign-in screen moved, unchanged,
  to `/sign-in`.
  - Without a session cookie the backend is not asked, so the page shows even when it is down. With one, `GET /api/v1/me`
    decides: a live session gets "Abrir o GMshield" and "Começar" to `/questions`; `session.renewal_required` renews and
    comes back; any other answer shows the page as signed out, with no notice. The proxy does not redirect an ended
    session on `/`, and the language choice there does not either.
  - An old `/?signIn=…` or `/?notice=…` goes to `/sign-in` with the same query.
  - A finished sign-in with nowhere to come back to lands on `/questions` (`signedInPath`).
  - No link is prefetched: reading a signed-in page ahead while signed out would set the return cookie.
  - The colours are the `--color-landing-*` roles, the same in every theme; `.page` in `landing.module.css` maps the
    other roles to them, so the pills, the logo and the focus ring follow.
  - On a phone the five links are a row under the pill. The list is written twice and CSS shows one, so the Tab key
    follows the order on the screen.
  - The texts are in `landing.*`, in pt-BR and en; the contact address is `contactEmail()`.
  - **Landing refactor (2026-12-10).** The illustrated hero stays; the page under it says what GMshield does now, drawn
    like the application (quiet edges, cards, a quieter text for paragraphs, the accent for small marks only).
    - The parts, in order: the hero (motto, title, a lead, "Começar" and the link "Ver como funciona"); `#features`
      (answers with their sources, with an example of an answer); `#assistants` (six cards: the five creation
      assistants, with the sidebar's icons, and what a saved draft becomes); `#how-it-works` (three steps); what stays
      the GM's own; a closing invitation between the two line drawings; `#about` and `#contact`; the footer.
    - The navigation's five links all lead to a part of the page: "O que faz", "Assistentes", "Como funciona", "Sobre",
      "Contato". "Início" and "Minhas Campanhas" left, so a visitor's page has no link into the signed-in application.
    - The example of an answer is a `figure` of text only (`landing.preview.*`, captioned "Exemplo ilustrativo"):
      nothing in it takes the pointer or the Tab key.
    - One solid button, the navigation's. The closing invitation repeats it as a default pill: "Criar Conta", or
      "Abrir o GMshield" without the sentence about creating an account when signed in.
    - New roles, the same in every theme: `--color-landing-text-muted`, `--color-landing-border` and
      `--color-landing-panel`. `.page` maps `--color-text-muted` and `--color-border` to them. `test/contrast.test.ts`
      measures the text, the quieter text and the accent on the page, on a card and on the glass.
    - A link to a part of the page stops 48px under the top edge (`scroll-margin-top`) and slides there unless motion
      is reduced.
- **Loot and encounters that fit the party (Story 7.3, public contract 1.63.0).** A draft turn whose party was not set
  when it was asked (`StoredTurn.partySet` false, read from the party frozen with it; a turn from before 7.1 reads
  false) shows, under the finished draft, "O grupo desta campanha não está definido, então saques e encontros não são
  ajustados a ele." with the link "Abrir visão geral" to `/campaigns/{id}?tab=overview`
  (`conversation.partyMissing.*`, the silent offer's layout). A question never shows it. A draft asked on the page takes
  the campaign's party as the page read it (`partySet` prop, from `campaignRecordTypes`' campaign read; unread counts as
  set, so no notice). The fit itself is the worker's: the draft ends with its "Base do ajuste" section.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.63.0. The stand-in's stored turns are asked without a party
    (`partySet: false`).
- **The item encyclopedia (Story 7.2, public contract 1.62.0).** A campaign's page gets a last tab, "Enciclopédia de
  itens" (`?tab=items`, `ItemsTab` in `campaigns/[id]/page.tsx`): one alphabetical, paged list (`itemsPage` over
  `listCampaignItems`, `GET /api/v1/campaigns/{id}/items`) of the item records of the campaign's scope and its item
  artifacts, own and shared in, in the order the backend gives.
  - The name filter is a bordered search field with "Filtrar" in the list's toolbar: a `next/form` GET form to the
    page, so `q` stays in the address and every page link keeps it (trimmed, at most 200 code points). The list's view
    is the `items` entry of the view cookie, with "Exibição" and the pager.
  - A row (`itemRow`, `campaigns/rows.ts`) shows the name with a tier pill before it: `ListRow.tier`, drawn by
    `ItemList` with `TierLabel`, which reads `custom` ("Personalizado" / "Custom", `shell.scope.custom`; `LabelTier`
    and `CUSTOM_TIER` in `client/conversation.ts`, never a turn's tier). A record's detail is "{material}, p. {page}";
    an artifact's "por {username}" (the session's GM, `requestAccount`), then "Substitui {name}" when it overrides a
    record (that record is not listed by itself) and "Compartilhado de {A}" when shared in.
  - A campaign with no item says so in one sentence naming the scope searched (the tiers that are on, from
    `getCampaignScope`) with "Novo artefato" (`?type=item&from=items`); a filter with no match names the scope too,
    with "Limpar filtro".
  - A record row opens the new campaign record page, `/campaigns/{id}/records/{recordId}?from=items`
    (`getCampaignRecord` with the address's campaign; fields, related artifacts and references on the scope's ground;
    read-only), whose way back is the tab, or the artifact that opened it (`?artifact=`). An artifact row opens the
    artifact's page with `from=items` (`fromOf`/`artifactBack` take `items`), whose way back, delete and "Versões"
    links lead back to the tab. `ArtifactOverride`'s link now opens the campaign record page, leading back to the
    artifact.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.62.0. The stand-in answers one system record and the stand-in artifact;
    the demo backend lists each campaign's items from its records and artifacts, with `q` and paging.
- **The scope panel (2026-12-07, public contract 1.92.0).** The context bar's scope summary opens a modal dialog
  (`ScopePopover`, `showModal()`, Tab kept inside, focus on the first switch and back to the opener on close; the
  Conversation's "Abrir o escopo" offer still opens it through `ScopePopoverProvider`). The campaign page's scope tab
  shows the same panel (`ScopeControls`) inline. At the top, a sentence says what the next answer will use
  (`scopeSentence`), with a warning when every tier and model knowledge are off. Each tier is a section: switch, info
  tooltip (`InfoTip`: `role="tooltip"` through `aria-describedby`, on hover and focus, Esc hides it), description, "X
  de Y ligados"; while on, a bordered filter field, "Ligar todos"/"Desligar todos" (on what the filter found, when one
  is typed) and the materials ten a page (`pageOf`, `Pager compact`), each with its date added and its place
  (`addedAt`, `place`). Model knowledge has its section, with the model tier label as an example. Presses change a
  draft: the bar counts the unsaved changes, "Salvar" sends the full settings once on the version read (stale: the
  current settings with the danger line; another refusal keeps the draft). In the dialog "Cancelar" discards and
  closes; Esc with unsaved changes asks once, Esc again discards. The dialog's body is its one scroll area.
  - `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.92.0.
- **Text.** `translator(language)` gives `t(path, params)`, with `{name}` placeholders.
  `errorText(problem, language)` turns a problem detail into text: the code's text, else its
  category's (`request`, `server`, `integrity`, `session`, `service`, `upload`, `ingestion`, `page`, `material`,
  `scope`, `conversation`, `ontology`, `record`), else the generic `server` text; a code is never
  shown. `notFoundFor(problem)` (`src/app/not-found.tsx`) renders "Não encontrado." for
  `request.not_found` and for any 403, so another owner's item looks like a missing one.

## Design tokens and themes

`src/app/styles/tokens.css` turns DESIGN.md into CSS custom properties. Primitives keep the
sampled values under DESIGN.md's names (`--dark-canvas`, `--light-accent`, ...). Each theme maps
them to the same roles under `:root[data-theme='illustrated' | 'dark' | 'light']`:
`--color-canvas`, `--color-surface`, `--color-text`, `--color-text-muted`, `--color-accent`, the
status colours, the pill roles (`--color-control`, `--color-control-border`, `--color-solid`,
`--color-on-solid`), `--color-scrim`, `--color-dim` and more. Beside them: `--font-<role>-size`,
`-weight` and `-line-height`, `--space-*` (with `--space-touch-target: 44px`), `--radius-*`,
`--width-*` and `--motion-slide` (0ms under `prefers-reduced-motion`).

The usability pass (2026-11-21) added roles and changed a few values, in every theme:
`--color-border` (a quiet separator; the full-contrast `--color-rule` no longer divides lists),
`--color-field-border` and `--color-control-border` (the edge of a field and of a pill, an opaque
colour in every theme), `--color-popover` (the opaque surface of a menu, a toast and a dialog),
`--color-hover` and `--color-pressed` (overlays), and `--color-danger-soft`, `-warning-soft` and
`-success-soft` (the tint behind a state pill and a notice). `--color-surface-active` is now
clearly lighter or darker than the surface it sits on. New sizes: `--font-page-title-*` (28px),
`--font-section-*` (18px), `--radius-field` (12px), `--width-prose`, `--width-form`,
`--width-toast`, `--height-bar` and `--motion-fade`; `--width-sidebar` is 296px and
`--font-nav-size` 16px.

- Components use roles only, from CSS files (global CSS and CSS Modules): the CSP blocks `style`
  attributes. No hex value or primitive appears outside `tokens.css`.
- No shadows, and the accent is never a fill: it draws the focus ring
  (`:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px }`) and marks.
- Every control has a hit area of at least 44px.
- The illustrated theme draws a uniform scrim over the backdrop, with glass surfaces that blur
  where the browser supports `backdrop-filter` (and are more opaque where it does not). The
  scrim's strength is set by the brightest pixel of the whole backdrop, so text keeps 4.5:1 at
  every width and crop.
- `test/contrast.test.ts` parses `tokens.css` and checks every text pair, the status colours on
  the surface and the pill pairs at 4.5:1 or better in each theme, and, with sharp, the brightest
  backdrop pixel under the scrim and under the glass. It also checks that the stylesheets keep
  the rules above. From the usability pass it also checks text on the popover, on the hover and
  pressed overlays and on the status tints, each status colour on the canvas and the popover, and
  the edge of a field and of a pill at 3:1 (WCAG 1.4.11) against the canvas, a panel, the popover
  and the field's own fill. That check raised `--illustrated-danger` from `#FF8A80` to `#FF9087`:
  danger text on the bare canvas was 4.41:1 over the backdrop's brightest pixel.
- The backdrop, `src/app/assets/backdrop.webp` (1280x720 pixel art, drawn without smoothing), was
  supplied by Dalton on 2026-11-16: a generated image with no third-party licence. Its brightest
  pixel is near white (`#FFFEE0`), so the scrim is `--illustrated-scrim` at 78% (Story 2.5, up
  from 72%): accent text on the canvas, such as a citation superscript, keeps 4.82:1 over that pixel
  (it was 3.85:1), and the text and the secondary text keep more than before.
- DM Sans is bundled from `@fontsource-variable/dm-sans` into `/_next/static`; nothing loads from
  another host.

## Backend types

The request and response types come from `contracts/public.json`, generated by
`openapi-typescript` into `src/server/backend/generated/public.d.ts` on every `build`, `test` and
`typecheck` (`npm run generate:types`). They are never edited or written by hand, and are not
committed. `openapi-fetch` is the typed client.

`openapi-typescript` needs the TypeScript compiler API, which TypeScript 7 does not have. The
script runs it with `scripts/use-typescript6.mjs`, which resolves `typescript` to the TypeScript 6
companion `@typescript/typescript6` for that process only; ESLint's TypeScript parser runs the same
way (`npm run lint`). The project itself compiles with TypeScript 7. `package.json` overrides
openapi-typescript's `typescript` peer range (`^5.x`) so that npm accepts the install.

### Refresh `contracts/public.json`

The file is a copy of `GMshield-backend/openapi/public.json`. When the backend's public contract
changes:

```sh
cp ../GMshield-backend/openapi/public.json contracts/public.json
npm test && npm run build
```

When the frontend needs something the new version added, raise `MINIMUM_BACKEND_CONTRACT_VERSION`
in `src/server/contract.ts` in the same change.

Deploy order for public contract 1.1.0 (Story 1.9): first fill `GMSHIELD_GOOGLE_CLIENT_ID` and
`GMSHIELD_GOOGLE_CLIENT_SECRET` in `~/gmshield-ci/secrets/backend.env`, then deploy the backend (it
refuses to start without them), then the frontend (its health check fails against a 1.0.0 backend).

Deploy order for public contract 1.2.0 (Story 1.10): first run GMshield-pipeline's
`deploy/data-credentials.sh`, which writes the same `GMSHIELD_FRONTEND_CREDENTIAL` into `backend.env`
and `frontend.env`, then deploy the backend (it refuses to start without the credential, and refuses
every `/api/v1` call of an older frontend), then the frontend (its health check fails against a 1.1.0
backend).

Deploy order for public contract 1.3.0 (Story 1.11): the backend first (its migration `V4__library.sql`
adds the library tables), then the frontend (its health check fails against a 1.2.0 backend).

Deploy order for public contract 1.4.0 (Story 1.13): the backend first (its migration `V6__materials.sql`
adds the materials tables, and it answers the upload routes), then the frontend (its health check fails
against a 1.3.0 backend).

Deploy order for public contract 1.5.0 (Story 1.14): the backend first (its migration `V7__material_details.sql`
adds the material details and `material_system`, and it answers the materials routes), then the frontend (its
health check fails against a 1.4.0 backend).

From public contract 1.22.0 back to 1.7.0, the entries below go newest first.

Deploy order for public contract 1.22.0 (numbered pages): the backend first (no migration; its three lists answer
`total` and take `offset`), then the frontend (its health check fails against a 1.21.0 backend, and its paged lists ask
for one page each). The worker does not change. A rollback goes the other way.

Deploy order for public contract 1.24.0 (Story 3.4, part B): the backend first (its migration
`V26__material_deletion.sql`, `Material.superseded`, `GET /api/v1/materials/{id}/deletion` and the two deletes), then the
frontend (its health check fails against a 1.23.0 backend, and the material page offers "Excluir" and "Versões
anteriores"). The worker does not change. A rollback goes the other way.

Deploy order for public contract 1.23.0 (Story 3.4, part A): the backend first (a material's replacement through tus
`material` or `ImageSetRequest.material`, the reprocess of a `ready` material, the current version and `serving`; no
migration), then the frontend (its health check fails against a 1.22.0 backend, and the material page offers
"Substituir" and "Reprocessar" and reads `serving`). The worker does not change. A rollback goes the other way, but a
backend rollback below 1.23.0 is not safe once a replacement exists: a 1.22 backend reads a discarded newest
replacement as the material's state, and its refused-format path deletes the whole material, the serving version
included. Nothing guards against it in code (see the backend README).

Deploy order for public contract 1.21.0 (Story 3.3): the backend first (its migration `V25__material_belonging.sql`,
the material's `version`, `size` and `belonging`, and `PATCH /api/v1/materials/{id}`), then the frontend (its health
check fails against a 1.20.0 backend, and "Meus Arquivos", the material page and the guided upload read the new
fields). The worker does not change. A rollback goes the other way.

Deploy order for public contract 1.20.0 (Story 3.2, part B): the backend first (its migration
`V24__campaign_deletion.sql` and the campaign deletion routes), then the frontend (its health check fails against a
1.19.0 backend, and a campaign's page reads the deletion counts). The worker does not change. A rollback goes the other
way.

Deploy order for public contract 1.19.0 (Story 3.2, part A): the backend first (its migration
`V23__campaign_management.sql` and the campaign routes), then the frontend (its health check fails against a 1.18.0
backend, and Minhas Mesas, the campaign pages and the switcher read the new routes). The worker does not change. A
rollback goes the other way.

Deploy order for public contract 1.18.0 (Story 3.1, part B): the backend first (its migration
`V22__system_deletion.sql` and the deletion routes), then the frontend (its health check fails against a 1.17.0
backend, and a system's page reads the deletion counts). The worker does not change. A rollback goes the other way.

Deploy order for public contract 1.17.0 (Story 3.1, part A): the backend first (its migration
`V21__system_details.sql` and the systems routes), then the frontend (its health check fails against a 1.16.0 backend,
and `/systems` reads the new routes). The worker does not change. A rollback goes the other way.

Deploy order for public contract 1.16.0 (indexing at worker start): the backend first (`indexingFailed` on the
current conversation, the recipe route of internal contract 1.12.0, migration `V20__index_change_retries.sql`), then
the frontend (its health check fails against a 1.15.0 backend), then the worker (it states its recipe at every check of
a backend at 1.12.0 or later). The worker and the frontend do not depend on each other here. A rollback goes the other
way.

Deploy order for public contract 1.15.0 (the indexing notice): the backend first (`indexing` on the current
conversation, no migration), then the frontend (its health check fails against a 1.14.0 backend). The worker does not
change. A rollback goes the other way.

Deploy order for public contract 1.14.0 (Story 2.7): the backend first (the reference page and picture routes, no
migration), then the frontend (its health check fails against a 1.13.0 backend). The worker does not change. A
rollback goes the other way.

Deploy order for public contract 1.13.0 (Story 2.6): the backend first (its migration `V19__answer_stop.sql`, the
stop route and `stopped` on `done`), then the worker (internal contract 1.11.0: it obeys the stop and reports an
estimated usage), then the frontend (its health check fails against a 1.12.0 backend). A rollback goes the other way.

Deploy order for public contract 1.12.0 (Story 2.5): the backend first (its migration `V18__turn_references.sql`
and the references on `done`), then the frontend (its health check fails against a 1.11.0 backend). The worker does
not change. A rollback goes the other way: the frontend first, back to the 2.4 release, then the backend.

Deploy order for public contract 1.11.0 (Story 2.4): the backend first (its migration `V17__conversations.sql`, the
conversation routes and the turn event stream), then the worker (internal contract 1.10.0: it answers
`question.answer`), then the frontend (its health check fails against a 1.10.0 backend, and `/questions` reads the
new routes).

Deploy order for public contract 1.10.0 (Story 1.21): the backend first (its migration `V14__image_sets.sql`, the
image set routes and a material's `imageSet`), then the frontend (its health check fails against a 1.9.0 backend, and
the guided upload creates image sets). The worker of the same story (internal contract 1.6.0, pipeline "6") reads the
sets' images.

Deploy order for public contract 1.9.0 (Story 1.20): the backend first (its migration `V13__version_removal.sql`, the
`actions` of a material, the report and the action routes), then the frontend (its health check fails against a 1.8.0
backend, and its material page reads `actions` and the report).

Deploy order for public contract 1.8.0 (Story 1.19): the backend first (its migration `V12__page_views.sql`, and the
page routes), then the frontend (its health check fails against a 1.7.0 backend, and its page route reads the new
routes).

Deploy order for public contract 1.7.0 (Story 1.17): the backend first (a material's `pages` gains the counts by
layer, `text` and `image`, and by outcome, `readDirectly`, `readByOcr` and `unreadable`; no migration), then the
frontend (its health check fails against a 1.6.0 backend, and its tray and material page read the new counts).

## Settings

Read from the environment and checked when the server starts. A refused start writes one log line
that names the settings, never a value, and exits with status 78.
[`.env.example`](.env.example) lists them with an empty secret, for a start by hand (copied to the
git-ignored `.env.local`).

| Setting | Meaning |
|---|---|
| `GMSHIELD_BACKEND_URL` | the backend's address, `http` or `https` (required outside test mode). An `https` address (L9 part A; production: `https://gmshield-backend:8443`) is verified by Node, chain and host name; the private authority's certificate reaches Node through `NODE_EXTRA_CA_CERTS`, below |
| `NODE_EXTRA_CA_CERTS` | Node's own setting, read once at start: the file of the private authority's certificate, `/run/gmshield/certs/ca.crt`, set by the pipeline contract. Without it an `https` backend is not trusted: every call fails and `/api/health` answers 503 (`health.backend_unreachable` with the certificate error's code) |
| `GMSHIELD_FRONTEND_CREDENTIAL` | the service credential sent as `Authorization: Bearer` on every backend call (required outside test mode, secret): 32 to 512 characters of `A-Z a-z 0-9 . _ ~ + / = -`, the same value as the backend's, written by GMshield-pipeline's `deploy/data-credentials.sh` into `frontend.env` |
| `GMSHIELD_MODE` | unset, or `test` |
| `GMSHIELD_CONTACT_EMAIL` | optional, any mode: the address a blocked account is told to write to (Story 8.2), one plain address (`A-Z a-z 0-9 . _ + -`, "@", a dotted domain); `resenhasecretarpg@gmail.com` when unset |
| `GMSHIELD_ALLOWED_HOSTS` | optional, any mode (security report F13): the comma-separated `host[:port]` values the frontend answers, compared case-insensitively and exactly with the request's `Host` (the port counts: `localhost:3000` does not allow `localhost:3001`). Outside test mode any other `Host` gets 421 `request.misdirected`; test mode ignores it. A malformed entry (empty, a space, a scheme, a path, a port outside 1 to 65535 or with a leading zero) refuses the start. Unset (the default) answers every host. Production sets it (LAUNCH-READINESS D4 step 4, in `.gmshield/pipeline.toml` `[deploy] env`, since 2026-12-11): `gmshield.app,gmshield-frontend:3000,localhost:3000`, which keeps the deploy probe, the monitor, passive ZAP and Dalton's tunnel working. The first entry becomes `security.txt`'s `Canonical` when it is a dotted name without a port, so it must be the public host |
| `GMSHIELD_CLIENT_ADDRESS_HEADER` | optional, any mode (Story 8.5): the name of the incoming header that holds the visitor's IP address as a trusted proxy in front of the frontend sets it, such as `cf-connecting-ip` once the Cloudflare tunnel ships; read in lower case, letters, digits and "-", never a header the frontend forwards or sets (`x-client-address`, `authorization`, `cookie`, `host`...). A literal IP in it goes to the backend as `x-client-address`. Unset (the default) sends no address, and the backend's per-address limits stay off; only set it where every request passes that proxy, or a browser could choose its own address |

`GMSHIELD_MODE=test` is set only by the pipeline, never in `.gmshield/pipeline.toml`. It needs no
secret: the service credential is the fixed, public `gmshield-test-mode-frontend-credential-not-a-secret`,
the same as the backend's test mode, and a `GMSHIELD_FRONTEND_CREDENTIAL` beside test mode is refused
(`mode.test_with_production_secret`). The backend is `http://stand-in-backend:8080` unless `GMSHIELD_BACKEND_URL` is set:
the `stand-in-backend` image of this repository, which answers every path of
`contracts/public.json` with a valid example and any other path with a 404 problem detail. For
sign-in, its examples send the browser from "Continuar com Google" to `/auth/google/callback`,
whose relay gets the example `signed_in` answer, and `GET /api/v1/me` answers its example username:
a sign-in that needs no Google and no state. Until
Story 1.4 makes the pipeline start the frontend in test mode beside it, the pipeline starts the
frontend without `GMSHIELD_MODE` or `GMSHIELD_BACKEND_URL`, so the start is refused (exit 78) and
the staging stage fails, as the backend's does.

### Secret as a file

Security report F17 part A. The frontend's one secret, `GMSHIELD_FRONTEND_CREDENTIAL`, may also come as a file of that
name in the fixed folder `/run/gmshield/secrets`, beside `/run/gmshield/certs`. Without the folder nothing changes. Any
other file in it is ignored.

- The value is the file's whole content (UTF-8) with one trailing line end (`\n` or `\r\n`) removed. It then meets
  the same checks and trimming as the same value from the environment; an empty or blank file counts as unset
  (`setting.missing`).
- Refused at start, naming the setting and never a value or a file's content: the name both in the environment (not
  blank) and in a file (`setting.environment_and_file`); a file that cannot be read, is not a regular file (a
  directory, a link to nothing) or is larger than 64 KiB, or is not UTF-8 (`setting.file_unusable`). Test mode beside
  the file is refused as beside the variable (`mode.test_with_production_secret`).
- The file is read once per process (`currentSettings()` keeps it), so a changed file takes effect only after a
  restart. Its value is never written into `process.env`, so no child process inherits it.

The pipeline does not mount the folder yet (F17 part B): until then the credential comes from `frontend.env`.

## Build and run

With Node.js 26.13.0:

```sh
npm ci
npm test               # Vitest (components in jsdom), including the build guard: a real `next build`
                       # of a scratch copy, then its server, fetched with each theme cookie
npm run lint
npm run typecheck
npm run build          # .next/standalone
```

To work on the whole application, use the shared development setup in
`GMshield-backend/dev` (`dev/start`), which starts the frontend after the backend. For a
frontend-only loop beside the stand-in backend:

```sh
npm run stand-in-backend &                                   # http://127.0.0.1:8080
GMSHIELD_MODE=test GMSHIELD_BACKEND_URL=http://127.0.0.1:8080 npm run dev   # http://127.0.0.1:3000
```

The images:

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

In production (Story 1.6) the frontend publishes no host port and joins the internal networks
`gmshield-edge` and `gmshield-app` only, so it has no internet; it reaches the backend at
`GMSHIELD_BACKEND_URL` (`~/gmshield-ci/secrets/frontend.env`): `http://gmshield-backend:8080` until the deployed
backend serves HTTPS, then (L9 part A) GMshield-pipeline's `deploy/data-credentials.sh` moves it to
`https://gmshield-backend:8443`. For that the contract sets `certs = true` (the folder
`~/gmshield-ci/certs/frontend/`, which holds `ca.crt` only, read-only at `/run/gmshield/certs`) and
`NODE_EXTRA_CA_CERTS=/run/gmshield/certs/ca.crt`: Node adds the private authority to the ones it trusts and verifies
the backend's leaf, chain and host name, on every call, relay and health check. Issue the folder on the server
(`deploy/certs.sh issue`) before the first release that carries `certs = true`: without it the deploy is refused and
production stays as it was. A frontend that does not trust the backend's leaf answers 503 on `/api/health`, so its
deploy rolls back. It runs as 10001 with a read-only root filesystem and every capability dropped.

The pipeline reads [`.gmshield/pipeline.toml`](.gmshield/pipeline.toml) and builds the multi-stage
`Dockerfile`: `test` runs the lint, type check, unit tests and `next build`; `test-reports` holds
the JUnit results and `lcov.info`; `stand-in-backend` is the test-mode backend; the production
image is the last stage. The health check is `GET /api/health`.

## License

The code is under the MIT License: see [LICENSE](LICENSE). The D&D System Reference Document 5.2.1, whose attribution the app shows with the sample library, stays under CC-BY-4.0.
