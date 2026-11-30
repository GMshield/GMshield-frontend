'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { RULE_CHECK_CALLS, type CheckStarted, type RuleCheck, type RuleCheckCalls, type TypedRule } from '@/client/ruleCheck';
import { problemFields } from '@/messages';

/** How often a pending check is read again (Story 7.5 part B). */
export const RULE_CHECK_POLL_MS = 1_000;
/** How long a check is read before the screen stops and says it goes on (Story 7.5 part B). */
export const RULE_CHECK_PATIENCE_MS = 90_000;

/**
 * A check of a rule not saved yet as the screen holds it: pending (its id null while it is being started), done with
 * the check, failed (its code, if the check itself failed), or still running after {@link RULE_CHECK_PATIENCE_MS}.
 */
export type CheckView =
  | { readonly kind: 'pending'; readonly id: string | null }
  | { readonly kind: 'done'; readonly id: string; readonly check: RuleCheck }
  | { readonly kind: 'failed'; readonly id: string | null; readonly code: string | undefined }
  | { readonly kind: 'timeout'; readonly id: string };

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * The check of a rule before it is saved (Story 7.5 part B), shared by a draft's save confirmation and the hand-written
 * form: `start` checks the typed rule (any earlier run stops being read), then reads it every second until it is done
 * or failed (a 404, 401 or 403 read ends it failed; an outage is read again), and after 90 s stops and says it goes
 * on. `clear` stops reading and hides it. A start the backend refuses
 * as `request.invalid` (a blank name, a value outside its limits) shows nothing; `start` answers that refusal, so the
 * form can let the save say it. `onId` hears the newest check's id (null when there is none), which a save sends.
 * Nothing of the check is kept in the browser.
 */
export function useRuleCheck(campaignId: string, onId?: (id: string | null) => void, calls: RuleCheckCalls = RULE_CHECK_CALLS) {
  const [view, setView] = useState<CheckView | null>(null);
  const run = useRef<AbortController | null>(null);
  // The start under way (until its 202 or refusal), and the newest check's id once known.
  const starting = useRef<Promise<CheckStarted> | null>(null);
  const latestId = useRef<string | null>(null);
  const heard = useRef(onId);
  useEffect(() => {
    heard.current = onId;
  }, [onId]);
  useEffect(() => () => run.current?.abort(), []);

  const clear = useCallback(() => {
    run.current?.abort();
    run.current = null;
    starting.current = null;
    latestId.current = null;
    setView(null);
    heard.current?.(null);
  }, []);

  const start = useCallback(
    async (rule: TypedRule): Promise<CheckStarted> => {
      run.current?.abort();
      const controller = new AbortController();
      run.current = controller;
      const { signal } = controller;
      setView({ kind: 'pending', id: null });
      heard.current?.(null);
      latestId.current = null;
      const sent = calls.start(campaignId, rule);
      starting.current = sent;
      const started = await sent;
      if (signal.aborted) {
        return started;
      }
      starting.current = null;
      latestId.current = started.ok ? started.id : null;
      if (!started.ok) {
        const { code } = problemFields(started.problem);
        setView(code === 'request.invalid' ? null : { kind: 'failed', id: null, code: undefined });
        return started;
      }
      const id = started.id;
      heard.current?.(id);
      setView({ kind: 'pending', id });
      const deadline = Date.now() + RULE_CHECK_PATIENCE_MS;
      void (async () => {
        while (!signal.aborted) {
          await sleep(RULE_CHECK_POLL_MS, signal);
          if (signal.aborted) {
            return;
          }
          const read = await calls.read(id, signal);
          if (signal.aborted) {
            return;
          }
          if (read.ok && read.check.state === 'done') {
            setView({ kind: 'done', id, check: read.check });
            return;
          }
          if (read.ok && read.check.state === 'failed') {
            setView({ kind: 'failed', id, code: read.check.code });
            return;
          }
          // Not the account's (404), or the session is gone (401, 403): it ends; an outage is read again.
          if (!read.ok && (read.status === 404 || read.status === 401 || read.status === 403)) {
            setView({ kind: 'failed', id, code: undefined });
            return;
          }
          if (Date.now() >= deadline) {
            setView({ kind: 'timeout', id });
            return;
          }
        }
      })();
      return started;
    },
    [calls, campaignId],
  );

  /**
   * The id a save sends: the newest check's, waiting for a start under way to be answered (its 202 only, never its
   * result); null when there is none or the start was refused.
   */
  const checkId = useCallback(async (): Promise<string | null> => {
    const under = starting.current;
    if (under !== null) {
      const started = await under;
      return started.ok ? started.id : null;
    }
    return latestId.current;
  }, []);

  return { view, start, clear, checkId };
}

/** The id a save sends for this view: the check's, once it is known. */
export function checkIdOf(view: CheckView | null): string | null {
  return view === null ? null : view.id;
}
