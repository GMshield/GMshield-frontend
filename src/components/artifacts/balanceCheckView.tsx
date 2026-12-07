import { parseReferences } from '@/client/conversation';
import type { Translate } from '@/messages';
import type { NamedRecordType } from '@/record-types';
import type { components } from '@/server/backend/generated/public';

import { References } from '../conversation/References';
import type { ShownBalanceCheck, ShownBalanceValue } from './BalanceCheckResult';

type BalanceCheck = components['schemas']['BalanceCheck'];

/**
 * A failed balance check's sentence (Story 7.6 part A), by its code: the AI service unavailable (the provider down, no
 * worker holding its key, the search's services down), the provider's refusal, an answer too long, else that the check
 * did not finish. Never the code itself.
 */
export function balanceCheckFailure(code: string | undefined, t: Translate): string {
  if (code === 'model.unavailable' || code === 'job.provider_unavailable' || (code?.endsWith('_unavailable') ?? false)) {
    return t('artifacts.balanceCheck.failed.unavailable');
  }
  if (code === 'model.refused' || code === 'model.question_flagged' || code === 'model.source_flagged') {
    return t('artifacts.balanceCheck.failed.refused');
  }
  if (code === 'model.truncated') {
    return t('artifacts.balanceCheck.failed.truncated');
  }
  return t('artifacts.balanceCheck.failed.other');
}

/**
 * A balance check as a screen shows it (Story 7.6 part A; the artifact page, and from part B a draft's save card): its
 * state, its failure's sentence, the line naming the version it read when that is older than `currentVersion` (null
 * otherwise, and for a check of no version), its outcome, the level as "Nível: …", each value with its verdict's word,
 * and the compared records drawn as an answer's references ({@link References}, numbered as the check numbered them).
 * Null before any check.
 */
export function shownBalanceCheck(
  check: BalanceCheck | null,
  currentVersion: number | null,
  campaignId: string,
  types: readonly NamedRecordType[],
  t: Translate,
): ShownBalanceCheck | null {
  if (check === null) {
    return null;
  }
  const done = check.state === 'done';
  const values: ShownBalanceValue[] = done
    ? check.values.map((value) => ({
        name: value.name,
        verdict: value.verdict,
        word: t(`artifacts.balanceCheck.verdict.${value.verdict}`),
        explanation: value.explanation,
      }))
    : [];
  const references = done ? parseReferences(check.records.map((record) => record.reference)) : [];
  return {
    id: check.id,
    state: check.state,
    failure: check.state === 'failed' ? balanceCheckFailure(check.code, t) : null,
    olderVersion:
      currentVersion !== null && check.version !== null && check.version !== undefined && check.version < currentVersion
        ? t('artifacts.balanceCheck.checkedVersion', { version: check.version })
        : null,
    outcome: done ? (check.outcome ?? null) : null,
    level: done && check.level ? t('artifacts.balanceCheck.level', { level: check.level }) : null,
    values,
    records:
      references.length === 0 ? null : <References references={references} campaignId={campaignId} t={t} recordTypes={types} />,
  };
}
