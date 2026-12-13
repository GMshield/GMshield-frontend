import type { components } from '@/server/backend/generated/public';
import { fetchRenewing } from '@/client/session-renewal';

/**
 * The browser's side of the conversation (Story 2.4), towards this site only: a question is posted to the relay
 * `POST /api/v1/campaigns/{id}/turns`, and a turn's answer is read from `GET /api/v1/turns/{id}/events` with
 * `EventSource`. Story 2.6: a turn's answer is stopped with `POST /api/v1/turns/{id}/stop`, and a stream the page
 * reopens itself names the last event id in its address. Story 2.7: a page a turn's reference names is read from
 * `GET /api/v1/turns/{id}/references/{number}/pages/{page}`, and its picture from `.../picture`. The indexing notice
 * reads the count of passages still being prepared for search, and of those that could not be, from
 * `GET /api/v1/conversations/current`. Story 3.10: a question names the conversation it continues, or the area of the
 * new one it starts. Story 3.11: a finished answer is dismissed with `PUT /api/v1/turns/{id}/dismissal`, and its
 * dismissal undone with `DELETE` on the same path. Story 3.12: a done answer is saved with
 * `PUT /api/v1/turns/{id}/bookmark` and removed with `DELETE` there, and the saved answers are read a page at a time
 * from `GET /api/v1/saved-answers`. Story 5.3 part A: a question names its kind, a question or a draft. Story 5.4 part A:
 * a finished draft's `done` carries its proposal, a stored turn its save state, a draft is saved as an artifact with
 * `POST /api/v1/turns/{id}/artifact`, and its save is declined with `PUT /api/v1/turns/{id}/save-decline` and offered
 * again with `DELETE` there. The relays reach the backend; the browser never does.
 */

/**
 * The areas of the sidebar a conversation belongs to (Story 3.10), in the sidebar's order: Consultas, then the creation
 * assistants (all but `rules` from contract 1.93.0). The character assistant's word is `character-creation`:
 * `characters` is the library's page of the campaign's characters.
 */
export const AREAS = ['questions', 'rules', 'stories', 'character-creation', 'monsters', 'encounters'] as const;
export type Area = (typeof AREAS)[number];

/** What a turn is (Story 5.3 part A): a question, or a draft written from the sources. */
export const TURN_KINDS = ['question', 'draft'] as const;
export type TurnKind = (typeof TURN_KINDS)[number];

/**
 * How a turn is asked (contract 1.93.0): as one of the kinds, or `auto`, which leaves it to the service to tell a
 * question from a request for content. The interface asks `auto` wherever a draft may be written; the turn's `done`
 * event says what it became.
 */
export type AskedKind = TurnKind | 'auto';

/**
 * Where a question goes (Story 3.10): the conversation it continues, else a new one of `area`. Story 5.3 part A: and
 * what it asks for (`kind`; absent: a question).
 */
export type QuestionTarget = { readonly conversationId?: string | null; readonly area?: Area; readonly kind?: AskedKind };

/** A conversation's stored turn with its events, as the server read it (Story 3.10). */
export type StoredTurn = components['schemas']['StoredTurn'];

/** A recorded turn, as the relay answers it. */
export type AskedTurn = { readonly id: string; readonly conversationId: string; readonly language: string | null };

export type AskResult = { readonly ok: true; readonly turn: AskedTurn } | { readonly ok: false; readonly problem: unknown };

/** The problem used when the relay does not answer or answers something else: the generic "unavailable" text. */
const UNAVAILABLE = { status: 503, category: 'server', code: 'server.unavailable', params: {} } as const;

function isTurn(value: unknown): value is AskedTurn {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const turn = value as Record<string, unknown>;
  return typeof turn.id === 'string' && typeof turn.conversationId === 'string'
    && (turn.language === null || typeof turn.language === 'string');
}

/**
 * Posts a question on the campaign; answers the turn, or the problem the relay answered. Story 3.10: in the
 * conversation `target` names, else in a new one of its area (without either, the campaign's latest questions one).
 * Story 5.3 part A: with the target's `kind` when it has one (a draft is asked only in the questions area).
 */
export async function postQuestion(campaignId: string, question: string, target: QuestionTarget = {}): Promise<AskResult> {
  const where = target.conversationId ? { conversationId: target.conversationId } : target.area === undefined ? {} : { area: target.area };
  const kind = target.kind === undefined ? {} : { kind: target.kind };
  try {
    const response = await fetchRenewing(`/api/v1/campaigns/${encodeURIComponent(campaignId)}/turns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, ...where, ...kind }),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.status === 201 && isTurn(body)) {
      return { ok: true, turn: body };
    }
    return { ok: false, problem: body ?? UNAVAILABLE };
  } catch {
    return { ok: false, problem: UNAVAILABLE };
  }
}

/**
 * The address of a turn's event stream; with `lastEventId` (Story 2.6), a reopened stream that resumes after that
 * event (`?lastEventId=`, which the relay forwards as `Last-Event-ID`).
 */
export function turnEventsUrl(turnId: string, lastEventId?: string | null): string {
  const base = `/api/v1/turns/${encodeURIComponent(turnId)}/events`;
  return lastEventId ? `${base}?lastEventId=${encodeURIComponent(lastEventId)}` : base;
}

/**
 * Asks to stop a turn's answer (Story 2.6). True when the relay answered 204 (also for an answer that had ended);
 * false otherwise, the answer then going on until its own end.
 */
export async function stopTurn(turnId: string): Promise<boolean> {
  try {
    const response = await fetchRenewing(`/api/v1/turns/${encodeURIComponent(turnId)}/stop`, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    return response.status === 204;
  } catch {
    return false;
  }
}

/** What a dismissal or its undo gave (Story 3.11): done (204), or the problem the relay answered. */
export type DismissalResult = { readonly ok: true } | { readonly ok: false; readonly problem: unknown };

/**
 * Dismisses a turn's answer (`dismiss`, PUT) or undoes its dismissal (`restore`, DELETE) (Story 3.11). Done when the
 * relay answered 204 (also when nothing changed); otherwise the problem it answered, or the generic "unavailable" one.
 */
export async function setDismissal(turnId: string, action: 'dismiss' | 'restore'): Promise<DismissalResult> {
  try {
    const response = await fetchRenewing(`/api/v1/turns/${encodeURIComponent(turnId)}/dismissal`, {
      method: action === 'dismiss' ? 'PUT' : 'DELETE',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (response.status === 204) {
      return { ok: true };
    }
    const body: unknown = await response.json().catch(() => null);
    return { ok: false, problem: body ?? UNAVAILABLE };
  } catch {
    return { ok: false, problem: UNAVAILABLE };
  }
}

/**
 * Saves a done turn's answer (`save`, PUT) or removes it from the saved answers (`remove`, DELETE) (Story 3.12). Done
 * when the relay answered 204 (also when nothing changed); otherwise the problem it answered, or the generic
 * "unavailable" one.
 */
export async function setBookmark(turnId: string, action: 'save' | 'remove'): Promise<DismissalResult> {
  try {
    const response = await fetchRenewing(`/api/v1/turns/${encodeURIComponent(turnId)}/bookmark`, {
      method: action === 'save' ? 'PUT' : 'DELETE',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (response.status === 204) {
      return { ok: true };
    }
    const body: unknown = await response.json().catch(() => null);
    return { ok: false, problem: body ?? UNAVAILABLE };
  } catch {
    return { ok: false, problem: UNAVAILABLE };
  }
}

/**
 * Where a draft's save confirmation stands (Story 5.4 part A, `TurnSaving`): offered (the card shows), declined ("Agora
 * não": "Salvar como artefato" stays on the turn), or saved as the artifact `artifactId`.
 */
export type SaveState = components['schemas']['TurnSaving']['state'];
export type Saving = { readonly state: SaveState; readonly artifactId: string | null };

const SAVE_STATES: readonly SaveState[] = ['offered', 'declined', 'saved'];

/** A stored turn's save state (Story 5.4 part A); null when it has none (not an offered draft) or it is not one. */
export function savingOf(stored: StoredTurn): Saving | null {
  const saving = (stored as { saving?: unknown }).saving;
  if (typeof saving !== 'object' || saving === null) {
    return null;
  }
  const { state, artifactId } = saving as Record<string, unknown>;
  const known = SAVE_STATES.find((word) => word === state);
  if (known === undefined) {
    return null;
  }
  const id = typeof artifactId === 'string' && artifactId !== '' ? artifactId : null;
  return known === 'saved' && id === null ? null : { state: known, artifactId: known === 'saved' ? id : null };
}

/**
 * What a draft is saved as (Story 5.4 part A): its name, its record type's key, and its content when it was edited; from
 * Story 7.5 part B the newest check of the rule made before the save, and a record the new artifact overrides; from
 * Story 7.6 part B the newest balance check of its content made before the save.
 */
export type DraftSave = {
  readonly name: string;
  readonly recordType: string;
  /** Contract 1.99.0: sent only for the whole system; absent, the artifact is its campaign's. */
  readonly scope?: 'system';
  readonly content?: string;
  readonly ruleCheckId?: string;
  readonly overrides?: string;
  readonly balanceCheckId?: string;
};

/** What a save gave (Story 5.4 part A): the artifact's id and name (201), or the problem the relay answered. */
export type DraftSaveResult =
  | { readonly ok: true; readonly artifactId: string; readonly name: string }
  | { readonly ok: false; readonly problem: unknown };

/**
 * Saves a done draft as an artifact of its conversation's campaign (Story 5.4 part A): its name and type, and its
 * content only when the GM edited it (absent, the backend takes the draft's text as stored). The artifact's id and name
 * when the relay answered 201; otherwise the problem it answered, or the generic "unavailable" one.
 */
export async function saveDraft(turnId: string, save: DraftSave): Promise<DraftSaveResult> {
  try {
    const response = await fetchRenewing(`/api/v1/turns/${encodeURIComponent(turnId)}/artifact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(save),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.status === 201 && typeof body === 'object' && body !== null) {
      const { id, name } = body as Record<string, unknown>;
      if (typeof id === 'string' && typeof name === 'string') {
        return { ok: true, artifactId: id, name };
      }
    }
    return { ok: false, problem: response.status === 201 ? UNAVAILABLE : (body ?? UNAVAILABLE) };
  } catch {
    return { ok: false, problem: UNAVAILABLE };
  }
}

/**
 * "Agora não" on a draft's save confirmation (`decline`, PUT) or "Salvar como artefato", which offers it again
 * (`reopen`, DELETE) (Story 5.4 part A). Done when the relay answered 204 (also when nothing changed); otherwise the
 * problem it answered, or the generic "unavailable" one.
 */
export async function setSaveDecline(turnId: string, action: 'decline' | 'reopen'): Promise<DismissalResult> {
  try {
    const response = await fetchRenewing(`/api/v1/turns/${encodeURIComponent(turnId)}/save-decline`, {
      method: action === 'decline' ? 'PUT' : 'DELETE',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (response.status === 204) {
      return { ok: true };
    }
    const body: unknown = await response.json().catch(() => null);
    return { ok: false, problem: body ?? UNAVAILABLE };
  } catch {
    return { ok: false, problem: UNAVAILABLE };
  }
}

/** A saved answer, as the relay lists it (Story 3.12). */
export type SavedAnswer = components['schemas']['SavedAnswer'];

/** A page of the saved answers (Story 3.12), or the problem the relay answered. */
export type SavedPageResult =
  | { readonly ok: true; readonly items: readonly SavedAnswer[]; readonly total: number }
  | { readonly ok: false; readonly problem: unknown };

/** Reads `limit` saved answers from `offset`, the newest saved first, with the list's total (Story 3.12). */
export async function loadSavedAnswers(offset: number, limit: number): Promise<SavedPageResult> {
  try {
    const response = await fetchRenewing(`/api/v1/saved-answers?limit=${limit}&offset=${offset}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.status === 200 && typeof body === 'object' && body !== null && Array.isArray((body as { items?: unknown }).items)) {
      const page = body as { readonly items: readonly SavedAnswer[]; readonly total?: unknown };
      return { ok: true, items: page.items, total: typeof page.total === 'number' ? page.total : page.items.length };
    }
    return { ok: false, problem: body ?? UNAVAILABLE };
  } catch {
    return { ok: false, problem: UNAVAILABLE };
  }
}

/** One field of a cited record (Story 4.3 part C, `TurnReferenceField`): its name and its value. */
export type ReferenceField = Readonly<components['schemas']['TurnReferenceField']>;

/**
 * A source reference of a finished answer, as the `done` event carries it (Story 2.5, `TurnSourceReference`): one cited
 * place (`kind` passage), or (Story 4.3 part C) one cited record (`kind` record), with its name, core type and fields
 * as they were when the answer was written, placed at its first page. Both name a material, a page and passages, which
 * the contract leaves optional only for an artifact's reference (`ArtifactReference`, contract 1.43.0).
 */
export type SourceReference = Readonly<Omit<components['schemas']['TurnSourceReference'], 'kind' | 'materialName' | 'page'
  | 'sectionPath' | 'passageIds' | 'fields' | 'artifactId' | 'artifactVersion'>> & {
  readonly kind: 'passage' | 'record';
  readonly materialName: string;
  readonly page: number;
  readonly sectionPath: readonly string[];
  readonly passageIds: readonly string[];
  readonly fields?: readonly ReferenceField[];
};

/**
 * Story 5.1 part B: a cited artifact's reference (`kind` artifact, contract 1.43.0): the artifact's id, the version the
 * answer cited, its record type, name and fields as they were then (never its content), and its tier. It names no
 * material, page or passage: it opens the artifact's page, never the source view.
 */
export type ArtifactReference = {
  readonly number: number;
  readonly kind: 'artifact';
  readonly artifactId: string;
  readonly artifactVersion: number;
  readonly recordType: string;
  readonly name: string;
  readonly fields: readonly ReferenceField[];
  readonly removed: boolean;
  readonly tier?: Tier;
};

/** Any reference of a finished answer: a cited place's, a cited record's or (Story 5.1 part B) a cited artifact's. */
export type TurnReference = SourceReference | ArtifactReference;

/** Whether a reference is a cited artifact's (Story 5.1 part B). */
export function isArtifactReference(reference: TurnReference): reference is ArtifactReference {
  return reference.kind === 'artifact';
}

/**
 * A cited record's reference (Story 4.3 part C): its record's id, name, core type and fields. The type is a core key
 * the contract names, or (from a newer backend) a key this interface does not know yet, shown as it is.
 */
export type RecordReference = Omit<SourceReference, 'recordType'> & {
  readonly kind: 'record';
  readonly recordId: string;
  readonly name: string;
  readonly recordType: string;
  readonly fields: readonly ReferenceField[];
};

/** Whether a reference is a cited record's (Story 4.3 part C); else it is a cited place's. */
export function isRecordReference(reference: TurnReference): reference is SourceReference & RecordReference {
  return reference.kind === 'record';
}

/**
 * A citation of the answer: a passage id at a code-point offset of the answer's text (`TurnCitationEvent`), or (Story
 * 4.3 part C) a record id.
 */
export type Citation =
  | { readonly passageId: string; readonly recordId?: undefined; readonly offset: number }
  | { readonly recordId: string; readonly passageId?: undefined; readonly offset: number };

/** A tier of the campaign's scope, as the backend labels a source (Story 3.7). */
export type Tier = NonNullable<components['schemas']['TurnSourceReference']['tier']>;

/** The tiers the backend writes on a reference, in tier order. */
export const TIERS: readonly Tier[] = ['campaign', 'system', 'other'];

/**
 * A tier word of a turn's `tier` event (`TurnTierEvent`): a tier of the scope (Story 3.7), or `model` (Story 3.8), which
 * starts a part from the model's own knowledge, or `own` (contract 1.98.0), which starts a part that holds the GM's own
 * content, or `roll` (contract 1.100.0), which says the text holds dice the app rolled. A reference never carries
 * `model`, `own` or `roll`.
 */
export type TurnTier = components['schemas']['TurnTierEvent']['tier'];

/** The tier word of a part from the model's own knowledge (Story 3.8). */
export const MODEL_TIER = 'model' satisfies TurnTier;

/**
 * The tier word of a part that holds the GM's own content (contract 1.98.0): what the GM stated or dictated, written
 * with no source. In an answer it opens the paragraph that says what the GM said earlier in the conversation; a written
 * draft carries it at offset 0 (in a draft, what has no source number is the GM's own).
 */
export const OWN_TIER = 'own' satisfies TurnTier;

/**
 * The tier word of a text that holds dice the app rolled (contract 1.100.0): at offset 0, once, for the whole text. It
 * starts no part and is drawn as no pill: one line under the text says it ({@link hasRolls}).
 */
export const ROLL_TIER = 'roll' satisfies TurnTier;

/** The tier words a turn's `tier` event may carry. */
export const TURN_TIERS: readonly TurnTier[] = [...TIERS, MODEL_TIER, OWN_TIER, ROLL_TIER];

/**
 * Whether a turn's tier events mark a part that has no source and still stays on screen: one from the model's own
 * knowledge (Story 3.8), one that holds the GM's own content (contract 1.98.0) or dice the app rolled (contract
 * 1.100.0). Such a turn is not silent.
 */
export function hasMarkedPart(tiers: readonly TierStart[]): boolean {
  return tiers.some((start) => start.tier === MODEL_TIER || start.tier === OWN_TIER) || hasRolls(tiers);
}

/** Whether a turn's text holds dice the app rolled (contract 1.100.0). */
export function hasRolls(tiers: readonly TierStart[]): boolean {
  return tiers.some((start) => start.tier === ROLL_TIER);
}

/**
 * The word of a tier pill for an entry the GM wrote (Story 7.2, the item encyclopedia): "Personalizado". It labels an
 * artifact in a list, never a turn's part or a reference, so it is no {@link TurnTier} and no turn event carries it.
 */
export const CUSTOM_TIER = 'custom';

/**
 * What a tier pill may read: a turn's tier word but {@link ROLL_TIER}, which is no part's label, or (Story 7.2)
 * {@link CUSTOM_TIER} for an entry the GM wrote.
 */
export type LabelTier = Exclude<TurnTier, typeof ROLL_TIER> | typeof CUSTOM_TIER;

/** A tier's version of the answer starts at a code-point offset of its text (Story 3.7, `TurnTierEvent`). */
export type TierStart = { readonly tier: TurnTier; readonly offset: number };

function isTier(value: unknown): value is Tier {
  return typeof value === 'string' && (TIERS as readonly string[]).includes(value);
}

function isTurnTier(value: unknown): value is TurnTier {
  return typeof value === 'string' && (TURN_TIERS as readonly string[]).includes(value);
}

/**
 * A finished draft's proposal (Story 5.4 part A, `TurnDraftProposal`, contract 1.47.0): the name and record type key the
 * worker suggested (null for none), which the save confirmation offers.
 */
export type Proposal = { readonly name: string; readonly recordType: string | null };

/**
 * The `done` event's data: its references, whether the GM stopped the answer (Story 2.6), whether the sources say
 * nothing (no reference, no part from the model's knowledge, no part of the GM's own content, and not stopped), and (Story 3.8) whether the turn's model
 * knowledge was on, as frozen when the question was asked. Story 5.4 part A: a finished draft's proposal, null when it
 * has none (and always on a stopped or silent turn).
 */
export type Done = {
  readonly stopped: boolean;
  readonly silent: boolean;
  readonly modelKnowledge: boolean;
  readonly references: readonly TurnReference[];
  readonly proposal: Proposal | null;
  /** What the turn is, as the event says (contract 1.93.0); null when it does not say (an older backend). */
  readonly kind: TurnKind | null;
};

/** A `done` event's proposal (Story 5.4 part A): a name that is a string, not blank, and a key or null; else none. */
function proposalOf(value: unknown): Proposal | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { name, recordType } = value as Record<string, unknown>;
  if (typeof name !== 'string' || name.trim() === '') {
    return null;
  }
  return { name, recordType: typeof recordType === 'string' && recordType !== '' ? recordType : null };
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isFields(value: unknown): value is ReferenceField[] {
  return Array.isArray(value) && value.every((field) => typeof field === 'object' && field !== null
    && typeof (field as Record<string, unknown>).name === 'string' && typeof (field as Record<string, unknown>).value === 'string');
}

function isReference(value: unknown): value is TurnReference {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const reference = value as Record<string, unknown>;
  // Story 5.1 part B: an artifact's reference names its artifact, its version and its record, and no place.
  if (reference.kind === 'artifact') {
    return Number.isInteger(reference.number) && (reference.number as number) >= 1
      && typeof reference.artifactId === 'string' && reference.artifactId !== ''
      && Number.isInteger(reference.artifactVersion) && (reference.artifactVersion as number) >= 1
      && typeof reference.name === 'string' && typeof reference.recordType === 'string' && reference.recordType !== ''
      && isFields(reference.fields) && typeof reference.removed === 'boolean'
      && (reference.tier === undefined || isTier(reference.tier));
  }
  const place = Number.isInteger(reference.number) && (reference.number as number) >= 1
    && typeof reference.materialName === 'string' && isStrings(reference.sectionPath)
    && Number.isInteger(reference.page) && isStrings(reference.passageIds) && typeof reference.removed === 'boolean'
    // Story 3.7: a tier is optional (none on a reference stored before it), and only one the backend writes.
    && (reference.tier === undefined || isTier(reference.tier));
  if (!place) {
    return false;
  }
  // Story 4.3 part C: a record's reference carries its record; a place's carries none of it.
  if (reference.kind === 'record') {
    return typeof reference.recordId === 'string' && typeof reference.name === 'string'
      // Any type key: a key this interface does not know is shown as it is, never dropped (no numbering gap).
      && typeof reference.recordType === 'string' && reference.recordType !== '' && isFields(reference.fields);
  }
  // A place's reference; one without a kind (a backend before contract 1.37.0) is a place's too.
  return reference.kind === 'passage' || reference.kind === undefined;
}

/** A well-formed reference with its kind: a reference that names none is a place's (Story 4.3 part C). */
function withKind(reference: TurnReference): TurnReference {
  return (reference.kind as string | undefined) === undefined ? { ...(reference as SourceReference), kind: 'passage' } : reference;
}

/**
 * Well-formed references, each with its kind (Story 2.5's rules): a reference that is not well formed is left out. Story
 * 5.4 part A: an artifact page's "Fontes" (a saved draft's references, in the same shape) reads them this way too.
 */
export function parseReferences(value: unknown): TurnReference[] {
  return Array.isArray(value) ? value.filter(isReference).map(withKind) : [];
}

/**
 * The data of a `done` event. Only what it carries is shown: a reference that is not well formed is left out, and an
 * answer with no reference left is silent, whatever the event said (no uncited text stays on screen), unless (Story 3.8)
 * the turn had a `model`, (contract 1.98.0) an `own` or (contract 1.100.0) a `roll` tier event (`markedPart`,
 * {@link hasMarkedPart}): that part is marked, so it stays. A stopped answer (Story 2.6) is
 * never silent: its partial text stays, marked stopped, with whatever references it has. `modelKnowledge` is true only
 * when the event says so. `kind` (contract 1.93.0) is what the turn became, for one asked as `auto`.
 */
export function parseDone(data: Record<string, unknown> | null, markedPart = false): Done {
  const stopped = data?.stopped === true;
  const modelKnowledge = data?.modelKnowledge === true;
  const references = parseReferences(data?.references);
  const kind = data?.kind === 'draft' || data?.kind === 'question' ? data.kind : null;
  if (stopped) {
    return { stopped, silent: false, modelKnowledge, references, proposal: null, kind };
  }
  if (data?.silent === true) {
    return { stopped, silent: true, modelKnowledge, references: [], proposal: null, kind };
  }
  const silent = references.length === 0 && !markedPart;
  return { stopped, silent, modelKnowledge, references, proposal: silent ? null : proposalOf(data?.proposal), kind };
}

/** The data of a `citation` event, or null when it is not one: a passage id or (Story 4.3 part C) a record id. */
export function parseCitation(data: Record<string, unknown> | null): Citation | null {
  if (data === null || !Number.isInteger(data.offset) || (data.offset as number) < 0) {
    return null;
  }
  const offset = data.offset as number;
  if (typeof data.passageId === 'string' && data.recordId === undefined) {
    return { passageId: data.passageId, offset };
  }
  if (typeof data.recordId === 'string' && data.passageId === undefined) {
    return { recordId: data.recordId, offset };
  }
  return null;
}

/**
 * The data of a `tier` event (Story 3.7), or null when it is not one: a tier word the backend writes (`model` too, Story
 * 3.8, and `own`, contract 1.98.0) at an offset from 0. A word this interface does not know is not one: the event is
 * ignored.
 */
export function parseTier(data: Record<string, unknown> | null): TierStart | null {
  if (!isTurnTier(data?.tier) || !Number.isInteger(data.offset) || (data.offset as number) < 0) {
    return null;
  }
  return { tier: data.tier, offset: data.offset as number };
}

/** How many code points a conversation's default name keeps (Story 3.10, the backend's `Conversations.DEFAULT_NAME`). */
export const DEFAULT_NAME = 60;

/**
 * A conversation's default name, as the backend gives it until it is renamed (Story 3.10): the first question's runs of
 * white space made one space, then its first {@link DEFAULT_NAME} code points, cut back to the last space when that
 * would split a word (a word longer than all of them is cut where they end).
 */
export function defaultName(question: string): string {
  const flat = question.replace(/\p{White_Space}+/gu, ' ').trim();
  const points = Array.from(flat);
  if (points.length <= DEFAULT_NAME) {
    return flat;
  }
  if (points[DEFAULT_NAME] === ' ') {
    return points.slice(0, DEFAULT_NAME).join('');
  }
  const cut = points.slice(0, DEFAULT_NAME).join('');
  const space = cut.lastIndexOf(' ');
  return space > 0 ? cut.slice(0, space) : cut;
}

/** A page a turn's reference names (Story 2.7), as the relay answers it: the shape of a material's page. */
export type SourcePage = components['schemas']['MaterialPageView'];

function isNumbers(value: unknown, length?: number): value is number[] {
  return Array.isArray(value) && (length === undefined || value.length === length) && value.every((item) => typeof item === 'number');
}

function isPassage(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const passage = value as Record<string, unknown>;
  const boxes = passage.boxes === undefined || (Array.isArray(passage.boxes) && passage.boxes.every((box) => isNumbers(box, 4)));
  const range = passage.range === undefined || isNumbers(passage.range, 2);
  return typeof passage.id === 'string' && boxes && range;
}

/**
 * Whether the relay's answer is a page: its numbers, its picture's size or none, its lines, text and passages (Story 3.9:
 * the search's page relay checks it too).
 */
export function isSourcePage(value: unknown): value is SourcePage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const page = value as Record<string, unknown>;
  const picture = page.picture as Record<string, unknown> | null | undefined;
  return Number.isInteger(page.page) && Number.isInteger(page.pageTotal)
    && (picture === null || (typeof picture === 'object' && picture !== undefined && typeof picture.width === 'number' && typeof picture.height === 'number'))
    && Array.isArray(page.lines) && page.lines.every((line: unknown) => typeof (line as { text?: unknown } | null)?.text === 'string'
      && isNumbers((line as { box?: unknown }).box, 4))
    && (page.text === null || typeof page.text === 'string')
    && Array.isArray(page.passages) && page.passages.every(isPassage);
}

/**
 * The relay's path of a page a turn's reference names, from 1 (Story 2.7), under `/api/v1/`: each caller writes that
 * prefix itself, so every `fetch` here visibly reaches this site's relays (`test/boundaries.test.ts`).
 */
function referencePagePath(turnId: string, number: number, page: number): string {
  return `turns/${encodeURIComponent(turnId)}/references/${number}/pages/${page}`;
}

/** The address of the picture of a page a turn's reference names (Story 2.7), through the picture relay. */
export function referencePictureUrl(turnId: string, number: number, page: number): string {
  return `/api/v1/${referencePagePath(turnId, number, page)}/picture`;
}

/**
 * Reads a page a turn's reference names (Story 2.7): the page, or null when the relay refused it (a removed source,
 * a page that is not one, no session) or did not answer one.
 */
export async function fetchReferencePage(turnId: string, number: number, page: number, signal?: AbortSignal): Promise<SourcePage | null> {
  try {
    const response = await fetchRenewing(`/api/v1/${referencePagePath(turnId, number, page)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
    const body: unknown = await response.json().catch(() => null);
    return response.status === 200 && isSourcePage(body) ? body : null;
  } catch {
    return null;
  }
}

/** Passages that could not be prepared for search, and whether a retry remains (public contract 1.16.0). */
export type IndexingFailed = { readonly passages: number; readonly retrying: boolean };

/**
 * What one read of the indexing state gave: the passages still being prepared for search and those that could not be
 * (`read`, each null when there is none), or no usable answer (`failed`: the relay refused, did not answer, or
 * answered something else).
 */
export type IndexingPoll =
  | { readonly kind: 'read'; readonly remaining: number | null; readonly failed: IndexingFailed | null }
  | { readonly kind: 'failed' };

const POLL_FAILED: IndexingPoll = { kind: 'failed' };

/** A count from 1, as the contract has it; anything else is `undefined`. */
function countOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : undefined;
}

/** `indexing` as the contract has it: null, or `{remaining}` from 1; `undefined` for anything else. */
function remainingOf(indexing: unknown): number | null | undefined {
  if (indexing === null) {
    return null;
  }
  return typeof indexing === 'object' ? countOf((indexing as { remaining?: unknown }).remaining) : undefined;
}

/**
 * `indexingFailed` as the contract has it: null, or `{passages, retrying}` with `passages` from 1; `undefined` for
 * anything else. Absent reads as null.
 */
function failedOf(failed: unknown): IndexingFailed | null | undefined {
  if (failed === null || failed === undefined) {
    return null;
  }
  if (typeof failed !== 'object') {
    return undefined;
  }
  const passages = countOf((failed as { passages?: unknown }).passages);
  const retrying = (failed as { retrying?: unknown }).retrying;
  return passages !== undefined && typeof retrying === 'boolean' ? { passages, retrying } : undefined;
}

/**
 * Reads the current conversation's indexing state from the relay on this site: `read` with the passages still being
 * prepared (`indexing.remaining`, null when none is) and those that could not be (`indexingFailed`, null when none
 * failed), and `failed` for anything else, so a failed read never hides the notice.
 */
export async function fetchIndexing(signal?: AbortSignal): Promise<IndexingPoll> {
  try {
    const response = await fetchRenewing(`/api/v1/conversations/current`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.status !== 200 || typeof body !== 'object' || body === null || !('indexing' in body)) {
      return POLL_FAILED;
    }
    const remaining = remainingOf((body as { indexing: unknown }).indexing);
    const failed = failedOf((body as { indexingFailed?: unknown }).indexingFailed);
    return remaining === undefined || failed === undefined ? POLL_FAILED : { kind: 'read', remaining, failed };
  } catch {
    return POLL_FAILED;
  }
}
