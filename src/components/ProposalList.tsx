'use client';

import { useRouter } from 'next/navigation';
import { startTransition, useActionState, useEffect, useId, useRef, useState } from 'react';

import type { Language } from '@/messages';
import type { Paging } from '@/paging';

import { ConfirmationDialog } from './ConfirmationDialog';
import { NamedIcon } from './Icons';
import { Pager } from './Pager';
import { PillButton } from './PillButton';
import styles from './ProposalList.module.css';
import { SubmitButton } from './SubmitButton';
import { TargetCombobox } from './TargetCombobox';
import { useProgress } from './useProgress';
import { useRefreshWhileMoving } from './useRefreshWhileMoving';

/**
 * The model's suggestion for a proposal that could not be approved as proposed, as a row shows it: still being asked
 * for, none could be made, or ready with its sentence ("Sugestão: renomear para «X»"), its reason and the decision
 * "Aplicar sugestão" posts.
 */
export type ProposalAdviceItem =
  | { readonly state: 'pending' }
  | { readonly state: 'failed' }
  | {
      readonly state: 'ready';
      readonly text: string;
      readonly reason: string | null;
      /** What the row's own controls would post: a rename with `name`, a merge with `target`, or a rejection. */
      readonly decision: 'rename' | 'merge' | 'reject';
      readonly name: string | null;
      readonly target: string | null;
    };

/** One pending ontology proposal as a row shows it (Story 4.4): read by the server, every word already translated. */
export type ProposalItem = {
  readonly id: string;
  /** The version a decision names. */
  readonly version: number;
  readonly kind: 'record_type' | 'term';
  readonly name: string;
  /** The kind in words ("Tipo de registro", "Termo"). */
  readonly kindLabel: string;
  /** Where it comes from: the material (and, on a material in several systems, the system); null for nothing to say. */
  readonly detail: string | null;
  /** A term's quoted definition, or a record type's when the material gives one; null for none. */
  readonly definition: string | null;
  /** Its examples, each a quote and its page, already in words ("«…», p. 40"). */
  readonly examples: readonly string[];
  /** What it may be merged into: the system's record types (for a type) or terms (for a term). */
  readonly targets: readonly { readonly id: string; readonly label: string }[];
  /** Why the row cannot be merged at all (a term whose name the system already has); null or absent when it can. */
  readonly mergeRefused?: string | null;
  /** The model's suggestion, when the backend asked for one; null for none. */
  readonly advice: ProposalAdviceItem | null;
};

export type ProposalTexts = {
  readonly examples: string;
  readonly definition: string;
  readonly approve: string;
  readonly rename: string;
  readonly renameLabel: string;
  readonly approveAs: string;
  readonly merge: string;
  readonly mergeLabel: string;
  readonly mergeInto: string;
  readonly noTargets: string;
  /** Said when the text typed in the merge field finds nothing. */
  readonly noMatch: string;
  readonly reject: string;
  readonly cancel: string;
  readonly stale: string;
  readonly viewCurrent: string;
  readonly actions: string;
  /** Names a row's suggestion ("Sugestão para «{name}»"). */
  readonly adviceLabel: string;
  readonly advicePending: string;
  readonly adviceFailed: string;
  readonly adviceApply: string;
};

/** What a decision answered: a refusal's text, or whether it was stale; `serial` counts the answers. */
export type ProposalDecisionState = { readonly error: string | null; readonly stale: boolean; readonly serial: number };

export const NO_DECISION: ProposalDecisionState = { error: null, stale: false, serial: 0 };

/** What "Aprovar todas" left to say: the text of a refusal, or nothing (a toast said what was approved). */
export type ProposalApproveAllState = { readonly error: string | null };

export const NO_APPROVALS: ProposalApproveAllState = { error: null };

/** "Aprovar todas" above the list: whose pending proposals it approves, and its words with the count already in them. */
export type ProposalApproveAll = {
  /** The Server Action it posts to: the form's `scope` and `id`. */
  readonly action: (previous: ProposalApproveAllState, form: FormData) => Promise<ProposalApproveAllState>;
  readonly scope: 'material' | 'system';
  readonly id: string;
  readonly texts: { readonly button: string; readonly title: string; readonly consequence: string };
};

export type ProposalListProps = {
  /** The list's accessible name. */
  readonly label: string;
  readonly items: readonly ProposalItem[];
  readonly texts: ProposalTexts;
  /** The Server Action every decision posts to: the form's `id`, `version`, `decision`, `name` and `target`. */
  readonly action: (previous: ProposalDecisionState, form: FormData) => Promise<ProposalDecisionState>;
  /** Where the rows stand in the whole list, and the list's address; without it the list is not paged. */
  readonly pages?: {
    readonly paging: Paging;
    readonly path: string;
    readonly query?: Readonly<Record<string, string>>;
    /** The query field that carries the page; `page` unless the screen pages two lists. */
    readonly field?: string;
  };
  /** "Aprovar todas", above the rows; without it the list has none. */
  readonly approveAll?: ProposalApproveAll;
  readonly language: Language;
};

/**
 * A list of pending ontology proposals (Story 4.4), on a system's "Ontologia" tab and on a material's page. A row shows
 * the proposed name (label type), its kind, where it comes from, a term's definition and its examples (muted, each
 * with its page), then four pills: "Aprovar" (as proposed), "Renomear" (an inline bordered field, then "Aprovar como"),
 * "Mesclar" (a field that searches the system's record types or terms of the same kind as the GM types,
 * {@link TargetCombobox}, then "Mesclar", unavailable until one is chosen) and "Rejeitar". Each
 * posts to one Server Action on the version the page read; the action says what it did in a toast and the page is read
 * again, so a decided proposal leaves the list. A refusal stays beside the row's pills; a stale decision (another tab
 * decided it first) says "Este item mudou em outra aba." with "Ver a versão atual", which reads the page again. Every
 * control is a button, a field or a select, so the whole row works from the keyboard; when a decided row leaves the
 * list while it held the focus, the focus goes to the next row's first pill.
 *
 * Above the rows, "Aprovar todas" ({@link ProposalApproveAll}) approves every pending proposal as proposed after a
 * confirmation that names how many. Those whose name is taken stay, and the backend asks the model how to resolve
 * each: a row then shows "Buscando uma sugestão…" (the page reads itself again every 5 s while any row waits, the way
 * a material's page does while it is processed), then the suggestion, its reason and "Aplicar sugestão", which posts
 * the same decision the row's own controls would, to the same action. The four pills stay.
 */
export function ProposalList({ label, items, texts, action, pages, approveAll, language }: ProposalListProps) {
  const list = useRef<HTMLUListElement>(null);
  const ids = items.map((item) => item.id).join(' ');
  const shown = useRef(ids);
  // The position of the row that last held the focus.
  const focused = useRef<number | null>(null);
  useEffect(() => {
    // A decided row left the list with the focus: it goes to the first pill of the row now in its place (the last row
    // when it was the last), rather than to the page's top. The first render takes nobody's focus.
    const lost = document.activeElement === document.body || document.activeElement === null;
    const rows = list.current === null ? [] : Array.from(list.current.children);
    if (shown.current !== ids && lost && focused.current !== null && rows.length > 0) {
      rows[Math.min(focused.current, rows.length - 1)]!.querySelector<HTMLButtonElement>('button')?.focus();
    }
    shown.current = ids;
  }, [ids]);
  useRefreshWhileMoving(items.some((item) => item.advice?.state === 'pending'));
  return (
    <>
      {approveAll === undefined ? null : <ApproveAll approveAll={approveAll} language={language} />}
      <ul
        ref={list}
        className={styles.list}
        data-guide="proposals"
        aria-label={label}
        onFocus={(event) => {
          const row = (event.target as HTMLElement).closest('li');
          const rows = list.current === null ? [] : Array.from(list.current.children);
          const index = row === null ? -1 : rows.indexOf(row);
          if (index >= 0) {
            focused.current = index;
          }
        }}
      >
        {items.map((item) => (
          <ProposalRow key={`${item.id}-${item.version}`} item={item} texts={texts} action={action} />
        ))}
      </ul>
      {pages === undefined ? null : (
        <Pager paging={pages.paging} path={pages.path} query={pages.query} field={pages.field} language={language} />
      )}
    </>
  );
}

/**
 * "Aprovar todas": a pill that opens the confirmation (what will be approved, with its count, and what happens to a
 * name already in use). Confirming posts to the Server Action, which says the outcome in a toast and reads the page
 * again; a refusal shows as an alert under the pill. The pill stays focusable while the approval runs
 * (`aria-disabled`, its presses ignored), so the focus the dialog gives back is still there when the answer comes.
 */
function ApproveAll({ approveAll, language }: { readonly approveAll: ProposalApproveAll; readonly language: Language }) {
  const { action, scope, id, texts } = approveAll;
  const [state, formAction, pending] = useActionState(action, NO_APPROVALS);
  const [confirming, setConfirming] = useState(false);
  const confirm = () => {
    setConfirming(false);
    const data = new FormData();
    data.set('scope', scope);
    data.set('id', id);
    startTransition(() => formAction(data));
  };
  return (
    <div className={styles.all}>
      <PillButton
        data-guide="approve-all"
        aria-haspopup="dialog"
        aria-disabled={pending}
        pending={pending}
        onClick={() => {
          if (!pending) {
            setConfirming(true);
          }
        }}
      >
        {texts.button}
      </PillButton>
      {state.error === null ? null : (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      )}
      <ConfirmationDialog
        open={confirming}
        title={texts.title}
        consequence={texts.consequence}
        confirmLabel={texts.button}
        confirmTone="solid"
        language={language}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}

type Mode = 'idle' | 'rename' | 'merge';

function ProposalRow({
  item,
  texts,
  action,
}: {
  readonly item: ProposalItem;
  readonly texts: ProposalTexts;
  readonly action: ProposalListProps['action'];
}) {
  const router = useRouter();
  const [refreshing, refresh] = useProgress();
  const [state, formAction, pending] = useActionState(action, NO_DECISION);
  const [mode, setMode] = useState<Mode>('idle');
  const input = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);
  // The merge target chosen in the search field; text that names none is no choice.
  const [target, setTarget] = useState<string | null>(null);
  const renamePill = useRef<HTMLButtonElement>(null);
  const mergePill = useRef<HTMLButtonElement>(null);
  const fieldId = useId();
  const errorId = useId();
  useEffect(() => {
    if (mode === 'rename') {
      input.current?.focus();
    } else if (mode === 'merge') {
      search.current?.focus();
    }
  }, [mode]);
  const close = () => {
    // Back to the pill that opened the field, once it is there again.
    const opener = mode === 'merge' ? mergePill : renamePill;
    setMode('idle');
    setTarget(null);
    queueMicrotask(() => opener.current?.focus());
  };
  const hidden = (
    <>
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="version" value={item.version} />
    </>
  );
  return (
    <li className={styles.item}>
      <div className={styles.head}>
        <span className={styles.lead} aria-hidden="true">
          <NamedIcon name={item.kind === 'term' ? 'info' : 'rules'} size={22} />
        </span>
        <span className={styles.name}>{item.name}</span>
        <span className={styles.kind}>{item.kindLabel}</span>
        {item.detail === null ? null : <span className={styles.detail}>{item.detail}</span>}
      </div>
      {item.definition === null ? null : (
        <p className={styles.definition}>
          <span className={styles.term}>{texts.definition}</span> {item.definition}
        </p>
      )}
      {item.examples.length === 0 ? null : (
        <ul className={styles.examples} aria-label={texts.examples}>
          {item.examples.map((example, index) => (
            // The same quote may stand on two pages: its position keeps the keys apart.
            <li key={`${index}:${example}`}>{example}</li>
          ))}
        </ul>
      )}
      {item.advice === null ? null : (
        // A live region that stays while the suggestion is asked for, so its arrival is announced.
        <div className={styles.advice} role="group" aria-label={texts.adviceLabel.replace('{name}', item.name)} aria-live="polite">
          {item.advice.state === 'ready' ? (
            <>
              <p className={styles.suggestion}>{item.advice.text}</p>
              {item.advice.reason === null ? null : <p className={styles.reason}>{item.advice.reason}</p>}
              <form className={styles.apply} action={formAction}>
                {hidden}
                <input type="hidden" name="decision" value={item.advice.decision} />
                {item.advice.name === null ? null : <input type="hidden" name="name" value={item.advice.name} />}
                {item.advice.target === null ? null : <input type="hidden" name="target" value={item.advice.target} />}
                <SubmitButton disabled={pending}>{texts.adviceApply}</SubmitButton>
              </form>
            </>
          ) : (
            <p className={styles.note}>{item.advice.state === 'pending' ? texts.advicePending : texts.adviceFailed}</p>
          )}
        </div>
      )}
      {mode === 'rename' ? (
        <form className={styles.inline} action={formAction}>
          {hidden}
          <input type="hidden" name="decision" value="rename" />
          <label className={styles.fieldLabel} htmlFor={fieldId}>
            {texts.renameLabel.replace('{name}', item.name)}
          </label>
          <input
            ref={input}
            id={fieldId}
            className={styles.input}
            name="name"
            defaultValue={item.name}
            required
            autoComplete="off"
            aria-invalid={state.error === null ? undefined : true}
            aria-describedby={state.error === null ? undefined : errorId}
          />
          <div className={styles.pills}>
            <PillButton type="submit" variant="solid" pending={pending} disabled={pending}>
              {texts.approveAs}
            </PillButton>
            <PillButton onClick={close}>{texts.cancel}</PillButton>
          </div>
        </form>
      ) : mode === 'merge' ? (
        <form className={styles.inline} action={formAction}>
          {hidden}
          <input type="hidden" name="decision" value="merge" />
          {item.targets.length === 0 ? (
            <p className={styles.note}>{item.mergeRefused ?? texts.noTargets}</p>
          ) : (
            <label className={styles.fieldLabel} htmlFor={fieldId}>
              {texts.mergeLabel.replace('{name}', item.name)}
            </label>
          )}
          {item.targets.length === 0 ? null : (
            <TargetCombobox
              ref={search}
              id={fieldId}
              name="target"
              options={item.targets}
              nothing={texts.noMatch}
              onChoice={setTarget}
              onCancel={close}
            />
          )}
          <div className={styles.pills}>
            <PillButton type="submit" variant="solid" pending={pending} disabled={pending || target === null}>
              {texts.mergeInto}
            </PillButton>
            <PillButton onClick={close}>{texts.cancel}</PillButton>
          </div>
        </form>
      ) : (
        <div className={styles.pills} role="group" data-guide="proposal-actions" aria-label={texts.actions.replace('{name}', item.name)}>
          <form action={formAction}>
            {hidden}
            <input type="hidden" name="decision" value="approve" />
            <SubmitButton disabled={pending}>{texts.approve}</SubmitButton>
          </form>
          <PillButton ref={renamePill} disabled={pending} onClick={() => setMode('rename')}>
            {texts.rename}
          </PillButton>
          <PillButton ref={mergePill} disabled={pending} onClick={() => setMode('merge')}>
            {texts.merge}
          </PillButton>
          <form action={formAction}>
            {hidden}
            <input type="hidden" name="decision" value="reject" />
            <SubmitButton variant="danger" disabled={pending}>
              {texts.reject}
            </SubmitButton>
          </form>
        </div>
      )}
      {state.stale ? (
        <div role="alert" className={styles.stale}>
          <span>{texts.stale}</span>
          <PillButton variant="quiet" pending={refreshing} disabled={refreshing} onClick={() => refresh(() => router.refresh())}>
            {texts.viewCurrent}
          </PillButton>
        </div>
      ) : state.error === null ? null : (
        <p id={errorId} role="alert" className={styles.error}>
          {state.error}
        </p>
      )}
    </li>
  );
}
