# Systems and campaigns

The library's two containers: game systems and campaigns (create, edit, archive, delete, switch), a campaign's party,
and the item encyclopedia of a campaign.

## Systems

Public contract 1.17.0. "Sistemas" lists, creates and edits the GM's systems;
deleting one is the next section.

- `src/server/library.ts` gains `listSystems`, `getSystem`, `createSystem`, `changeSystem` (`PATCH` with the version
  the form was read at) and `listCampaigns` (a system's campaigns); `listMaterials` takes `system` to list a system's
  materials (attached to it or to one of its campaigns).
- `/systems`: the title "Sistemas", one solid pill "Novo sistema", and the systems newest first, each row its name
  and edition, opening `/systems/<id>`. Empty, one sentence says what a system holds ("Um sistema reúne as campanhas e
  os materiais de um jogo.") and "Novo sistema" is the only action.
- Lists (`src/components/ItemList.tsx`, a client component): the server gives the rows of one page, and `Pager`
  under them (and a small one in the toolbar) links to the others (`?page=`). There is no
  "Carregar mais" pill; see [Paged lists](ui-patterns.md#paged-lists).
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
  `aria-current="page"`. The campaigns tab lists the system's campaigns in use, each opening its page; the
  materials tab lists its materials in every state but `superseded` and `discarded`, each with its state pill and
  opening `/files/<id>`. An empty tab says so in one sentence. Another owner's id, an unknown one or a malformed one
  is the single "Não encontrado." page. A new name shows in the list and in the context bar on their next load.
- The stand-in backend lists the starter system (no edition, no description, version 0) with its one campaign,
  creates "D&D" 5.2.1, and answers an edit with the starter system at version 1.

## Delete a system

Public contract 1.18.0. `src/server/library.ts` gains `systemDeletion`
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

## Campaigns and the campaign switcher

Public contract 1.19.0. "Minhas Mesas" lists, creates,
renames, archives and restores the GM's campaigns, and the switcher makes one current; deleting a campaign is the section after
this one.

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
  settings; today the scope panel's controls, see [The scope panel](conversations.md#the-scope-panel)), conversations (the campaign's conversation with its question count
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

## Delete a campaign

Public contract 1.20.0. `src/server/library.ts` gains `campaignDeletion`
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

## The party's size and level

Public contract 1.61.0. A campaign's overview shows "Jogadores" and "Nível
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

## The item encyclopedia

Public contract 1.62.0. A campaign's page gets a last tab, "Enciclopédia de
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
