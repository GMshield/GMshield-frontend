'use client';

import { startTransition, useActionState, useEffect, useId, useState } from 'react';

import { PillButton } from '../PillButton';
import { useRefreshWhileMoving } from '../useRefreshWhileMoving';
import type { OverrideActionState } from './ArtifactOverride';
import { BalanceCheckResult, type BalanceResultTexts, type ShownBalanceCheck } from './BalanceCheckResult';
import styles from './RuleCheckSection.module.css';

const INITIAL: OverrideActionState = { serial: 0, done: false, error: null };

/** How long a check may stay pending before "Verificar de novo" is offered again (one no worker takes stays so). */
export const STUCK_MS = 90_000;

export type BalanceCheckTexts = BalanceResultTexts & {
  readonly heading: string;
  readonly intro: string;
  readonly start: string;
  readonly again: string;
  readonly pending: string;
};

export type BalanceCheckSectionProps = {
  readonly campaignId: string;
  readonly artifactId: string;
  /** Null before any check. */
  readonly check: ShownBalanceCheck | null;
  readonly texts: BalanceCheckTexts;
  readonly startAction: (previous: OverrideActionState, form: FormData) => Promise<OverrideActionState>;
};

/**
 * "Equilíbrio" on the page of an artifact of an offered type (Story 7.6 part A: an item, a spell, a creature or a type
 * the GM approved), after "Conflitos": the artifact's newest check against the content of the same level in scope.
 *
 * - Before any check, one sentence and "Verificar equilíbrio".
 * - Pending, "Comparando com o conteúdo do mesmo nível…" as a status line, and the page reads itself again every few
 *   seconds while the tab is visible ({@link useRefreshWhileMoving}), so the result shows without a reload.
 * - Done, its result ({@link BalanceCheckResult}).
 * - Failed, one plain sentence by its code.
 * - A check of a version older than the newest says which version it read.
 * - "Verificar de novo", unless pending; and after {@link STUCK_MS} pending too (a check no worker takes could otherwise
 *   never be started again). Each start goes through its Server Action, whose toast says it started.
 *
 * Nothing here changes the artifact or a record, and nothing blocks an edit.
 */
export function BalanceCheckSection({ campaignId, artifactId, check, texts, startAction }: BalanceCheckSectionProps) {
  const headingId = useId();
  const [started, startFormAction, starting] = useActionState(startAction, INITIAL);
  const pending = check?.state === 'pending';
  useRefreshWhileMoving(pending);
  // The pending check that has been shown pending for STUCK_MS: "Verificar de novo" comes back for it.
  const [stuckId, setStuckId] = useState<string | null>(null);
  const pendingId = pending ? check.id : null;
  useEffect(() => {
    if (pendingId === null) {
      return undefined;
    }
    const timer = setTimeout(() => setStuckId(pendingId), STUCK_MS);
    return () => clearTimeout(timer);
  }, [pendingId]);
  const stuck = pendingId !== null && stuckId === pendingId;

  const start = () => {
    if (starting) {
      return;
    }
    const data = new FormData();
    data.set('campaignId', campaignId);
    data.set('artifactId', artifactId);
    startTransition(() => startFormAction(data));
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
      {check === null ? null : <BalanceCheckResult check={check} texts={texts} />}
      {check?.olderVersion ? <p className={styles.muted}>{check.olderVersion}</p> : null}
      {pending && !stuck ? null : (
        <div className={styles.actions}>
          <PillButton aria-disabled={starting || undefined} pending={starting} onClick={start}>
            {check === null ? texts.start : texts.again}
          </PillButton>
        </div>
      )}
      {started.error === null || started.serial === 0 ? null : (
        <p role="alert" className={styles.error}>
          {started.error}
        </p>
      )}
    </section>
  );
}
