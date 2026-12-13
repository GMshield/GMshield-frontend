'use client';

import { useCallback, useEffect, useRef } from 'react';

import { RULE_CHECK_CALLS, type RuleCheckCalls } from '@/client/ruleCheck';
import type { Translate } from '@/messages';
import type { NamedRecordType } from '@/record-types';

import { RuleCheckResult } from '../artifacts/RuleCheckResult';
import { useRuleCheck } from '../artifacts/useRuleCheck';
import type { SaveValues } from './SaveConfirmation';

/** What the card's check hands the conversation. */
export type DraftCheckHandle = { readonly recheck: () => void; readonly checkId: () => Promise<string | null> };

/** The core record type key of a rule: only a rule is checked. */
export const RULE = 'rule';

export type DraftRuleCheckProps = {
  readonly campaignId: string;
  /** The card's values as they are now. */
  readonly values: Omit<SaveValues, 'scope'>;
  readonly t: Translate;
  readonly recordTypes: readonly NamedRecordType[];
  /** Whether "Salvar" is under way. */
  readonly saving: boolean;
  /**
   * Hands over the card's check (null when the card goes): `recheck`, "check again if the content changed", which the
   * content editor calls when the GM leaves it, and `checkId`, the id a save sends (waiting for a start under way to
   * be answered, never for its result).
   */
  readonly register: (handle: DraftCheckHandle | null) => void;
  readonly onOverride: (recordId: string) => void;
  readonly onEdit: () => void;
  readonly onSaveAnyway: () => void;
  readonly calls?: RuleCheckCalls;
};

/**
 * The rule check of a draft's save confirmation (Story 7.5 part B): while the card's type is `rule`, its name and
 * content (no fields) are checked against the campaign's rules in play when the card appears, when the type becomes
 * `rule`, and when the GM leaves "Editar conteúdo" with the content changed since the last check. The result shows in the
 * card ({@link RuleCheckResult}) with its three pills per conflict; another type shows nothing and checks nothing. The
 * card's "Salvar" never waits for it: each save sends the newest check's id.
 */
export function DraftRuleCheck({
  campaignId,
  values,
  t,
  recordTypes,
  saving,
  register,
  onOverride,
  onEdit,
  onSaveAnyway,
  calls = RULE_CHECK_CALLS,
}: DraftRuleCheckProps) {
  const { view, start, clear, checkId } = useRuleCheck(campaignId, undefined, calls);
  const rule = values.recordType === RULE;
  const latest = useRef(values);
  // The content the last check read, so leaving the editor unchanged checks nothing again.
  const checked = useRef<string | null>(null);
  useEffect(() => {
    latest.current = values;
  }, [values]);

  const check = useCallback(() => {
    const now = latest.current;
    checked.current = now.content;
    void start({ name: now.name, fields: [], content: now.content });
  }, [start]);

  // The card appears as a rule, or its type becomes one: checked; another type: nothing shown.
  useEffect(() => {
    if (rule) {
      check();
    } else {
      checked.current = null;
      clear();
    }
  }, [rule, check, clear]);

  useEffect(() => {
    register({
      recheck: () => {
        if (latest.current.recordType === RULE && latest.current.content !== checked.current) {
          check();
        }
      },
      checkId,
    });
    return () => register(null);
  }, [register, check, checkId]);

  if (!rule || view === null) {
    return null;
  }
  return (
    <RuleCheckResult
      view={view}
      campaignId={campaignId}
      t={t}
      recordTypes={recordTypes}
      level={3}
      saving={saving}
      onOverride={onOverride}
      onEdit={onEdit}
      onSaveAnyway={onSaveAnyway}
    />
  );
}
