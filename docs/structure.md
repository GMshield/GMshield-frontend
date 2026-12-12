# Structure map

Where everything lives in the repository: each path with what it holds. The README keeps only the main folders; this
is the full map. The other files in this folder describe what the parts do.

| Path | Holds |
|---|---|
| `src/app` | pages and route handlers (App Router); `not-found.tsx` is the single not-found page |
| `src/app/styles/tokens.css` | the design tokens: primitives, and the roles of each theme |
| `src/app/globals.css` | base styles, the focus ring, reduced motion |
| `src/app/assets` | images bundled into `/_next/static`: `backdrop.webp`, the backdrop of the landing page's hero |
| `src/app/preferences-action.ts` | the Server Action that sets the theme and language cookies and, signed in, stores them on the account |
| `src/app/page.tsx`, `src/app/landing.module.css`, `src/components/landing` | the public landing page at `/`: its navigation and its line drawings |
| `src/app/sign-in` | the start of a sign-in (`google/route.ts`), the clearing of an ended session's cookie (`ended/route.ts`), the Server Actions of the username step and sign-out (`actions.ts`), the sign-in screen (`page.tsx`), the username page, and the allowlist of outcomes `/sign-in` may show (`notice.ts`) |
| `src/app/auth/google/callback/route.ts` | the Route Handler Google redirects to; it relays the redirect to the backend |
| `src/app/session/renew/route.ts` | renews the session token when the backend asks for it (`session.renewal_required`) and goes back to the page |
| `src/app/api/v1/uploads/[[...path]]/route.ts` | the upload relay: `/api/v1/uploads/**` streamed to the backend (`src/server/backend/upload-relay.ts`) |
| `src/client/upload` | the browser's upload module: tus-js-client with a checksum per part, the whole-file hash and the completion; `sniff.ts`, the browser's format check |
| `src/components/uploads` | the guided upload and the upload tray: `UploadsProvider`, `UploadDialog`, `UploadTray`, their texts built on the server (`upload-texts.ts`) |
| `src/app/(signed-in)/files/[id]` | a material's page: its name and state; `pages/[page]`, one page of it under review |
| `src/app/api/v1/materials/[id]/pages/[page]/picture/route.ts` | the picture relay: a page's WebP streamed from the backend (`src/server/backend/picture-relay.ts`) |
| `src/app/(signed-in)/questions`, `src/components/conversation` | the conversation screen: `Conversation` (composer, turns, live region, empty state) and `AnswerMarkdown` |
| `src/app/api/v1/campaigns/[id]/turns/route.ts`, `src/app/api/v1/turns/[id]/events/route.ts` | the question relay and the turn event stream relay, over `src/server/conversations.ts`; `src/client/conversation.ts` is the browser's side |
| `src/components/PageView.tsx` | one page of a material: a picture with its text layer as SVG, or a text page |
| `src/components/QualityReport.tsx`, `MaterialActions.tsx` | a material's quality report and the GM's actions on it; the Server Action is `src/app/(signed-in)/files/[id]/actions.ts` |
| `src/app/terms`, `src/app/privacy` | the terms of use and the privacy notice, both drawn by `LegalText` |
| `src/app/accept-terms` | the question to an account on an older version of the terms |
| `src/terms.ts` | the version of the texts, a date, and how it is written |
| `src/components/IncidentNotice.tsx`, `src/app/(signed-in)/administration/incident` | the security-incident line on every signed-in screen, and the administration tab that publishes, mails and withdraws it |
| `src/components/FirstRunGuide.tsx`, `src/app/(signed-in)/first-run.tsx`, `src/app/(signed-in)/first-run-actions.ts`, `src/app/(signed-in)/first-run-state.ts` | the first-run guidance on the conversation screens while the account's `firstRun` is open, its Server Actions, and the Account page's "Guia de início" card that shows it again |
| `src/components` | the base components, each with its CSS Module: `PillButton` (and `SolidPillButton`), `ConfirmationDialog`, `Notice`, `PreferencesForm`, `UsernameForm`; the page parts every page is built from (`PageHeader.tsx`: `PageHeader`, `PageSubtitle`, `Tabs`, `Card`, `EmptyState`, with `Page.module.css`) |
| `src/components/notifications` | the notifications: `NotificationsProvider` (toasts, the flash cookie's reader) and `NotificationCenter` (the bell and its list) |
| `src/components/AccountMenu.tsx`, `useDisclosure.ts` | the account menu in the bar above the page (the library, the account, theme, language, administration, "Sair"), and the open, Esc and press-outside behaviour it shares with the bell and "Exibição" |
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
