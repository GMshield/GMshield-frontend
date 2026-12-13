'use client';

import { useCallback, useEffect, useId, useRef } from 'react';

import type { BalanceCheckCalls } from '@/client/balanceCheck';
import type { Translate } from '@/messages';
import { balanceOffered, type NamedRecordType } from '@/record-types';

import { BalanceCheckResult } from '../artifacts/BalanceCheckResult';
import styles from '../artifacts/RuleCheckSection.module.css';
import { balanceCheckFailure, shownBalanceCheck } from '../artifacts/balanceCheckView';
import { useBalanceCheck } from '../artifacts/useBalanceCheck';
import type { DraftCheckHandle } from './DraftRuleCheck';
import type { SaveValues } from './SaveConfirmation';

export type DraftBalanceCheckProps = {
  readonly campaignId: string;
  /** The card's values as they are now. */
  readonly values: Omit<SaveValues, 'scope'>;
  readonly t: Translate;
  /** The campaign's system's record types, which name a compared record's type. */
  readonly recordTypes: readonly NamedRecordType[];
  /**
   * Hands over the card's balance check (null when the card goes): `recheck`, "check again if the content changed",
   * which the content editor calls when the GM leaves it, and `checkId`, the id a save sends (waiting for a start under
   * way to be answered, never for its result).
   */
  readonly register: (handle: DraftCheckHandle | null) => void;
  readonly calls?: BalanceCheckCalls;
};

/**
 * The balance check of a draft's save confirmation (Story 7.6 part B): while the card's type is one a balance check is
 * offered for ({@link balanceOffered}: an item, a spell, a creature or an approved type), its name, type and content (no
 * fields) are compared with the content of the same level in the campaign's scope when the card appears, when the type
 * becomes an offered one or changes to another offered one, and when the GM leaves "Editar conteúdo" with the content
 * changed since the last check. "Equilíbrio" then shows in the card's result area: the pending sentence, part A's result
 * ({@link BalanceCheckResult}), a failure's plain sentence, or after 90 s the sentence that the check goes on and its
 * result shows on the artifact's page once saved. No row actions. A type that is not offered shows nothing and checks
 * nothing. The card's "Salvar" never waits for it: each save sends the newest check's id.
 */
export function DraftBalanceCheck({ campaignId, values, t, recordTypes, register, calls }: DraftBalanceCheckProps) {
  const headingId = useId();
  const { view, start, clear, checkId } = useBalanceCheck(campaignId, calls);
  const offeredType = balanceOffered(values.recordType) ? values.recordType : null;
  const latest = useRef(values);
  // The content the last check read, so leaving the editor unchanged checks nothing again.
  const checked = useRef<string | null>(null);
  useEffect(() => {
    latest.current = values;
  }, [values]);

  const check = useCallback(() => {
    const now = latest.current;
    checked.current = now.content;
    void start({ name: now.name, recordType: now.recordType, fields: [], content: now.content }).then((started) => {
      // A start that did not succeed (an outage, a refusal) is tried again when the GM leaves the editor, changed or not.
      if (!started.ok && checked.current === now.content) {
        checked.current = null;
      }
    });
  }, [start]);

  // The card appears with an offered type, its type becomes one or changes to another: checked; another type: nothing.
  useEffect(() => {
    if (offeredType === null) {
      checked.current = null;
      clear();
    } else {
      check();
    }
  }, [offeredType, check, clear]);

  useEffect(() => {
    register({
      recheck: () => {
        if (balanceOffered(latest.current.recordType) && latest.current.content !== checked.current) {
          check();
        }
      },
      checkId,
    });
    return () => register(null);
  }, [register, check, checkId]);

  // A check that ended failed is tried again too when the GM leaves the editor.
  useEffect(() => {
    if (view?.kind === 'failed') {
      checked.current = null;
    }
  }, [view]);

  if (offeredType === null || view === null) {
    return null;
  }
  const shown = view.kind === 'done' ? shownBalanceCheck(view.check, null, campaignId, recordTypes, t) : null;
  return (
    // A polite live region: a failure or a result is announced as it arrives, as the pending and 90 s lines are.
    <section className={styles.section} aria-labelledby={headingId} aria-live="polite" data-testid="balance-check-result">
      <h3 id={headingId} className={styles.heading}>
        {t('artifacts.balanceCheck.title')}
      </h3>
      {view.kind === 'pending' ? (
        <p role="status" className={styles.text}>
          {t('artifacts.balanceCheck.pending')}
        </p>
      ) : null}
      {view.kind === 'timeout' ? (
        <p role="status" className={styles.text}>
          {t('artifacts.balanceCheck.continues')}
        </p>
      ) : null}
      {view.kind === 'failed' ? <p className={styles.text}>{balanceCheckFailure(view.code, t)}</p> : null}
      {shown === null ? null : (
        <BalanceCheckResult
          check={shown}
          texts={{
            values: t('artifacts.balanceCheck.values'),
            compared: t('artifacts.balanceCheck.compared'),
            tooFew: t('artifacts.balanceCheck.tooFew'),
            noLevel: t('artifacts.balanceCheck.noLevel'),
            noValues: t('artifacts.balanceCheck.noValues'),
          }}
        />
      )}
    </section>
  );
}
