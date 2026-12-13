# Artifacts, drafts and checks

What the game master creates: artifacts written by hand, drafts saved from a conversation through the save
confirmation, and the two checks on them, a rule against the rules in play and an artifact's balance.

## Write an artifact by hand

Public contract 1.42.0 (the minimum backend contract too: the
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
  answers the three routes (two character sheets and an item); the demo backend
  keeps artifacts in memory with the backend's checks.

## See, edit and delete artifacts from the profile menu

"Artefatos" (`/artifacts`, `src/app/(signed-in)/artifacts/page.tsx`) is in the profile menu and in the library tabs.
It lists the current campaign's artifacts, the same list as the campaign's tab: both draw `ArtifactList`
(`src/components/artifacts/ArtifactList.tsx`), with the type chips, the pages, "Novo artefato" and "Exportar".

- Each of the campaign's own rows has "Editar" and "Excluir" beside its link (`ItemList`'s `actions`; on a phone and in
  the grid they go under the name). "Editar" opens the artifact's page with its editor already open (`?edit=1`,
  `ArtifactEditor`'s `startOpen`). "Excluir" asks first (`ArtifactDeleteAction`) and comes back to the same list, type
  and page. An artifact that came from another campaign only opens: it is edited in its own campaign.
- A row's pill says where the artifact is valid: "Campanha" or "Sistema".
- Opened from this list (`from=artifacts`), the artifact's page, the form's "Cancelar" and the page a save opens lead
  back to it. With no current campaign the page says so and links to the campaigns.

## Where an artifact is valid: the campaign or the whole system

Public contract 1.99.0. Every artifact has a `scope` (`src/artifact-scope.ts`): `campaign`, only its campaign's chats
consult it, or `system`, every campaign of its system consults it, the ones created later too.

- `ArtifactScopeField` ("Onde este artefato vale": "Só nesta campanha", the default, or "No sistema inteiro", with a line
  that says what the choice gives) is on the save card, on a new artifact's form and, as the section "Onde vale"
  (`ArtifactScopeSection`, saved by `scopeAction`), on the artifact's page.
- `PUT /api/v1/campaigns/{campaignId}/artifacts/{artifactId}/scope` sets it (`setScope`). It makes no new version. A
  creation and a saved draft send `scope` only when it is `system`.
- In another campaign, the artifact counts as system material: it is cited under "Sistema" and listed as
  "Compartilhado de {campaign}", read-only. In its own campaign it stays campaign material.
- "Compartilhamento" (chosen campaigns) shows only while the scope is `campaign`; the campaigns chosen there are kept
  and count again when the artifact goes back to "Só nesta campanha".
- Deploy order: the backend, then this frontend. The worker does not change.

## Save a draft through the save confirmation

Public contract 1.48.0 (the minimum backend
contract too: the save routes and `saving` are new; deploy the backend, then this frontend).

- **The card.** `SaveConfirmation` (`src/components/conversation/SaveConfirmation.tsx`) under a draft that is done and
  neither stopped nor silent (never while it streams), after the turn's actions: a surface card with a 1px accent
  outline, "Salvar como artefato?", the bordered name and record type fields (`SystemForm.module.css`; the type list is
  every core and approved type of the system, `saveTypes` from `conversation-pages.tsx` through
  `artifactTypeOptions`, starting empty without a proposed type), then "Editar conteúdo" (`aria-pressed`; the draft
  becomes a bordered textarea in place, `SaveContentField`), "Salvar" (solid, with its spinner) and "Agora não". The
  proposal comes from `done.proposal` (`parseDone`), the state from a stored turn's `saving` (`savingOf`). A streamed
  draft's card is said after the draft in the polite region; focus stays in the composer. Under the title one muted
  sentence (`conversation.save.hint`, the card's description) says what saving gives: the artifact can be edited
  later and becomes a source of the chats, and that the GM chooses whether it is valid in this campaign only or in the
  whole system (`scope`, the section above).
- **Saving.** `saveDraft` posts `{name, recordType, content?, scope?}` (the content only when edited, the scope only when `system`) to the relay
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

## Check a rule against the rules in play

Public contract 1.64.0. A rule artifact's page (its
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

## Check a rule before it is saved

Public contract 1.65.0. The conflict rows are one component,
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
  editor itself still never closes. Every save of a rule sends the newest `ruleCheckId`, waiting only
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

## Check an artifact's balance against content of the same level

Public contract 1.66.0. The
page of an artifact of its own campaign whose newest version is of an offered type (`balanceOffered` in
`record-types.ts`: the core item, spell and creature, and every approved type; never a rule, note, encounter, dungeon
or character sheet) has "Equilíbrio" (`BalanceCheckSection`) after "Conflitos", on every version shown: before any
check one sentence and "Verificar equilíbrio"; pending "Comparando com o conteúdo do mesmo nível…", the page read
again every 5 s (`useRefreshWhileMoving`), with no pill until the check has shown pending for 90 s (`STUCK_MS`), when
"Verificar de novo" comes back; done, its result (`BalanceCheckResult`, reusable by the save card's check, below): a verdict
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

## Check a finished draft's balance on its save card

Public contract 1.67.0. While a draft's save
card has an offered type (`balanceOffered`; a type not chosen yet is not one), `DraftBalanceCheck` compares its name,
type and content (no fields) with the content of the same level in scope: when the card appears, when the type becomes
an offered one or changes to another offered one, and when the GM leaves "Editar conteúdo" with the content changed
since the last check. "Equilíbrio" shows in the card's result area (the `checks` slot, beside `DraftRuleCheck`; a rule
is never offered, so one of the two shows at most): pending "Comparando com o conteúdo do mesmo nível…", the artifact page's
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
