'use client';

import { useId, type MouseEvent } from 'react';

import type { Translate } from '@/messages';
import type { NamedRecordType } from '@/record-types';

import { PillButton } from '../PillButton';
import { RuleCheckRows } from './RuleCheckSection';
import styles from './RuleCheckSection.module.css';
import { ruleCheckFailure, shownConflicts } from './ruleCheckView';
import type { CheckView } from './useRuleCheck';

export type RuleCheckResultProps = {
  readonly view: CheckView;
  readonly campaignId: string;
  readonly t: Translate;
  /** The campaign's system's record types, which name a conflict's record type. */
  readonly recordTypes: readonly NamedRecordType[];
  /** The heading's level: under the card's own heading, or on the form's page. */
  readonly level: 2 | 3;
  /** Whether a save is under way: the pills cannot be pressed again meanwhile. */
  readonly saving: boolean;
  /** The record whose "Marcar como substituição" was pressed last, while its save is under way (its pill spins). */
  readonly savingOverride?: string | null;
  readonly onOverride: (recordId: string) => void;
  readonly onEdit: () => void;
  readonly onSaveAnyway: () => void;
  /**
   * Whether "Salvar assim" is offered under the result as well while it has no conflict row (pending, none, failed or
   * after 90 s): the hand-written form's, whose first "Salvar" only checked.
   */
  readonly saveAnywayAlways?: boolean;
};

/**
 * The result of a check of a rule not saved yet (Story 7.5 part B), in a draft's save confirmation and in the
 * hand-written form: "Conflitos", then the pending line ("Verificando as regras em escopo…", a status line), the
 * sentence that no rule in scope contradicts it, the conflict rows ({@link RuleCheckRows}) each with "Marcar como
 * substituição" (only on a live record of the system tier), "Editar" and "Salvar assim", a failure's plain sentence, or
 * after 90 s the sentence that the check goes on and its result shows on the artifact's page once saved.
 */
export function RuleCheckResult({
  view,
  campaignId,
  t,
  recordTypes,
  level,
  saving,
  savingOverride = null,
  onOverride,
  onEdit,
  onSaveAnyway,
  saveAnywayAlways = false,
}: RuleCheckResultProps) {
  const headingId = useId();
  // A pill keeps the focus where it is: leaving the content editor would check again and replace the rows under the
  // click, which then lands on nothing.
  const keepFocus = (event: MouseEvent) => event.preventDefault();
  const Heading = level === 2 ? 'h2' : 'h3';
  const conflicts = view.kind === 'done' ? shownConflicts(view.check.conflicts, campaignId, recordTypes, t) : [];
  return (
    <section className={styles.section} aria-labelledby={headingId} data-testid="rule-check-result">
      <Heading id={headingId} className={styles.heading}>
        {t('artifacts.ruleCheck.title')}
      </Heading>
      {view.kind === 'pending' ? (
        <p role="status" className={styles.text}>
          {t('artifacts.ruleCheck.pending')}
        </p>
      ) : null}
      {view.kind === 'timeout' ? (
        <p role="status" className={styles.text}>
          {t('artifacts.ruleCheck.timeout')}
        </p>
      ) : null}
      {view.kind === 'failed' ? <p className={styles.text}>{ruleCheckFailure(view.code, t)}</p> : null}
      {view.kind === 'done' && conflicts.length === 0 ? <p className={styles.text}>{t('artifacts.ruleCheck.none')}</p> : null}
      {conflicts.length > 0 ? (
        <RuleCheckRows
          conflicts={conflicts}
          texts={{ list: t('artifacts.ruleCheck.list'), conflict: t('artifacts.ruleCheck.conflict') }}
          actionsOf={(conflict) => (
            <>
              {conflict.canOverride ? (
                <PillButton
                  aria-label={conflict.overrideLabel}
                  aria-disabled={saving || undefined}
                  pending={saving && savingOverride === conflict.recordId}
                  onMouseDown={keepFocus}
                  onClick={() => (saving ? undefined : onOverride(conflict.recordId))}
                >
                  {t('artifacts.ruleCheck.override')}
                </PillButton>
              ) : null}
              <PillButton aria-label={conflict.editLabel} onMouseDown={keepFocus} onClick={onEdit}>
                {t('artifacts.ruleCheck.edit')}
              </PillButton>
              <PillButton
                aria-label={conflict.saveAnywayLabel}
                aria-disabled={saving || undefined}
                onMouseDown={keepFocus}
                onClick={() => (saving ? undefined : onSaveAnyway())}
              >
                {t('artifacts.ruleCheck.saveAnyway')}
              </PillButton>
            </>
          )}
        />
      ) : null}
      {saveAnywayAlways && conflicts.length === 0 ? (
        <div className={styles.actions}>
          <PillButton aria-disabled={saving || undefined} onMouseDown={keepFocus} onClick={() => (saving ? undefined : onSaveAnyway())}>
            {t('artifacts.ruleCheck.saveAnyway')}
          </PillButton>
        </div>
      ) : null}
    </section>
  );
}
