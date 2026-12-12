# Components and UI patterns

The patterns every screen uses, so screens stay consistent: the page header, buttons and fields, feedback after
actions, notifications, list views and paging, previews, busy states, scrolling rules, and how texts and error
messages are produced. The colours and sizes behind them are in [design-system.md](design-system.md).

## Where these patterns come from

DESIGN.md and EXPERIENCE.md (in the GMshield documentation workspace) hold the design. Every screen was reviewed
against UI and UX practice on 2026-11-21 (hierarchy and contrast, spacing, feedback after actions, one notification
system, file previews, view options), with the prototype as a starting point and not a limit; the rules below are the
result. They need no contract change.

## Page structure

Every signed-in page starts with `PageHeader`: the way back to the list or the item it belongs
to (a link above the title), the title (the page's one `<h1>`, in the page-title size), muted lines under it, and
its actions on the right. Under it come `Tabs` (a page's sections on a rule, or a list's filters as chips), cards
(`Card`, and the cards of the material page) and `EmptyState` (an icon, one sentence, at most one action). The main
column sets one gutter (32px, 16px on a phone) and one gap between a page's blocks (24px), so no page part carries a
margin of its own. A bar of a fixed height above the page holds the context bar on the left and the bell on the
right.

## The sidebar: width and entries

296px wide. Entries read from the left, each with an icon; the current one has the active
background, a heavier weight and a bar on its left edge. The campaign switcher is a bordered box with a chevron
under its label. Under 768px the handle is a round menu button at the top left, in the bar, and the page keeps its
whole width; it is the same button at every width (see "The closed sidebar's handle").

## Buttons and fields

A pill is outlined (`default`), filled with the text colour (`solid`, the one main action),
outlined in the danger colour (`danger`, a destructive action; the confirmation dialog fills its own) or without an
outline (`quiet`). Every one has hover, pressed and disabled states. A field is a bordered box in the field colour
with a 12px radius, never the control colour of a button; an invalid one has a 2px danger edge and its text under it.

## Feedback after actions

A Server Action that succeeds calls `flash(status, text)` (`src/server/flash.ts`) before
its `redirect` or `refresh`: creating, changing and deleting a system; creating, renaming, archiving, restoring,
choosing and deleting a campaign; accepting, reprocessing, retrying and discarding a material. The text, already
translated, goes in `__Host-gmshield-flash` (`Secure`, `SameSite=Lax`, `Path=/`, 30 seconds, not `HttpOnly`: the
page reads it). It holds a status and at most 300 characters, never an identifier or a secret. A refusal sets
nothing: the form or the control says it, as before.

## Notifications

`NotificationsProvider` wraps the shell. `useNotifications().notify({ status, message, link })`
shows a toast at the top of the window, in the middle, and keeps a line in the bell's list for the visit (in
memory only, 30 at most). A toast goes after 6 seconds (10 for a warning), waits while the pointer or the focus is
on it, and an error stays until dismissed; three show at most. Each is a live region (`status`, or `alert` for an
error) with its status as a word beside its icon. After every render and on every change of page the provider reads
the flash cookie once, tells it and clears it. The uploads tell the end and the failure of an upload the same way
(`quiet`: their own live region already announces it). The bell (`NotificationCenter`) counts what waits and what is
new, and its list shows first what waits for the GM (every material that needs review or failed, from the layout),
then the visit's notifications with their time; opening it marks them seen and takes the toasts away, "Limpar"
empties the visit's list.

## View options

A list's toolbar holds its filters on the left and "Exibição" (`ViewMenu`) on the right: list or
grid, comfortable or compact, and for lists with thumbnails, whether they show. A choice applies at once and is
written to `__Host-gmshield-view` (`files:grid:compact:1|campaigns:…|systems:…`, a year, not `HttpOnly`), which the
server reads (`currentViews`), so the next render already has it. "Meus Arquivos" filters by state through
`?state=` (`all`, `ready`, `review`, `progress`, `failed`; `files/filters.ts`): the backend filters, and the page
links keep the filter. There is no sorting: the backend lists newest first only.

## File previews

A material that needs review or is ready and has pages carries its first page's picture address
in its row (`previewOf`, `files/rows.ts`): `Thumbnail` shows it (a plain lazy `<img>` from the picture relay, which
needs the session cookie; the list's icon when there is no picture). "Pré-visualizar" beside the row opens
`MaterialPreview` in the shell's right panel slot: the material's pages from the first, read one at a time through
the Server Action `previewPageAction` and shown with `PageView`, with previous and next (← and →), "Abrir arquivo"
and Esc to close; focus goes back to the control that opened it. The material's own page shows its first page beside
its facts, with "Ver páginas" under it.

## The conversation: width and composer

The column is 800px wide at most. With nothing asked yet, the middle of the screen says what
it is for; the composer stays at the bottom of the window. A question heads its turn in a heavier weight behind a
bar, and Send is the solid main action.

## Sidebar and panel height

Both were `position: sticky` inside the shell's grid, so they stopped short of the
window's bottom whenever the document was taller than the grid (in development, Next.js's own indicator adds
46px under it). They are now `position: fixed`, top to bottom, and the grid keeps their room through two custom
properties (`--sidebar-track`, set by `.shell:has(> [data-wide='open'])` from 1280px; `--panel-track`, set by
`data-panel`). The page itself still scrolls.

## Account menu and preferences form

`AccountMenu` (a round button with the username's initial, at the right end of the bar) holds
who is signed in, `PreferencesForm` and "Sair". The logo in the sidebar is a link to `/questions`; `LogoMenu` is
gone. `PreferencesForm` is two segmented controls of submit buttons (`name="theme"` or `name="language"`,
`aria-pressed` on the current one): a press posts that one choice, which applies at once and leaves the menu
open; it still works without JavaScript, and there is no "Aplicar". The sign-in screen shows it at its top right
(`layout="inline"`), outside the card. `useDisclosure` (`src/components/useDisclosure.ts`) is the shared
open, Esc and press-outside behaviour of the account menu, the bell and "Exibição".

## The arrow of a select

Every `<select>` draws its own chevron (`src/app/globals.css`), as far from the right edge as the text is from the left,
because the browser's own arrow sits against the edge and no padding moves it. It is drawn with gradients: the
Content-Security-Policy allows no inline picture. A form's styles need nothing for it.

## Guided upload: drop area and rows

The files step has a drop area (`data-testid="upload-drop"`: files dragged from the computer
are added as the button adds them, it lights up while files are over it, and anything else dragged is ignored);
the chosen files are rows with an icon, what the check said and an icon button "Remover {name}"; the step count
is also drawn as marks; the actions sit at the dialog's bottom with "Voltar" on the left; a file being sent shows
its percentage, never under 0 or over 100.

## Upload tray: only materials in motion

The layout gives it only the materials in motion (uploading, waiting, processing). One that
needs review or failed is listed under the bell, not also as "in progress".

## Busy states

`PillButton` takes `pending` (a `Spinner` before its text and `aria-busy`); forms and actions
pass it while their Server Action runs. `LinkPending` (Next.js's `useLinkStatus`) shows a spinner at the end of
a sidebar entry and in place of a list row's arrow while the page it leads to is on its way.

## Titles, skip link, errors

The root metadata has a title template ("%s · GMshield"); each section's pages
are titled after its sidebar entry (`(signed-in)/section-metadata.ts`, a `layout.tsx` in `files`, `systems` and
`campaigns`, and `generateMetadata` in the single pages). "Pular para o conteúdo" is the shell's first Tab stop
and leads to `#content`, the main column. `error.tsx` at the root and inside `(signed-in)` renders `ErrorScreen`:
the page could not be shown, in the interface's language, with "Tentar de novo" (`retry`) and the way home; the
not-found page is a card with its title and the way home, and still says nothing more.

## Material pages: page links and progress

A page of a material has "Página anterior" and "Próxima página" in its header as well as
under the page; a material being read shows a progress bar over its page counts.

## No development indicator

In `next dev` every signed-in screen scrolled by 46px: Next.js puts its
development indicator under the page. `next.config.ts` sets `devIndicators: false` (compile and runtime errors
still show), so what scrolls in development is what scrolls in production.

## Paged lists

"Meus Arquivos", "Sistemas", "Minhas Mesas" and the two tabs of a system's page show one page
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

## Where the pages come from

One call a page since public contract 1.22.0: `listPage`
(`src/server/list-page.ts`) asks the list for `limit` (the page's size) and `offset` (its start; none on the
first page) and takes the list's `total` from the answer, so the pager numbers the pages without reading the
list. A page past the end is asked again as the last page; the furthest start is 100,000, the backend's limit.
Until that contract the screens read a whole list through its cursor to cut a page out of it; `everyPage`
(`src/server/every-page.ts`) remains for what needs a whole list: the campaigns and systems a material can be
given, and the campaign switcher.

## The quality report: paged lists

A book's outline has hundreds of sections and a poor scan dozens of unreadable runs, and
the material's page listed them all. The outline shows 10 at a time and the unreadable pages 12 runs, each with a
compact pager beside its heading (`?outline=`, `?unreadable=`; each keeps the other, and turning one does not
move the page: `scroll={false}`). Indents come from the whole outline. "Onde pertence" is one row while its form
is closed.

## The page view: go to a page

The header has "Ir para a página": a number field and "Ir" between the two page links, a
plain GET form to `/files/{id}/pages?page=N`, which answers with the page's own address (past the last page: the
last page), so it works without JavaScript. From 901px the picture is as tall as the window leaves and the
extracted text scrolls within the same height, so the page is seen whole and nothing is turned by scrolling; the
links under the page remain for one column.

## Pages that fit their room

`PageView` takes `fit`: the SVG then carries a size of its own in the picture's
shape (attributes, larger than any screen), and two CSS limits (the column's width, `--page-height` set by the
screen that holds it) bring it down, as for a picture. The page view, the source view and the preview panel use
it, so a cited passage is in view when the source view opens, with no scroll inside the panel.

## The conversation: scrolling

A question just asked comes to the top of the window (`scrollIntoView`, without gliding
under reduced motion), and the newest turn is as tall as the window above the composer, so its answer is written
in view; only a new turn moves the page, never a piece of the answer. Before, a new question landed under the
docked composer once the conversation was longer than the window.

## One thing scrolls at a time

The guided upload scrolls its step, not the whole dialog: the title, the step
count and the actions stay in view with twenty files chosen, and the drop area becomes one row once files are
chosen. "Vários sistemas" lays its checkboxes in columns (a library of 23 systems made the place form 2,700px
tall). The bell shows the first five things that wait and one link to the rest ("Mais 7 em Meus Arquivos",
to the list filtered by state), and still counts them all.

## The closed sidebar's handle

From 768px it was a tab at mid-height on the left edge, far from the control
that closes the sidebar, with the logo mark alone at the top left and a 76px gutter kept for both. At every width
it is now the round menu button at the top left, in the bar, where the phone already had it; the bar keeps its
room under 1280px, the page keeps the ordinary gutter, and the mark is not shown while the sidebar is closed.

## The campaign switcher in the sidebar

Its list opened in place and pushed the navigation down, with a
scroll area inside the sidebar's own. It floats under its button now, as the one in the bar does.

## Numbered pages from the backend

Public contract 1.22.0 (the minimum this frontend worked with until 1.23.0): the three
lists answer `total` and take `offset`. "Meus Arquivos", "Sistemas", "Minhas Mesas" and a system's two tabs ask for
one page each (`listPage`); nothing a user sees changes, except that a library of any size costs one call a page.
The stand-in backend's lists carry a `total`. Deploy order: the backend first (its health check fails this frontend
against a 1.21.0 backend).

## Texts and error messages

`translator(language)` gives `t(path, params)`, with `{name}` placeholders.
`errorText(problem, language)` turns a problem detail into text: the code's text, else its
category's (`request`, `server`, `integrity`, `session`, `service`, `upload`, `ingestion`, `page`, `material`,
`scope`, `conversation`, `ontology`, `record`), else the generic `server` text; a code is never
shown. `notFoundFor(problem)` (`src/app/not-found.tsx`) renders "Não encontrado." for
`request.not_found` and for any 403, so another owner's item looks like a missing one.
