'use client';

import { startTransition, useActionState, useId, useState, type ReactNode } from 'react';

import { openArtifactEditor } from '../ArtifactEditor';
import noticeStyles from '../Notice.module.css';
import { PillButton } from '../PillButton';
import { useRefreshWhileMoving } from '../useRefreshWhileMoving';
import type { OverrideActionState } from './ArtifactOverride';
import styles from './RuleCheckSection.module.css';

const INITIAL: OverrideActionState = { serial: 0, done: false, error: null };

/**
 * One conflict as the page shows it: its number, the record's id (what "Marcar como substituição" sends) and name, the
 * model's sentence, its source reference as the page draws it ({@link References}), and the labels of its two pills.
 */
export type ShownConflict = {
  readonly number: number;
  readonly recordId: string;
  readonly name: string;
  readonly disagreement: string;
  readonly reference: ReactNode;
  /**
   * Whether "Marcar como substituição" is offered: only for a live extracted record of the system tier, the one kind
   * Story 5.5 lets an artifact override.
   */
  readonly canOverride: boolean;
  readonly overrideLabel: string;
  readonly editLabel: string;
  /** Story 7.5 part B: the accessible name of the row's "Salvar assim" (the save card and the form only). */
  readonly saveAnywayLabel?: string;
};

export type RuleCheckRowsProps = {
  readonly conflicts: readonly ShownConflict[];
  /** The list's accessible name ("Regras em conflito") and the warning-coloured word ("conflito"). */
  readonly texts: { readonly list: string; readonly conflict: string };
  /** The row's pills, in order. */
  readonly actionsOf: (conflict: ShownConflict) => ReactNode;
  /** What shows under a row's pills (a refusal of its action), or nothing. */
  readonly afterOf?: (conflict: ShownConflict) => ReactNode;
};

/**
 * The conflict rows of a rule check (Story 7.5; one component for the artifact page, a draft's save confirmation and
 * the hand-written form, part B): each a bordered row with the warning notice's bar and tint, the warning-coloured word
 * "conflito", the record's name, the model's sentence and its source reference, then the pills its screen offers.
 */
export function RuleCheckRows({ conflicts, texts, actionsOf, afterOf }: RuleCheckRowsProps) {
  return (
    <ul className={styles.rows} aria-label={texts.list}>
      {conflicts.map((conflict) => (
        <li key={conflict.number} className={`${styles.row} ${noticeStyles.warning}`}>
          <p className={styles.title}>
            <span className={noticeStyles.word}>{texts.conflict}</span>
            <span className={styles.name}>{conflict.name}</span>
          </p>
          <p className={styles.text}>{conflict.disagreement}</p>
          <div className={styles.reference}>{conflict.reference}</div>
          <div className={styles.actions}>{actionsOf(conflict)}</div>
          {afterOf?.(conflict) ?? null}
        </li>
      ))}
    </ul>
  );
}

/**
 * The artifact's newest check as the page shows it: its state, the sentence of a failure (by its code, translated), the
 * line naming the version it read when that is older than the newest (null otherwise), and its conflicts.
 */
export type ShownRuleCheck = {
  readonly state: 'pending' | 'done' | 'failed';
  readonly failure: string | null;
  readonly olderVersion: string | null;
  readonly conflicts: readonly ShownConflict[];
};

export type RuleCheckTexts = {
  readonly heading: string;
  readonly intro: string;
  readonly start: string;
  readonly again: string;
  readonly pending: string;
  readonly none: string;
  readonly list: string;
  readonly conflict: string;
  readonly override: string;
  readonly edit: string;
};

export type RuleCheckSectionProps = {
  readonly campaignId: string;
  readonly artifactId: string;
  /** Null before any check. */
  readonly check: ShownRuleCheck | null;
  /** Whether the page holds the artifact's editor (its newest version), which "Editar" opens. */
  readonly canEdit: boolean;
  readonly texts: RuleCheckTexts;
  readonly startAction: (previous: OverrideActionState, form: FormData) => Promise<OverrideActionState>;
  readonly overrideAction: (previous: OverrideActionState, form: FormData) => Promise<OverrideActionState>;
};

/**
 * "Conflitos" on a rule artifact's page (Story 7.5 part A), after "Substituição": the artifact's newest check against
 * the rules in scope.
 *
 * - Before any check, one sentence and "Verificar conflitos".
 * - Pending, "Verificando as regras em escopo…" as a status line, and the page reads itself again every few seconds
 *   while the tab is visible ({@link useRefreshWhileMoving}), so the result shows without a reload.
 * - Done with no conflict, "Nenhuma regra em escopo contradiz esta."; with conflicts, one row each: the
 *   warning-coloured word "conflito" (the warning notice's colours), the record's name, the sentence and its source
 *   reference, then "Marcar como substituição" (Story 5.5's override of that record, through its Server Action, whose
 *   refusal shows in that row; offered only for a live record of the system tier, `canOverride`) and "Editar" (the
 *   page's editor, opened in place; on an earlier version's page there is none).
 * - Failed, one plain sentence by its code.
 * - A check of a version older than the newest says which version it read.
 * - "Verificar de novo", while pending too (a check no worker takes could otherwise never be started again). Each
 *   start goes through its Server Action, whose toast says it started.
 *
 * Nothing here changes the rule or a record by itself, and nothing blocks an edit.
 */
export function RuleCheckSection({ campaignId, artifactId, check, canEdit, texts, startAction, overrideAction }: RuleCheckSectionProps) {
  const headingId = useId();
  const [started, startFormAction, starting] = useActionState(startAction, INITIAL);
  const [overridden, overrideFormAction, overriding] = useActionState(overrideAction, INITIAL);
  const pending = check?.state === 'pending';
  useRefreshWhileMoving(pending);
  // The record the last "Marcar como substituição" was for: its refusal shows in that row.
  const [overriddenId, setOverriddenId] = useState<string | null>(null);

  const form = (more: Record<string, string> = {}) => {
    const data = new FormData();
    data.set('campaignId', campaignId);
    data.set('artifactId', artifactId);
    for (const [key, value] of Object.entries(more)) {
      data.set(key, value);
    }
    return data;
  };
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.heading}>
        {texts.heading}
      </h2>
      {check === null ? <p className={styles.text}>{texts.intro}</p> : null}
      {pending ? (
        <p role="status" className={styles.text}>
          {texts.pending}
        </p>
      ) : null}
      {check?.state === 'failed' ? <p className={styles.text}>{check.failure}</p> : null}
      {check?.state === 'done' && check.conflicts.length === 0 ? <p className={styles.text}>{texts.none}</p> : null}
      {check?.state === 'done' && check.conflicts.length > 0 ? (
        <RuleCheckRows
          conflicts={check.conflicts}
          texts={texts}
          actionsOf={(conflict) => (
            <>
              {conflict.canOverride ? (
                <PillButton
                  aria-label={conflict.overrideLabel}
                  aria-disabled={overriding || undefined}
                  pending={overriding && overriddenId === conflict.recordId}
                  onClick={() => {
                    if (!overriding) {
                      setOverriddenId(conflict.recordId);
                      startTransition(() => overrideFormAction(form({ recordId: conflict.recordId })));
                    }
                  }}
                >
                  {texts.override}
                </PillButton>
              ) : null}
              {canEdit ? (
                <PillButton aria-label={conflict.editLabel} onClick={() => openArtifactEditor(artifactId)}>
                  {texts.edit}
                </PillButton>
              ) : null}
            </>
          )}
          afterOf={(conflict) =>
            overridden.error === null || overridden.serial === 0 || overriddenId !== conflict.recordId ? null : (
              <p role="alert" className={styles.error}>
                {overridden.error}
              </p>
            )
          }
        />
      ) : null}
      {check?.olderVersion ? <p className={styles.muted}>{check.olderVersion}</p> : null}
      <div className={styles.actions}>
        <PillButton
          aria-disabled={starting || undefined}
          pending={starting}
          onClick={() => {
            if (!starting) {
              startTransition(() => startFormAction(form()));
            }
          }}
        >
          {check === null ? texts.start : texts.again}
        </PillButton>
      </div>
      {started.error === null || started.serial === 0 ? null : (
        <p role="alert" className={styles.error}>
          {started.error}
        </p>
      )}
    </section>
  );
}
