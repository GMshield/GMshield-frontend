# Uploads and materials

How a file gets from the game master's computer into the library and what can be done with it afterwards: the
resumable upload and its relay, the guided upload and the tray, page pictures with their text layer, the quality
report and review, photo sets, where a material belongs, replacing, deleting and downloading it.

## Resumable upload

Architecture decision AD-16. The browser talks tus 1.0.0 to this site's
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
  an `UploadError` with the status and the problem detail, for `errorText`. The dialog and the tray are in the
  next section.

## The guided upload and the upload tray

Public contract 1.5.0.

- "Adicionar Arquivo" opens `UploadDialog`: a 560px native `<dialog>` (`--width-upload-dialog`) built like
  `ConfirmationDialog` (`showModal()`, Tab kept inside, Esc closes and is marked handled, focus back to
  "Adicionar Arquivo", or to the handle when the sidebar is closed). Under 1280px it closes the sidebar
  sheet first; it never opens another dialog. "Passo N de 3": the files, what they are (`kind`), where
  they belong (the current campaign, or its system; nothing without a campaign); then the progress.
  The language is not asked: every upload sends `detect` (`UPLOAD_LANGUAGE`), which the backend stores as no
  language. Nothing identifies it: OCR reads Portuguese and English together, and search does not filter by
  language. Each choice is a full-width radio row with its explanation. Each file becomes its own material with the same answers, sent one after another as tus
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

## Page pictures with a text layer

Public contract 1.8.0.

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

## The quality report and the GM's review

Public contract 1.9.0.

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
  material that needs review. That is now the bell's: every material that needs
  review or failed is listed under it, and a toast says so when one appears during the visit. From 2026-12-12 the
  line says what to do next: "{name} foi lido e precisa de revisão: confira o relatório e aceite para usá-lo nas
  respostas."

## Photos as the pages of one material

Public contract 1.10.0.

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

## Where a material belongs

Public contract 1.21.0. A material belongs to one campaign or to one or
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

## Replace a material

Public contract 1.23.0. A material shows its current version (the newest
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
  beside it). There is no kind or place step; the material keeps its own. The tray pairs the new version's
  row with the material as for any upload. Closing it gives focus back to "Substituir".
- New codes `material.version_in_progress` and `material.not_ready`, in both catalogues. The stand-in backend's
  materials carry `serving: null`; an accepted (or moved) one is ready with `actions: ['reprocess']`, and a reprocess
  answers a new version `waiting` with the 444 pages of the accepted one serving.

## Delete a material, remove a previous version

Public contract 1.24.0. `Material.superseded`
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

## Download the original of a material

Public contract 1.75.0. A material's page shows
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
- `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.75.0 (then 1.76.0). The stand-in's book has a PDF original, and `.../original` answers a
  one-page PDF named "Livro do Jogador.pdf".
- Deploy order: the backend (public contract 1.75.0) first, then the frontend: its minimum contract is 1.75.0, so its
  health check reports unhealthy against a 1.74.0 backend.
