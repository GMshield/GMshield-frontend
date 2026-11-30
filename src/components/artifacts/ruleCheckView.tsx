import type { RuleCheckConflict } from '@/client/ruleCheck';
import { parseReferences } from '@/client/conversation';
import type { Translate } from '@/messages';
import type { NamedRecordType } from '@/record-types';

import { References } from '../conversation/References';
import type { ShownConflict } from './RuleCheckSection';

/**
 * A rule check's conflicts as a screen shows them (Story 7.5, shared by the artifact page, a draft's save confirmation
 * and the hand-written form): each with its source reference drawn as an answer's ({@link References}, its number the
 * conflict's), whether "Marcar como substituição" is offered (only for a live extracted record of the system tier, the
 * one kind Story 5.5 lets an artifact override) and its pills' accessible names.
 */
export function shownConflicts(
  conflicts: readonly RuleCheckConflict[],
  campaignId: string,
  types: readonly NamedRecordType[],
  t: Translate,
): ShownConflict[] {
  return conflicts.map((conflict) => ({
    number: conflict.number,
    recordId: conflict.recordId,
    name: conflict.name,
    disagreement: conflict.disagreement,
    reference: <References references={parseReferences([conflict.reference])} campaignId={campaignId} t={t} recordTypes={types} />,
    canOverride: conflict.reference.kind === 'record' && conflict.reference.tier === 'system' && !conflict.reference.removed,
    overrideLabel: t('artifacts.ruleCheck.overrideOf', { name: conflict.name }),
    editLabel: t('artifacts.ruleCheck.editOf', { name: conflict.name }),
    saveAnywayLabel: t('artifacts.ruleCheck.saveAnywayOf', { name: conflict.name }),
  }));
}

/**
 * A failed rule check's sentence (Story 7.5 part A), by its code: the AI service unavailable (the provider down, no
 * worker holding its key, the search's services down), the provider's refusal, an answer too long, else that the check
 * did not finish. Never the code itself.
 */
export function ruleCheckFailure(code: string | undefined, t: Translate): string {
  if (code === 'model.unavailable' || code === 'job.provider_unavailable' || (code?.endsWith('_unavailable') ?? false)) {
    return t('artifacts.ruleCheck.failed.unavailable');
  }
  if (code === 'model.refused' || code === 'model.question_flagged' || code === 'model.source_flagged') {
    return t('artifacts.ruleCheck.failed.refused');
  }
  if (code === 'model.truncated') {
    return t('artifacts.ruleCheck.failed.truncated');
  }
  return t('artifacts.ruleCheck.failed.other');
}
