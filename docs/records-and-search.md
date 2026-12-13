# Records, ontology and library search

Searching the library, and the structured records extracted from materials: the core vocabulary of record types,
browsing records, records in search, ontology proposals and terms, correcting and deleting a record.

## Search the library

Public contract 1.28.0 (the minimum backend contract too).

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

## The core vocabulary in every system

Public contract 1.33.0 (the minimum backend contract too).

- **Two more tabs** on a system's page, after "Materiais": "Registros" and "Propostas de ontologia" (`?tab=records`,
  `?tab=proposals`; any other value is the campaigns tab). Each tab is a link, so each is reached and opened from the
  keyboard.
- **"Registros"** lists the system's record types through `listRecordTypes` (`src/server/library.ts`, the backend's
  `GET /api/v1/systems/{id}/record-types` with `limit` and `offset`): the eight core types first, in their fixed order.
  A row (`recordTypeRow`, `systems/rows.ts`) is a core type's name in the interface's language
  (`systems.recordTypes.<core>`: Regra, Magia, Item, Criatura, Ficha de personagem, Encontro, Masmorra, Nota; Rule,
  Spell, Item, Creature, Character sheet, Encounter, Dungeon, Note), never its stored name, and its record count
  ("1 registro", "N registros"). A row opens nothing until the records list exists and offers no action: a
  core type can be neither renamed nor removed. The list is paged and has its own "Exibição" view (`recordTypes` in
  the view cookie).
- **"Propostas de ontologia"** reads nothing and says in one sentence that there is nothing to review yet (the
  proposals themselves are in "Ontology proposals and terms", below).
- Strings `systems.page.records`, `.proposals`, `.recordTypeList`, `.noRecordTypes`, `.noProposals`,
  `.recordsOne`, `.recordsOther`, `systems.recordTypes.*`, and the category `errors.categories.ontology` with
  `errors.codes.ontology.core_record_type`, `.record_type_name_invalid` and `.record_type_name_taken`, in pt-BR and
  en. The stand-in backend answers the eight core types, none with records.
- Deploy order: backend → frontend.

## Records found by type

Public contract 1.34.0 (the minimum backend contract too).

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

## Browse records

Public contract 1.35.0 (the minimum backend contract too).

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

## Records in library search

Public contract 1.36.0 (the minimum backend contract too).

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
  (`RecordFields`, shared with the record page of "Browse records") and its references (`RecordReferences`, whose `ground` is now
  `{kind: 'record', systemId, recordId}` or `{kind: 'scope', campaignId}`), each opening the source view on the scope's
  ground with the record's passages marked. The way back is the search's address, labelled "Busca". A record outside
  the scope, or no current campaign, is "Não encontrado."; another failure is a notice under the header.
- Strings `search.type` and `search.allTypes` in pt-BR and en. The stand-in backend's search leads with the record
  "Fire Bolt" and answers it from the campaign as well.
- Deploy order: backend → worker → frontend.

## Ontology proposals and terms

Public contract 1.38.0 (the minimum backend contract too).

- The system page's last tab is "Ontologia" (`?tab=proposals`): "Propostas pendentes", the system's pending proposals
  (`listSystemProposals`, paged on `?page=`), then "Termos aprovados" (`listTerms`, an `ItemList` with its own
  "Exibição" key `terms`, paged on `?terms=`: `ListPaging.field`). Each says in one sentence when it is empty.
- `ProposalList` (`src/components/ProposalList.tsx`): a row shows the name, its kind, where it comes from ("De
  {material}", "material removido", and the system on a material in several), a term's definition and the examples
  with their pages, then "Aprovar", "Renomear" (an inline bordered field, then "Aprovar como"), "Mesclar" (a select of
  the system's record types or terms of the same kind, `mergeTargets`, then "Mesclar"; a search field from
  2026-12-12, below) and "Rejeitar". Every control
  is a button, a field or a select, so the row works from the keyboard; a decided row that held the focus hands it to
  the next row's first pill.
- `decideProposalAction` (`src/app/(signed-in)/proposal-actions.ts`) posts the decision on the version read
  (`decideProposal`), then `flash()`, `revalidatePath` of the system's and the material's pages and `refresh()`. A
  stale answer shows "Este item mudou em outra aba." with "Ver a versão atual" (a refresh); any other refusal its
  text (`ontology.name_taken`, `ontology.name_invalid`, `ontology.merge_target_invalid` are new texts).
- A material's page lists its pending proposals after the quality report (`listMaterialProposals`, paged on
  `?proposals=`), with the same decisions; nothing shows while none is pending.
- The stand-in and the demo backend answer proposals and terms.

### Approve all, and a suggestion for each conflict

Public contract 1.96.0 (the minimum backend contract too). Added on 2026-12-12.

- "Aprovar todas" sits above the proposals on the system's "Ontologia" tab and on a material's page, whenever at least
  one is pending (`ProposalList`'s `approveAll`; `approveAllTexts` in `src/app/(signed-in)/systems/rows.ts`). It opens
  a `ConfirmationDialog` (`confirmTone="solid"`: nothing is removed) that names how many will be approved, the list's
  whole total and not the page's; past 200 it says "As 200 propostas mais antigas, das {total} pendentes", since the
  backend approves at most 200 a call (`APPROVE_ALL_MOST`).
- `approveAllProposalsAction` (`src/app/(signed-in)/proposal-actions.ts`) posts `scope` (`material` or `system`) and
  `id` to `approveAllProposals` (`POST /api/v1/materials/{id}/proposals/approvals` or
  `/api/v1/systems/{id}/proposals/approvals`, no body), which answers `{ approved, conflicts, remaining }`. The toast
  is built from the three counts ("12 aprovadas. 2 precisam da sua decisão: uma sugestão aparece em cada uma.", with
  "Outras {n} ficaram para a próxima vez…" when `remaining` is not zero), `success` when nothing waits and `info`
  otherwise; then the same `revalidatePath` and `refresh()` as a single decision. A refusal shows under the pill.
- A conflict is a proposal whose name is taken (`ontology.name_taken`): it stays pending and the backend asks the
  model how to resolve it. Each proposal carries `advice` (null for none): `state` (`pending`, `ready`, `failed`),
  `action` (`rename`, `merge`, `reject`), `name`, `targetId`, `targetName` and `reason`. `adviceItem` (`rows.ts`)
  turns it into what the row shows: `pending` is "Buscando uma sugestão…"; `ready` is "Sugestão: renomear para «X»",
  "mesclar em «Y»" or "rejeitar", the reason, and "Aplicar sugestão"; `failed` is one quiet line. A ready advice its
  button could not post (a rename without a name, a merge without a target) reads as failed. A proposal without
  `advice` (an older backend) or with a state unknown here shows nothing.
- "Aplicar sugestão" posts to `decideProposalAction` exactly what the row's own controls would (`decision=rename` with
  `name`, `decision=merge` with `target`, `decision=reject`) on the version read, so a stale version and a refusal
  show by the row as they do for the pills. The four pills stay under the suggestion.
- While any row on the page has a pending advice, `ProposalList` reads the page again every 5 s
  (`useRefreshWhileMoving`, the hook a material's page uses while it is processed: only while the tab is visible and
  online); once none is pending it stops. The suggestion sits in a polite live region that is there from the pending
  state on, so its arrival is announced.
- The stand-in answers the term "PV" with a ready advice (reject: "PV" is already another name of the approved term
  "Pontos de Vida", and a term whose name is in use cannot be merged) and an approval of every proposal with
  `{ approved: 1, conflicts: 1, remaining: 0 }`.
- Deploy order: worker → backend → frontend.

### What the proposals are: the explanation and "Como funciona?"

Added on 2026-12-12, after the owner found that the step lacked clarity for a GM who arrives when a file has just
been read. No contract change.

- `ProposalsHeader` (`src/components/ProposalsHeader.tsx`) stands above the list on both screens while something is
  pending: the section's `h2`, "Como funciona?" beside it (a quiet pill with the help icon, described by the
  heading), and one or two lines that say what the proposals are and that they can wait
  (`systems.proposals.introSystem`, `.introMaterial`). An empty "Ontologia" tab keeps its plain heading and its
  empty-state sentence.
- "Como funciona?" starts the interactive guide `ontology` (`src/components/guides/guides.ts`) on the page itself.
  Its seven steps point at the page's own parts (`data-guide`: `proposals-intro`, the first row of `proposals`,
  `proposal-actions`, `approve-all`, `proposals-help`): what a proposal is, how to read a row, what approving is
  for, the four decisions, a name already in use, "Aprovar todas" with "Aplicar sugestão", and that deciding can
  wait. The guide is `contextual`: the guides menu does not list it, and ending it says "«Como funciona?» o abre de
  novo" (`guides.stoppedHere`). The `records` guide's last two steps say the same in short and point at the button.
- What the texts state, checked against the backend's `docs/knowledge.md` and `docs/conversations.md`: an approved
  type's records are extracted when a material of the system is read (a new file, or "Reprocessar"; approving does
  not read anything again), and then show in search and in answers; an approved term is recognised in questions, by
  its aliases too; a merged term becomes an alias, a merged type creates nothing; a rejected proposal is not raised
  again by the same material; pending proposals wait with no effect on reading, search or answers.
- A material's page says, in a notice under its actions, how many proposals the file made, with "Ver as propostas"
  (`#material-proposals`): the list is the page's last part, under the quality report. The bell's line for a
  material that was read now says what to do ("… foi lido e precisa de revisão: confira o relatório e aceite para
  usá-lo nas respostas."), and the `material` guide's last step mentions the proposals and the button.
- A name already in use (`ontology.name_taken`) says what to do next in the row, by the decision that was refused
  (`feedback.proposal.nameTakenApprove`, `.nameTakenRename`, `.nameTakenMerge`): rename or reject; the backend
  refuses the merge of a term whose name is in use, whatever the target, so such a term's "Mesclar" offers no target
  and says why (`mergeRefused` in `systems/rows.ts`, `systems.proposals.mergeTaken`).

### The merge choice searches as the GM types

Added on 2026-12-12. No contract change, no dependency.

- `TargetCombobox` (`src/components/TargetCombobox.tsx`) replaces the merge form's `<select>`: a bordered field
  with the WAI-ARIA combobox pattern (the field keeps the focus, `aria-activedescendant` names the option the
  arrows are on, a `listbox` popover under it). `matchingOptions` compares without regard to case or accents
  (`searchForm`: NFD, marks removed, lower case), names that start with the text first, then names that hold it;
  an empty text lists all. Enter or a press chooses; Esc closes the list and, once closed, gives the form up (the
  focus goes back to "Mesclar", as "Cancelar" does). "Nada encontrado." is a status under the field.
- Only a chosen option counts: its id is the hidden `target` the form posts to `decideProposalAction`, as before;
  typing after a choice withdraws it, and "Mesclar" is unavailable until one is chosen.
- The options are the whole list, read on the server (`mergeTargets`: every page of the system's record types and
  of its terms, 50 a call, at most 20 calls each, so up to 1,000 of each), so the search in the browser hides no
  target below that bound.

## Records of approved types

Public contract 1.39.0; the minimum backend contract stays 1.38.0,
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

## Correct a record

Public contract 1.40.0 (the minimum backend contract too: a record's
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
- The stand-in answers both `PATCH` routes with the record at version 1; the demo backend corrects its records in memory, refuses the limits as the backend does, and
  answers a save on an old version (two tabs) as stale; a name with "outra aba" in it plays another tab saving first.

## Delete a record

Public contract 1.41.0 (the minimum backend contract too: the two `DELETE`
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
