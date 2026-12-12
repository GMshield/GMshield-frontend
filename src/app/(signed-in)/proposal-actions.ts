'use server';

import { refresh, revalidatePath } from 'next/cache';

import type { ProposalApproveAllState, ProposalDecisionState } from '@/components/ProposalList';
import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { flash } from '@/server/flash';
import { approveAllProposals, decideProposal, type ProposalChoice } from '@/server/library';
import { currentSessionToken } from '@/server/session-cookies';

/** An id as the backend mints it; anything else is an item nowhere. */
const ID = /^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;
/** At most 15 digits: always a safe integer. */
const VERSION = /^(?:0|[1-9]\d{0,14})$/;
/** Far past the name's limit, so the backend still sees a name too long and names it; only a runaway post is cut. */
const MOST = 10_000;

/** The decision the form posts, as the backend takes it; null for anything the form cannot post. */
function choiceOf(form: FormData, version: number): ProposalChoice | null {
  switch (form.get('decision')) {
    case 'approve':
      return { decision: 'approve', version };
    case 'rename': {
      const name = form.get('name');
      return typeof name === 'string' ? { decision: 'approve', version, name: name.slice(0, MOST) } : null;
    }
    case 'merge': {
      const target = form.get('target');
      return typeof target === 'string' && ID.test(target) ? { decision: 'merge', version, targetId: target } : null;
    }
    case 'reject':
      return { decision: 'reject', version };
    default:
      return null;
  }
}

/**
 * A decision on a pending ontology proposal (Story 4.4), from a row of {@link ProposalList} on a system's "Ontologia"
 * tab or a material's page: approve it (as proposed, or under the typed name), merge it into a record type or term of
 * its system, or reject it, on the version the page read. Once the backend has taken it, a toast says what was done,
 * the system's and the material's pages are revalidated and the page is read again, so the proposal leaves the list
 * (and an approved type or term shows on the system). A stale version says so (another tab decided first); a name
 * already in use says what to do next, by the decision that was refused (rename or reject; a term whose name is in use
 * cannot be merged); any other refusal comes back as its text, never a code. A malformed form never reaches the backend. The proxy (src/proxy.ts)
 * and Next.js refuse a cross-origin post before this runs.
 */
export async function decideProposalAction(previous: ProposalDecisionState, form: FormData): Promise<ProposalDecisionState> {
  const { language } = await currentPreferences();
  const t = translator(language);
  const serial = previous.serial + 1;
  const id = form.get('id');
  const version = form.get('version');
  const choice = typeof version === 'string' && VERSION.test(version) ? choiceOf(form, Number(version)) : null;
  if (typeof id !== 'string' || !ID.test(id) || choice === null) {
    return { error: errorText({ category: 'request', code: 'request.invalid' }, language), stale: false, serial };
  }
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const token = (await currentSessionToken()) ?? '';
  const result = await decideProposal(token, id, choice);
  if (result.ok) {
    const { name, kind, state } = result.data.proposal;
    const approvedName = choice.decision === 'approve' && choice.name !== undefined ? choice.name.trim() : name;
    const text =
      state === 'approved'
        ? t(kind === 'term' ? 'feedback.proposal.termApproved' : 'feedback.proposal.typeApproved', { name: approvedName })
        : t(state === 'merged' ? 'feedback.proposal.merged' : 'feedback.proposal.rejected', { name });
    await flash('success', text);
    revalidatePath('/systems/[id]', 'page');
    revalidatePath('/files/[id]', 'page');
    refresh();
    return { error: null, stale: false, serial };
  }
  if (problemFields(result.problem).code === 'request.stale_version') {
    return { error: null, stale: true, serial };
  }
  if (problemFields(result.problem).code === 'ontology.name_taken') {
    // The name is in use in the system: the row says which of its decisions gets out of it, not only that it is.
    const keys = { approve: 'nameTakenApprove', rename: 'nameTakenRename', merge: 'nameTakenMerge' } as const;
    const said = form.get('decision');
    if (said === 'approve' || said === 'rename' || said === 'merge') {
      return { error: t(`feedback.proposal.${keys[said]}`), stale: false, serial };
    }
  }
  return { error: errorText(result.problem, language), stale: false, serial };
}

/**
 * "Aprovar todas" above a list of pending proposals ({@link ProposalList}): approves every pending proposal of the
 * material or of the system as proposed (at most 200 a call, oldest first). A toast then says how many were approved,
 * how many wait for the GM because their name is taken (the backend asks the model for a suggestion on each, which the
 * row shows once it is there) and how many the call did not reach; the system's and the material's pages are
 * revalidated and the page is read again. A refusal comes back as its text. A malformed form never reaches the backend.
 */
export async function approveAllProposalsAction(_previous: ProposalApproveAllState, form: FormData): Promise<ProposalApproveAllState> {
  const { language } = await currentPreferences();
  const t = translator(language);
  const scope = form.get('scope');
  const id = form.get('id');
  if ((scope !== 'material' && scope !== 'system') || typeof id !== 'string' || !ID.test(id)) {
    return { error: errorText({ category: 'request', code: 'request.invalid' }, language) };
  }
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const token = (await currentSessionToken()) ?? '';
  const result = await approveAllProposals(token, scope, id);
  if (!result.ok) {
    return { error: errorText(result.problem, language) };
  }
  const { approved, conflicts, remaining } = result.data;
  const parts = [
    approved === 0
      ? t('feedback.proposal.allApprovedNone')
      : approved === 1
        ? t('feedback.proposal.allApprovedOne')
        : t('feedback.proposal.allApprovedOther', { count: approved }),
  ];
  if (conflicts > 0) {
    parts.push(conflicts === 1 ? t('feedback.proposal.allConflictsOne') : t('feedback.proposal.allConflictsOther', { count: conflicts }));
  }
  if (remaining > 0) {
    parts.push(remaining === 1 ? t('feedback.proposal.allRemainingOne') : t('feedback.proposal.allRemainingOther', { count: remaining }));
  }
  // Something still waits for the GM: the toast says so in a tone that is not "all done".
  await flash(conflicts > 0 || remaining > 0 ? 'info' : 'success', parts.join(' '));
  revalidatePath('/systems/[id]', 'page');
  revalidatePath('/files/[id]', 'page');
  refresh();
  return { error: null };
}
