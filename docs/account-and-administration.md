# Account and administration

The Account page (preferences, email, password, data export, account deletion) and the Administration area that only
an administrator sees: the audit log, accounts and the server, the allowlist, blocks, limits, the AI spending ceiling
and security-incident notices.

## The Account page

Public contract 1.72.0. "Conta" in the account menu (a pill above the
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

## Change the email address

Public contract 1.73.0. The change takes effect only once a link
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

## Export the account's data

Public contract 1.76.0. `/account` has an "Exportar dados" card between the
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
  the original's download route with `download` (see [Download the original of a material](uploads-and-materials.md#download-the-original-of-a-material)). The originals are never in the archive.
- The relay (`server/backend/data-export-relay.ts`, route `app/api/v1/account/exports/[id]/file/route.ts`) is built
  like the original's download relay: a malformed id is `request.not_found` without reaching the backend; only the service credential,
  the session as `X-Session-Token` and a `traceparent` go out; the archive streams back unbuffered as
  `application/zip` (any other type as an octet stream) with its length, an ASCII attachment `Content-Disposition`,
  `no-store` and `nosniff`. One complete download removes the export in the backend: a second is "not found". Lines
  `export_file.relayed` (`backendStatus`) and `export_file.backend_unreachable` name no file.
- `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.76.0 (then 1.77.0). The stand-in's export is ready (`POST` answers it preparing) and its
  file is a small ZIP named "gmshield-export-2026-12-01.zip". The demo backend
  takes `DEMO_EXPORT=preparing|ready|failed`.
- Deploy order: the backend (public contract 1.76.0) first, then the frontend.

## Delete the account

Public contract 1.77.0. `/account` ends with an "Excluir conta" card, the last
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
- `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.77.0 (then 1.78.0). The stand-in's deletion counts are 1 system, 2 campaigns, no material,
  1 artifact, 3 conversations and 5 rolls, and `DELETE /api/v1/account` answers 204. The demo backend takes
  `DEMO_DELETE=fresh|stale` (204 or 403).
- Deploy order: worker, then the backend (public contract 1.77.0), then the frontend.

## Administration: the audit log

Public contract 1.78.0. Only when `GET /api/v1/me` says
`administrator`, the account menu links to "Administração" (`/administration`, which redirects to
`/administration/accounts`). Anyone else gets the not-found page on both, and no page title.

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
- **Only with Google (public contract 1.91.0).** The backend says `administrator` only in a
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

## Administration: the accounts and the server

Public contract 1.81.0. "Administração" has three tabs:
Contas (`/administration/accounts`, where it opens), Servidor (`/administration/server`) and Registro de auditoria.
Anyone but an administrator gets the not-found page.

- Contas is a `DataTable`, one column per value, newest account first. The filters (exact username, tier, state) are a
  GET form, kept in the address with the page. A row whose seal failed is "Conta ilegível"; one being deleted is "Sem
  nome de usuário". No activity yet is "—". Costs have two decimals, and "< US$ 0,01" for less than a cent.
- `DataTable` scrolls sideways in its own frame when the page is narrow. The rows a page holds and the spacing are kept
  under `accounts` in the view cookie.
- Servidor shows the jobs, the disk, the memory and the AI spending of the month. A disk or memory that could not be
  read says so in its own card.
- `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.81.0 (then 1.82.0).
- Deploy order: the backend (public contract 1.81.0) first, then the frontend.

## Administration: managing the allowlist

Public contract 1.82.0. The last column of Contas has one
action: "Adicionar à lista de permissão" for an active ordinary account, "Remover da lista de permissão" for an
allowlisted one that is not being deleted, and nothing for any other row.

- `AllowlistAction` asks for confirmation, then posts to `changeAllowlistAction`. Done, a toast says so and the list is
  read again in place, filters and page kept. A refusal is an alert under the button, never a code.
- Removing oneself goes to the home page with the toast. The action renews the session itself: Next.js follows an
  action's redirect on the server, so one to `/session/renew` would renew there and the browser would never get the
  new cookie. It does the same for `session.renewal_required`, then comes back to the list.
- The audit log has words for `account.allowlist_removed`.
- `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.82.0 (then 1.83.0). The demo backend (see [development.md](development.md#the-demo-backend)) changes its accounts, renews who removed themselves,
  and refuses as the backend does.
- Deploy order: the backend (public contract 1.82.0) first, then the frontend.

## Administration: blocking, unblocking and deleting an account

Public contract 1.83.0. The last column of
Contas is one pill, "Ações", with what applies to the account; none applies, no pill. An ordinary account: the allowlist
and "Bloquear" (active), "Desbloquear" (blocked), "Excluir conta" (not while being deleted). An allowlisted one:
"Remover da lista de permissão", and "Desbloquear" when blocked.

- `AccountActions` (was `AllowlistAction`) posts to `changeAccountAction` (was `changeAllowlistAction`). Its menu is a
  popover in the top layer, placed by script, because the table's frame scrolls and would cut it.
- A deletion refused for an old sign-in says so in the row, with "Entrar de novo". `signInAgainFor`
  (`src/app/sign-in/again.ts`, shared with `/account`) comes back to the list with its filters and page.
- `request.last_administrator` also shows in the dialog of `/account`. The audit log has words for `account.blocked` and
  `account.unblocked`.
- `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.83.0 (then 1.84.0). Deploy order: the backend first, then the frontend.

## Administration: automatic blocks

Public contract 1.84.0. An account blocked by itself for 24 hours reads
"bloqueada (automático)" in Contas, and "Ações" starts with "Ver bloqueio".

- The dialog (`BlockDetails`) has the reason, the start, the end, the time left when it opened and the last events. It
  offers "Desbloquear" and "Manter bloqueada" (`keep`), through `changeAccountAction`. After a keep the row says plain
  "Bloqueada", with no "Ver bloqueio".
- The audit log says why, until when and the last events (`blockText`; `ItemList` rows take `moments`).
- A sign-in refused with `params.until` (password or Google) goes to `/sign-in?signIn=request.account_blocked&until=<instant>`,
  and `BlockedNotice` says it in the visitor's time zone. Anything but an instant is dropped (`blockedUntil`).
- The stand-in refuses a login holding "automatica" that way. `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.84.0 (then 1.85.0). Deploy order:
  the backend first, then the frontend.

## Administration: the limits

Public contract 1.85.0. The tab Limites (`/administration/limits`) has three
cards, each with its own "Salvar": the limits of ordinary accounts, the automatic blocks and the AI spending ceiling.

- `src/setting-values.ts` turns the backend's units (bytes, seconds, cents) into the fields' (MB, minutes, dollars) and
  back, in the language's way of writing numbers. Sizes are typed in whole MB.
- `SettingsForm` sends only the fields someone typed in, each with the version it was read at. A field left alone shows
  the newest value known, so saving one never takes back what another administrator changed.
- A conflict keeps what was typed and says the value now in force; the next save is over it. A refused value says why
  beside its field.
- The audit log says which setting changed, from what to what, with units.
- `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.85.0 (then 1.86.0). Deploy order: the backend first, then the frontend.

## The AI spending ceiling

Public contract 1.86.0. Only administrators see amounts.

- **Notice:** while the ceiling is reached, `SpendingNotice` says so at the top of every signed-in screen, for every
  account, with the time it ends in Brasília time. The layout gives the first reading. The component reads again, through
  the relay `GET /api/v1/spending`, on each change of page and when the tab becomes visible. A save in Limites renders the
  layout again. A failed reading shows no notice. Closed, it stays closed until the next full load.
- **Warning:** from 80% of the ceiling every Administration tab says the cost and the ceiling under the tabs
  (`administration/spending.ts`). When it cannot be read the tab shows without it.
- **Server tab:** the spending card has this month's cost and the ceiling. With a ceiling, it also has the percent used
  (cut, so 99.9% reads 99%) and the level in words.
- `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.86.0 (then 1.87.0). Deploy order: the backend first, then the frontend.

## Security-incident notices

Public contract 1.88.0. An administrator publishes a notice in pt-BR and en;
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
