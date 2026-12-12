# Shields, notes and dice

A campaign's Shields (the game master's screens): creating and deleting them, their notes, the dice roller that works
offline with its formula grammar, and how rolls are stored, wait and are sent again.

## Shields in a campaign

Public contract 1.55.0 (the minimum backend contract too: the Shield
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

## Delete a Shield

Public contract 1.56.0 (the minimum backend contract too). `shieldDeletion`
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
  the preview (no notes, no rolls, not the last) and the deletion (204; 202 once a Shield is deleted with its notes, below); the demo backend
  refuses the last Shield.

## Notes in a Shield

Public contract 1.57.0 (the minimum backend contract too: the note routes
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

## Move a note, and delete a Shield with its notes

Public contract 1.58.0 (the minimum backend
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

## Roll dice in the browser

Frontend only: no contract, backend or worker change. The dice roller is
the only part of GMshield that works offline: once a Shield's screen has loaded, rolling needs no connection, because
it makes no request, calls no Server Action and writes nothing to browser storage (keeping the rolls is a separate part, below).

- `src/dice.ts` is the one place for the dice rules, which the backend's check of a stored roll copies. `DICE` (d4, d6, d8, d10,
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
- **Any die, multiplication, and long formulas made visible.** Public contract 1.94.0. The roller takes
  non-standard dice such as d2 and d3, long formulas such as "2d12+5+4d6+1d8+1d6", and multiplication. This replaces the
  limits on S and the grammar without `*` given in the first bullet above.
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

## Keep the rolls

Public contract 1.59.0. The backend stores each roll with its Shield; the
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
  {time}" (the pending list and resending are in the next section). An empty log reads
  "Nenhuma rolagem ainda.". "Limpar rolagens" (shown while the log holds something) opens the 440px confirmation,
  titled with the count ("Limpar 3 rolagens?"); confirming clears the stored rolls and the log and says
  "Rolagens limpas." in a toast. The log merges the stored pages and this visit's rolls once each by key, newest
  first (and this browser's waiting rolls, next section).
- Messages `shields.dice.*` gain `label`, `log`, `empty`, `unsaved`, `failed`, `remove`, `more`, `moreFailed`,
  `loadFailed`, `clear`, `clearTitle`, `clearConsequence`, `clearConfirm`, `cleared`, `clearFailed`, `rollsOne` and
  `rollsOther`. `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.59.0. The stand-in lists one stored roll, answers a roll sent
  with it (201) and counts it in the deletion preview; the demo backend keeps the rolls of each Shield in memory.

## Rolls that wait and are sent again

Architecture decision AD-31. Public contract 1.60.0. A roll the backend has not
confirmed stays in this browser and is sent again (no Service Worker, never a cookie).

- `src/client/pending-rolls.ts` holds the list and the one sender, and keeps nothing else in browser storage. Each
  Shield's list is in `localStorage` under `gmshield:rolls:{accountId}:{shieldId}`, an array of `{key, campaignId,
  formula, results, total, label, rolledAt, state: 'pending' | 'refused'}`. Every read and write is guarded: when
  storage cannot be reached or a write fails, the list lives in the tab's memory (as it did before rolls could wait); malformed data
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
