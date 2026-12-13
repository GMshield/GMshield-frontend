import 'server-only';

import type { ListRow } from '@/components/ItemList';
import type { ProposalAdviceItem, ProposalApproveAll, ProposalItem, ProposalTexts } from '@/components/ProposalList';
import { messagesFor, type Language, type Translate } from '@/messages';
import { recordTypeName } from '@/record-types';
import type { Result } from '@/server/accounts';
import { everyPage } from '@/server/every-page';
import {
  listRecordTypes,
  listTerms,
  type CampaignSummary,
  type GameSystem,
  type Proposal,
  type ProposalAdvice,
  type ProposalKind,
  type RecordSummary,
  type RecordType,
  type Term,
} from '@/server/library';
import type { Material, MaterialState } from '@/server/materials';

import { placeLabel, previewOf } from '../files/rows';

/** The states a system's materials tab lists (Story 3.1): every one but those the GM has left behind. */
export const SYSTEM_MATERIAL_STATES: readonly MaterialState[] = ['uploading', 'waiting', 'processing', 'needs_review', 'ready', 'failed'];

/** A system's row: its name and edition; it opens the system's page. */
export function systemRow(system: GameSystem): ListRow {
  return { id: system.id, label: system.name, detail: system.edition ?? null, href: `/systems/${encodeURIComponent(system.id)}`, state: null };
}

/** A campaign's row on its system's page: its name only; it opens the campaign's page (Story 3.2). */
export function campaignRow(campaign: CampaignSummary): ListRow {
  return { id: campaign.id, label: campaign.name, detail: null, href: `/campaigns/${encodeURIComponent(campaign.id)}`, state: null };
}

/**
 * A material's row on its system's page: its name, its state and where it belongs (Story 3.3: "Sistema" for this
 * system alone, "Campanha X", or the names of its systems); it opens the material's page.
 */
export function materialRow(material: Material, t: Translate, language: Language, system: string): ListRow {
  return {
    id: material.id,
    label: material.name,
    detail: placeLabel(material.belonging, t, language, system),
    href: `/files/${encodeURIComponent(material.id)}`,
    state: { state: material.state, word: t(`material.state.${material.state}`) },
    ...previewOf(material),
  };
}

/**
 * A record type's row on its system's page (Story 4.1): a core type by this interface's own name for its key (its
 * stored name is never shown), another by its name; its record count as the detail. A core key this frontend does not
 * know yet (a newer backend) shows the stored name rather than failing the page. From Story 4.3 it opens the type's
 * records list; it offers no action: a core type can be neither renamed nor removed.
 */
export function recordTypeRow(type: RecordType, t: Translate, systemId: string): ListRow {
  return {
    id: type.id,
    label: recordTypeName(type, t),
    detail: type.records === 1 ? t('systems.page.recordsOne') : t('systems.page.recordsOther', { count: type.records }),
    href: `/systems/${encodeURIComponent(systemId)}/record-types/${encodeURIComponent(type.id)}`,
    state: null,
  };
}

/**
 * A record's row on its type's list (Story 4.3): its name, with the material it was read from and its first page as
 * the detail; it opens the record's page.
 */
export function recordRow(record: RecordSummary, t: Translate, systemId: string): ListRow {
  return {
    id: record.id,
    label: record.name,
    detail: t('systems.records.from', { material: record.materialName, page: record.page }),
    href: `/systems/${encodeURIComponent(systemId)}/records/${encodeURIComponent(record.id)}`,
    state: null,
  };
}

/** What a proposal of each kind may be merged into (Story 4.4): the system's record types, or its terms. */
export type MergeTargets = Readonly<Record<ProposalKind, readonly { readonly id: string; readonly label: string }[]>>;

/** A page of the record types or terms a merge's choice reads: the backend's largest. */
const TARGET_PAGE = 50;

/**
 * Every page of a list the backend pages by offset (`{items, total}`), through {@link everyPage}: the offset of the next
 * page is its cursor.
 */
function everyOffsetPage<T>(
  load: (query: { limit: number; offset?: number }) => Promise<Result<{ items: T[]; total: number }>>,
) {
  return everyPage<T>(async (cursor) => {
    const offset = cursor === undefined ? 0 : Number(cursor);
    const result = await load(offset === 0 ? { limit: TARGET_PAGE } : { limit: TARGET_PAGE, offset });
    if (!result.ok) {
      return result;
    }
    const next = offset + result.data.items.length;
    return {
      ok: true,
      data: { items: result.data.items, ...(result.data.items.length > 0 && next < result.data.total ? { nextCursor: String(next) } : {}) },
    };
  });
}

/**
 * Every record type of the system (Story 4.4 part B), every page, in its order (the core types first); none when the
 * list cannot be read. A screen names a record type key from it ({@link import('@/record-types').typeLabel}).
 */
export async function systemRecordTypes(token: string, systemId: string): Promise<RecordType[]> {
  const types = await everyOffsetPage((query) => listRecordTypes(token, systemId, query));
  return types.ok ? types.data.items : [];
}

/**
 * The record types and terms of the system a proposal of it may be merged into (Story 4.4), every page of each, each
 * named as this interface names it (a core type by its translation). A list that cannot be read offers nothing. The
 * system's record types may be given when they were read already (Story 4.4 part B, the material page).
 */
export async function mergeTargets(
  token: string,
  systemId: string,
  t: Translate,
  recordTypes?: readonly RecordType[],
): Promise<MergeTargets> {
  const [types, terms] = await Promise.all([
    recordTypes ?? systemRecordTypes(token, systemId),
    everyOffsetPage((query) => listTerms(token, systemId, query)),
  ]);
  return {
    record_type: types.map((type) => ({ id: type.id, label: recordTypeName(type, t) })),
    term: terms.ok ? terms.data.items.map((term) => ({ id: term.id, label: term.name })) : [],
  };
}

/**
 * The model's suggestion as a row shows it (contract 1.96.0). A backend older than that sends none, which reads as no
 * suggestion; so does a state this interface does not know. A ready one that cannot be applied (a rename without a
 * name, a merge without a target) reads as failed, since its button would post nothing the backend takes.
 */
function adviceItem(proposal: Proposal, t: Translate, targets: MergeTargets): ProposalAdviceItem | null {
  const advice: Partial<ProposalAdvice> | null | undefined = proposal.advice;
  if (advice === null || advice === undefined) {
    return null;
  }
  if (advice.state === 'pending' || advice.state === 'failed') {
    return { state: advice.state };
  }
  if (advice.state !== 'ready') {
    return null;
  }
  const reason = typeof advice.reason === 'string' && advice.reason.trim() !== '' ? advice.reason : null;
  if (advice.action === 'rename' && typeof advice.name === 'string' && advice.name.trim() !== '') {
    const name = advice.name.trim();
    return { state: 'ready', text: t('systems.proposals.adviceRename', { name }), reason, decision: 'rename', name, target: null };
  }
  if (advice.action === 'merge' && typeof advice.targetId === 'string') {
    const id = advice.targetId;
    const target = advice.targetName ?? targets[proposal.kind].find((one) => one.id === id)?.label;
    return target === undefined
      ? { state: 'failed' }
      : { state: 'ready', text: t('systems.proposals.adviceMerge', { target }), reason, decision: 'merge', name: null, target: id };
  }
  if (advice.action === 'reject') {
    return { state: 'ready', text: t('systems.proposals.adviceReject'), reason, decision: 'reject', name: null, target: null };
  }
  return { state: 'failed' };
}

/** The words of {@link import('@/components/ProposalList').ProposalList}, the same on a system's tab and a material's page. */
export function proposalListTexts(language: Language): ProposalTexts {
  const texts = messagesFor(language).systems.proposals;
  return {
    examples: texts.examples,
    definition: texts.definition,
    approve: texts.approve,
    rename: texts.rename,
    renameLabel: texts.renameLabel,
    approveAs: texts.approveAs,
    merge: texts.merge,
    mergeLabel: texts.mergeLabel,
    mergeInto: texts.mergeInto,
    noTargets: texts.noTerms,
    noMatch: texts.noMatch,
    reject: texts.reject,
    cancel: texts.cancel,
    stale: texts.stale,
    viewCurrent: texts.viewCurrent,
    actions: texts.actions,
    adviceLabel: texts.adviceLabel,
    advicePending: texts.advicePending,
    adviceFailed: texts.adviceFailed,
    adviceApply: texts.adviceApply,
  };
}

/** How many proposals one "Aprovar todas" reaches: the backend approves at most this many a call, oldest first. */
export const APPROVE_ALL_MOST = 200;

/**
 * The words of "Aprovar todas" for `total` pending proposals: its confirmation names how many will be approved (the
 * oldest {@link APPROVE_ALL_MOST} of them when there are more) and what happens to a name already in use.
 */
export function approveAllTexts(t: Translate, total: number): ProposalApproveAll['texts'] {
  const consequence =
    total > APPROVE_ALL_MOST
      ? t('systems.proposals.approveAllMost', { count: APPROVE_ALL_MOST, total })
      : total === 1
        ? t('systems.proposals.approveAllOne')
        : t('systems.proposals.approveAllOther', { count: total });
  return { button: t('systems.proposals.approveAll'), title: t('systems.proposals.approveAllTitle'), consequence };
}

/**
 * A pending proposal's row (Story 4.4): its name, its kind in words, where it comes from (its material, or "material
 * removido"; with `system`, the system it was proposed to, for a material in several), its definition and its examples
 * with their pages, what it may be merged into, and the model's suggestion when it has one.
 *
 * A term whose name the system already has is never offered a merge: a merge makes the proposal's name one more name of
 * the target, and the backend refuses a name in use. It is known by its suggestion (the backend asks for one only when
 * the name is taken) or by a term of that name; its row says to rename or reject it.
 */
export function proposalItem(proposal: Proposal, t: Translate, targets: MergeTargets, system: string | null = null): ProposalItem {
  const material = proposal.materialName ?? t('systems.proposals.materialRemoved');
  const taken =
    proposal.kind === 'term' &&
    ((proposal.advice ?? null) !== null || targets.term.some(({ label }) => label.trim().toLowerCase() === proposal.name.trim().toLowerCase()));
  return {
    id: proposal.id,
    version: proposal.version,
    kind: proposal.kind,
    name: proposal.name,
    kindLabel: t(`systems.proposals.kind.${proposal.kind}`),
    detail: system === null ? t('systems.proposals.from', { material }) : t('systems.proposals.fromIn', { material, system }),
    definition: proposal.definition,
    examples: proposal.examples.map((example) => t('systems.proposals.example', { quote: example.quote, page: example.page })),
    targets: taken ? [] : targets[proposal.kind],
    mergeRefused: taken ? t('systems.proposals.mergeTaken') : null,
    advice: adviceItem(proposal, t, targets),
  };
}

/**
 * An approved term's row on its system's "Ontologia" tab (Story 4.4): its name, then its definition, its other names
 * and where it came from (its material, or "material removido"). It opens no page.
 */
export function termRow(term: Term, t: Translate): ListRow {
  const material = term.origin.materialName ?? t('systems.proposals.materialRemoved');
  const parts = [term.definition, t('systems.proposals.from', { material })];
  if (term.aliases.length > 0) {
    parts.splice(1, 0, t('systems.proposals.aliases', { aliases: term.aliases.join(', ') }));
  }
  return { id: term.id, label: term.name, detail: parts.join(' · '), href: null, state: null };
}
