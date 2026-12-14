# Conversations

The conversation screens: asking a question and reading the answer as it is written, sources and the source view,
stopping and failures, the indexing notice, the scope (tiers and model knowledge) and its panel, deleting a
conversation, dismissing and bookmarking answers, records in answers, and the party notice on drafts.

## Ask a question and read the answer as it is written

Public contract 1.11.0.

- `/questions` is the conversation screen. The page (a server component) loads `GET /api/v1/conversations/current`
  (`currentConversation` in `src/server/conversations.ts`: the campaign and `hasSources`) and the newest material
  that needs review, and renders the client `Conversation`. Only the turns asked since the page opened are shown:
  past turns are stored, and an opened conversation (`/{area}/{id}`) lists them.
- The composer is a 48px pill textarea: Enter sends, Shift+Enter adds a line, and it grows to six lines (its `rows`
  by line count, and `field-sizing: content` where the browser has it; no style attribute). The send button is a
  48px outlined circle with an arrow, spoken "Enviar". The draft is kept per campaign in `localStorage`
  (`gmshield:draft:<campaignId>`, every access in try/catch) and cleared on send. The unsent drafts, composer modes
  and unsaved save cards (`gmshield:draft:*`, `gmshield:mode:*`, `gmshield:save:*`, `src/client/browser-drafts.ts`)
  leave the browser when "Sair" is pressed (`SignOutForm`, before the Server Action) and when the sign-in screen or the
  landing page shows without a session cookie (`ClearBrowserDrafts`); the pending rolls (`gmshield:rolls:*`) stay. Under 768px the composer stays pinned at the bottom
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
  answer once at `done`; an `error` event shows its own failure text (below).
- With `hasSources` false, a line above the composer says "Esta campanha ainda não tem fontes aceitas." with
  "Enviar um arquivo", which opens the guided upload (`openUpload` of the uploads context, which now holds the
  dialog's open state), and "Revisar {name}" when a material needs review. The composer stays enabled.

## Sources under every answer

Public contract 1.12.0.

- The `done` event's data is `{silent, references: [{number, materialName, sectionPath: […], page, passageIds: […],
  removed}]}` (`TurnDoneEvent`, `TurnSourceReference`): the backend expands the cited passage ids into numbered
  references when the answer completes, stores them with the turn, and builds the data when it streams `done`, so a
  replay shows `removed` as of then. `parseDone` (`src/client/conversation.ts`) keeps only well-formed references,
  and an answer with none left is silent whatever the event said, unless it has a marked part (a `model` or an `own`
  tier event: [Model knowledge](#model-knowledge-only-when-the-gm-turns-it-on), [The GM's own content](#the-gms-own-content)).
- The screen keeps each turn's `citation` events (`parseCitation`: a passage id and a code-point offset) and shows
  nothing of them while the answer streams. At `done`, when not silent, each citation whose passage id is in a
  reference becomes a superscript with that reference's number in `--color-accent`, at its code-point offset in the
  Markdown text (`AnswerMarkdown`: each mark travels through the parser as one private-use code point, U+F0000 plus
  the number, which the model's own text never keeps, and a small rehype step turns it into `<sup>`). A citation
  with no matching reference shows nothing. Under the answer and above the closing rule, `References` lists the
  references in label type, one line each: the material's name, the section path joined with " › ", and "p. N"; a
  removed one is struck through, followed by "fonte removida" / "source removed". The others open in the source view (below).
- A silent answer (`silent: true`) replaces whatever streamed with "Não encontrei isso nas fontes." / "I did
  not find this in the sources.", in the turn's language (the interface's when it is null): no list, no
  superscript and no language label.
- The polite region says the finished answer, then the references as a list (or the silent sentence alone).
- The frontend renders only what it receives: it never builds a reference from a passage id.

## Stop an answer, and answers that fail clearly

Public contract 1.13.0.

- Stop: while a turn is `sending`, `searching` or `answering`, the send button is Stop (a filled square, labelled
  "Parar" / "Stop"), and Esc anywhere on the conversation screen does the same. Enter sends nothing then, and the
  draft stays. The browser posts `POST /api/v1/turns/{id}/stop` (`stopTurn` in `src/client/conversation.ts`) to the
  relay `src/app/api/v1/turns/[id]/stop/route.ts` (same-origin check, `isId`, session; `stopTurn` in
  `src/server/conversations.ts` through the typed client; 204 or the backend's problem). A stop pressed before the
  turn's id is known is sent as soon as the id arrives.
- The `done` event carries `stopped` (always present); `silent` is true exactly when the answer was not stopped,
  has no reference and has no marked part (a `model` tier event with model knowledge on, or, from contract 1.98.0, an
  `own` tier event). `parseDone` never makes a stopped answer silent. A stopped answer keeps the text received so far,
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
  `model.refused`, each with its own text (below). Any other code (`model.unavailable`,
  `job.provider_unavailable`, `job.attempts_exhausted`, `job.claim_lapsed`, …): "O serviço de IA está indisponível
  agora." with "Tentar de novo". A refusal and an outage hide any partial text. "Tentar de novo" asks the same question again as a new turn,
  in place of the failed one.

## Open the cited page in the source view

Public contract 1.14.0.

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
- The stand-in backend answers reference 1 with the picture page of the page view and reference 2, added to its `done`,
  with a text page whose cited range is marked.

## Text in a material is never an instruction

No contract change. `AnswerMarkdown` keeps every link's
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

## The indexing notice

Public contract 1.15.0; the failure line from 1.16.0.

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
  (danger), then the indexing notice. (A material that needs review is not a line here: it is under the bell.)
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

## The campaign's version leads

Public contract 1.26.0 (the minimum backend contract too).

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

## Model knowledge only when the GM turns it on

Public contract 1.27.0 (the minimum backend contract too).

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

## The scope panel

Public contract 1.92.0. The context bar's scope summary opens a modal dialog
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

## Delete a conversation

Public contract 1.30.0 (the minimum backend contract too).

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

## Dismiss an answer

Public contract 1.31.0 (the minimum backend contract too).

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

## Bookmark answers and find them again

Public contract 1.32.0 (the minimum backend contract too).

- **The bookmark.** Before dismiss, under each `done` answer that is not silent (none on a silent, stopped, failed or
  running one; a silent answer cannot be saved, and the backend refuses it too; from contract 1.98.0 an answer with a
  part of the GM's own content is not silent, even with no reference): unset, a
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

## Records in answers

Public contract 1.37.0 (the minimum backend contract too).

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

## The GM's own content

Public contract 1.98.0 (the minimum backend contract too). Added on 2026-12-13, after production showed an uncited
draft of a rule the GM had dictated as "Não encontrei isso nas fontes.", with no save card.

- `TurnTierEvent.tier` may be `own` (`OWN_TIER`, in `TURN_TIERS`): the text from that offset holds what the GM stated
  or dictated, which the worker wrote with no source. A reference never carries it. `parseDone(data, markedPart)`
  takes `hasMarkedPart(tiers)` (a `model` or an `own` tier event): a done turn with no reference is silent only
  without one. A `silent: true` from the backend still wins, and a stopped turn is never silent. The stored-turn path
  (`shownFromStored`) and the live stream use the same rule.
- An answer (a question's turn): the `own` part is drawn as the model's is. Its pill reads "Desta conversa" / "From
  this conversation" (`conversation.ownPart`), drawn even alone; a reader hears "Desta conversa, não vem das fontes." /
  "From this conversation, not from the sources." (`conversation.ownSource`, the pill itself `aria-hidden`). Until
  2026-12-14 it read "Dito por você"; the part may now also say what a draft of the conversation holds, which the
  assistant wrote.
  No muted line closes the part, unlike the model's: the pill already says it (`AnswerMarkdown`'s `closed`). Such an
  answer shows its text with no reference list when no source was cited, and can be bookmarked.
- A draft: the worker writes the event at offset 0 of a written draft, so no pill is drawn inside it. Under the draft,
  one muted line in the turn's language (the party notice's layout): "Neste rascunho, o que não tem número de fonte é
  conteúdo seu ou foi escrito pelo assistente, não vem das fontes." / "In this draft, what has no source number is your
  own content or was written by the assistant, not taken from the sources." (`conversation.ownDraft`: the assistant
  writes the text that joins the parts, and a story may hold what it invented); the polite region says it after the
  draft, before the save card's sentence. The
  draft's text, its save card (the proposal) and its actions show as for any draft, with no reference at all.
- A done turn with no reference and no marked part is as before: the silent sentence, the offer, no save card.
- A tier word this interface does not know is ignored (`parseTier`), so a later word changes nothing here. An interface
  older than this one ignores `own` and works out silent itself: it shows such a turn as silent, as before.
- The stand-in backend's conversation has a third stored turn, `STORED_OWN_DRAFT`: a draft of a dictated rule with an
  `own` tier event, no reference, `silent: false` and a proposal (type `rule`), offered for saving.
- Deploy order: backend → frontend (its health check fails against a backend before 1.98.0); the worker at any point
  after the backend. Until the worker is updated no `own` event arrives and every turn is as before.

## Dice in an answer

Public contract 1.100.0 (the minimum backend contract too). When the GM asks for a roll, the worker's code rolls it and
writes it into the text, "2d6+3 (4, 5) = 12"; the model never writes a result. Nothing here rolls or reads the dice of
an answer.

- `TurnTierEvent.tier` may be `roll` (`ROLL_TIER`, in `TURN_TIERS`), once, at offset 0: the text holds dice the app
  rolled. It starts no part, so `tierMarksOf` draws no pill for it and the other marks stay as they are (`LabelTier`
  leaves it out). `hasMarkedPart(tiers)` counts it: a turn that only rolls cites nothing and is shown.
- Under the text of a done turn, answer or draft, one muted line in the turn's language (`conversation.rolled`,
  `hasRolls`): "Os dados foram rolados pelo aplicativo." / "The dice were rolled by the app." The polite region says it
  after the text. A stopped turn carries no such event, so it has no line.
- Deploy order: backend → frontend → worker. Until the worker is updated no `roll` event arrives. An interface older
  than this one ignores the word and shows a turn that only rolls as silent.

## Loot and encounters that fit the party

Public contract 1.63.0. A draft turn whose party was not set
when it was asked (`StoredTurn.partySet` false, read from the party frozen with it; a turn from before 7.1 reads
false) shows, under the finished draft, "O grupo desta campanha não está definido, então saques e encontros não são
ajustados a ele." with the link "Abrir visão geral" to `/campaigns/{id}?tab=overview`
(`conversation.partyMissing.*`, the silent offer's layout). A question never shows it, and neither does a
draft the party does not change: only an item, a creature, an encounter or a dungeon does (`fittedToParty` in
`Conversation.tsx`, by the type proposed for the save). A draft asked on the page takes
the campaign's party as the page read it (`partySet` prop, from `campaignRecordTypes`' campaign read; unread counts as
set, so no notice). The fit itself is the worker's: the draft ends with its "Base do ajuste" section.

- `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.63.0. The stand-in's stored turns are asked without a party
  (`partySet: false`).

## A request to create gets a draft in every area

From 2026-12-12 `Conversation` posts every request with `kind: "auto"`, in Criação de Regras (`rules`) as in
Consultas and the other creation assistants; before, `rules` posted a plain question and never got a draft, so a
house rule dictated there was answered as a question about the sources. Nothing in the component depends on the area
any more except its texts: the intro (`conversation.intro.rulesTitle|rulesText`, which invites describing a rule or
asking), the sentence every intro shows (`conversation.intro.auto`), the composer's placeholder and the three
suggestions (the first one now asks for a rule). A draft in `rules` gets what a draft gets anywhere: its "Rascunho"
label, the save card and, for the type `rule`, the card's check against the rules in scope with "Marcar como
substituição", "Editar" and "Salvar assim" (`artifacts-and-checks.md`). The guide "Criar regras da casa" and the
landing page's "Regras" card say the same.

- **Older backend.** No higher minimum contract: `auto` exists from 1.93.0, and a backend that takes no draft in
  `rules` records `auto` there as a question (its contract: "In the rules area auto is a question"), so the page
  works as before until the backend that drafts there is deployed. Deploy order: worker, backend, then this frontend.
- The stand-in never reads a question's body, so it needed no change.

