# Shell, navigation and landing page

What frames every screen: the theme and language preferences, the signed-in shell (sidebar, context bar, main column,
right panel), the chat sidebar with the conversation types and the profile menu, and the public landing page. "The
chat sidebar" describes the sidebar as it is now; where it differs from the older description of the sidebar's entries
in "The signed-in shell", the chat sidebar is right.

## Theme and language preferences

Theme and language are kept before sign-in in two cookies,
`__Host-gmshield-theme` (`dark`, `light`) and `__Host-gmshield-lang` (`pt-BR`,
`en`), both `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, for one year. The root layout reads
them on every request and renders `<html lang data-theme>`, so no client script runs and the
wrong theme never flashes. A value off the allowlist is ignored: the theme falls back to
`dark` (so does a cookie or an account that still holds the removed `illustrated` theme) and the language to the browser's `Accept-Language` (Portuguese by default).
`PreferencesForm` (two segmented controls of submit buttons; a press applies that one choice at
once) posts to the Server Action `savePreferences`, which sets the
cookie of the choice posted. Signed in, the choice is also stored on the account, and every sign-in writes the account's stored values back into
the cookies (see [The Account page](account-and-administration.md#the-account-page)).
Browsers keep `__Host-` (`Secure`) cookies only over HTTPS or on localhost: over plain HTTP on
another host the choice is silently dropped. Production is reached only through the HTTPS tunnel.

## The signed-in shell

`/sign-in` shows the sign-in screen to a signed-out visitor and
sends a signed-in one to `/questions`. Every signed-in page lives in the route group
`src/app/(signed-in)`, whose layout loads the account (`GET /api/v1/me`) and its current campaign
(`src/server/library.ts`, `GET /api/v1/campaigns/current`) and handles `session.required` and
`session.renewal_required` as `/sign-in` does. The shell (`src/components/Shell.tsx`) is, in page and Tab
order, the sidebar, the context bar ("system › campaign"; the campaign only under 768px) and the
main column (centred, at most `--width-reading`), with a slot for one right panel.

- The sidebar (`Sidebar.tsx`, a client component; its texts come translated from the server): the
  logo and name (a link to `/questions`; the
  preferences and "Sair" are in the account menu in the bar above the page), the current
  campaign, the entries Consultas `/questions`, Criação de Regras `/rules`, Minhas Mesas
  `/campaigns`, Sistemas `/systems`, Personagens `/characters`, Artefatos `/artifacts`, Meus Arquivos `/files`, and
  "Adicionar Arquivo" at the bottom, which opens the guided upload. Each entry's page still to
  be built says what will be there. An entry is marked current (`aria-current="page"`) on its page and on
  every page below it (Sistemas on `/systems/new` and `/systems/<id>`).
- The context bar gives way by its own width (the `bar` container of `Shell.module.css`), since an open source view
  narrows it at any window width: under 560px the search field is a button and the system's name goes; under 480px the
  scope summary is its icon alone. The scope button is never narrower than its icons.
- From 1280px its collapse control or Ctrl+B / ⌘B closes it to the handle "Abrir menu" and the
  logo mark; the state is kept in `__Host-gmshield-sidebar` (`open` | `closed`, a year, not
  `HttpOnly`: the sidebar writes it, the server reads it so nothing flashes). Under 1280px it always
  starts closed and opens over the main column, as a full-screen sheet under 768px, and closes
  after a choice or on Esc. CSS decides the layout; the component keeps the two states.
- The sign-in's username step sends the interface's language, which names the new account's first
  system and campaign.

## The chat sidebar

The sidebar holds the chats only. This section replaces what "The signed-in shell" above says of the sidebar's
entries. Public contract 1.93.0 (the creation assistants' areas, `kind: auto`, the recents read).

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
  what older pages stored). In every area (`rules` too, from 2026-12-12; see `conversations.md`) a question is
  posted with `kind: "auto"` (`AskedKind`; `ASKED_KINDS` in the route `api/v1/campaigns/[id]/turns`), and the worker tells
  a question from a request to create. The `done` event's `kind` (`Done.kind`, `parseDone`) says what the turn
  became: a draft gets its "Rascunho" label and its save card then, not while it is written; an event without
  `kind` leaves the turn a question. "Tentar de novo" asks a failed turn as `auto` again, and a turn stored as a
  draft as a draft. Every area's intro says so in one sentence (`conversation.intro.auto`).
- **Profile menu** (`AccountMenu`, the avatar in the bar). Groups with a heading each: Biblioteca (Minhas
  Mesas, Sistemas, Personagens, Artefatos, Meus Arquivos, "Adicionar Arquivo"), Conta ("Minha conta", theme, language),
  Administração (an administrator only), "Guias" (on a phone, where the bar has no room for its button) and "Sair". On the five library lists, `LibraryNav` shows the
  same five as a tab row over the page, so one leads to the other without the menu.
- **Files in progress** (`ActivityPanel` with `UploadTray`). Out of the sidebar: a panel fixed at the window's
  bottom right (`--layer-activity`, under the right panel, the sidebar sheet and the popovers), present only
  while a file is in motion or needs the GM. It starts folded to a mark with the count when the server is only
  reading files, and opens by itself for an upload of this tab, an interrupted or expired one and a photo set.
  Folded, it tells the page its room (`--activity-room`, set through the CSSOM), which pages without a composer
  dock keep free at their end.
- **Guides.** Library steps point at the profile menu's row (`LIBRARY(key)`: the row when the menu is open, the
  avatar when it is not); there are twelve guides in the menu (a thirteenth, `ontology`, is `contextual`: it is about one part of a page,
  is started by that part's "Como funciona?" and is not listed; see "Ontology proposals and terms" in
  `records-and-search.md`) with "Criar uma história" and "Criar personagens, monstros e
  encontros" (`creation`), and no step points at the removed switch. A guide started from the first-run guidance
  does not change the screen when it ends: "Concluir" leaves the GM on the page they reached and shows a notification
  (`guides.finishedStep`) whose link, "Continuar o guia de início", leads back to the guidance; the notification stays
  under the bell.
- `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.93.0. Deploy order: the worker first (it must know the job kind
  `conversation.turn`), then the backend, then the frontend.

## The landing page

`/` is public and looks the same in every theme. The sign-in screen moved, unchanged,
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
- **Landing refactor.** The illustrated hero stays; the page under it says what GMshield does now, drawn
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
