'use client';

import { startTransition, useActionState, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { translator, type Language } from '@/messages';

import styles from './AccountActions.module.css';
import { ConfirmationDialog } from './ConfirmationDialog';
import { NamedIcon } from './Icons';
import { BlockDetails, reasonText, type AutomaticBlock } from './BlockDetails';
import { PillButton } from './PillButton';
import { SubmitButton } from './SubmitButton';
import { useDisclosure } from './useDisclosure';

/**
 * What an administrator may do with an account: the allowlist (Story 9.6), block, unblock and delete (Story 9.7), and keep
 * an automatic block (Story 9.8), which only its dialog offers.
 */
export type AccountChange = 'add' | 'remove' | 'block' | 'unblock' | 'delete' | 'keep';

/** What the change left to say: the text of the refusal, or nothing; and whether a new sign-in is what it needs. */
export type AccountActionState = { readonly error: string | null; readonly reauthenticate: boolean };

const INITIAL: AccountActionState = { error: null, reauthenticate: false };
/** The changes that give something back; the others take something away and are in the danger colour. */
const GIVING: ReadonlySet<AccountChange> = new Set(['add', 'unblock']);
/** Between the panel and the button, and between the panel and the window's edge, in pixels. */
const GAP = 8;

export type AccountActionsProps = {
  readonly accountId: string;
  /** The account's name in the list, for the button's name and the dialog's title. */
  readonly name: string;
  /** Whether it is the account signed in: removing it says so. */
  readonly self: boolean;
  /** What applies to the account, in the menu's order; none, no button. */
  readonly changes: readonly Exclude<AccountChange, 'keep'>[];
  /** Its automatic block (Story 9.8), which "Ver bloqueio" opens; null when it is not under one. */
  readonly automaticBlock: AutomaticBlock | null;
  /** The list's address with its filters and page, to come back to. */
  readonly path: string;
  readonly language: Language;
  readonly action: (previous: AccountActionState, form: FormData) => Promise<AccountActionState>;
  /** "Entrar de novo", after a deletion refused for an old sign-in. */
  readonly signInAgain: (form: FormData) => Promise<void>;
};

/** Puts the panel under its button, its right edges together, or above it when there is no room; always in the window. */
function place(panel: HTMLElement, button: HTMLElement) {
  const at = button.getBoundingClientRect();
  const { width, height } = panel.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const below = at.bottom + GAP;
  const top = below + height + GAP <= clientHeight ? below : at.top - GAP - height;
  panel.style.left = `${Math.max(GAP, Math.min(at.right - width, clientWidth - width - GAP))}px`;
  panel.style.top = `${Math.max(GAP, Math.min(top, clientHeight - height - GAP))}px`;
}

/**
 * The actions of an account's row (Stories 9.6 and 9.7), behind one pill, "Ações". Each opens a confirmation that says
 * what changes for the account, and posts to the Server Action. A refusal shows under the pill as an alert; one for an
 * old sign-in comes with "Entrar de novo". The menu is in the top layer, so the table's frame never cuts it.
 */
export function AccountActions({ accountId, name, self, changes, automaticBlock, path, language, action, signInAgain }: AccountActionsProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, INITIAL);
  const { open, setOpen, container, button } = useDisclosure();
  const panel = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState(false);
  // What the dialog was opened for: it stays so if the list is read again meanwhile and the row's actions change.
  const [asked, setAsked] = useState<Exclude<AccountChange, 'keep'>>('add');
  // "Ver bloqueio": the block as it was when it opened, and when that was, so the dialog stays the same while it is open.
  const [viewed, setViewed] = useState<{ readonly block: AutomaticBlock; readonly at: number } | null>(null);
  const [viewing, setViewing] = useState(false);
  const id = useId();
  const label = t('administration.accounts.actions.menu');
  const offered = changes.length > 0;
  const shown = open && offered;

  useLayoutEffect(() => {
    const menu = panel.current;
    const opener = button.current;
    if (!shown || menu === null || opener === null) {
      return undefined;
    }
    // Not in every test environment.
    menu.showPopover?.();
    const follow = () => place(menu, opener);
    follow();
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
      menu.hidePopover?.();
    };
  }, [shown, button]);

  // Focus that leaves for another row closes it, so it never covers what has the focus.
  useEffect(() => {
    if (!shown) {
      return undefined;
    }
    const leave = (event: FocusEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('focusin', leave);
    return () => document.removeEventListener('focusin', leave);
  }, [shown, setOpen, container]);

  const view = (block: AutomaticBlock) => {
    setOpen(false);
    button.current?.focus();
    setViewed({ block, at: Date.now() });
    setViewing(true);
  };
  const ask = (change: Exclude<AccountChange, 'keep'>) => {
    setOpen(false);
    // The dialog gives focus back to what has it now.
    button.current?.focus();
    setAsked(change);
    setConfirming(true);
  };
  const post = (change: AccountChange) => {
    setConfirming(false);
    setViewing(false);
    const data = new FormData();
    data.set('id', accountId);
    data.set('change', change);
    data.set('path', path);
    startTransition(() => formAction(data));
  };
  const consequence = asked === 'remove' && self ? 'removeSelf' : asked;
  return (
    <div ref={container} className={styles.actions}>
      {offered ? (
        <>
          {/* aria-disabled, not disabled, while it runs: the dialog gives focus back here. */}
          <PillButton
            ref={button}
            className={styles.button}
            aria-label={`${label}: ${name}`}
            aria-expanded={open}
            aria-controls={id}
            aria-disabled={pending}
            pending={pending}
            onClick={() => {
              if (!pending) {
                setOpen(!open);
              }
            }}
          >
            {label}
            <NamedIcon name="chevronDown" size={16} />
          </PillButton>
          <div ref={panel} id={id} role="group" aria-label={`${label}: ${name}`} className={styles.panel} popover="manual" hidden={!open}>
            {automaticBlock === null ? null : (
              <PillButton
                variant="quiet"
                className={styles.item}
                aria-haspopup="dialog"
                data-change="view"
                onClick={() => view(automaticBlock)}
              >
                {t('administration.accounts.actions.viewBlock')}
              </PillButton>
            )}
            {changes.map((change) => (
              <PillButton
                key={change}
                variant="quiet"
                className={`${styles.item} ${GIVING.has(change) ? '' : styles.danger}`}
                aria-haspopup="dialog"
                data-change={change}
                onClick={() => ask(change)}
              >
                {t(`administration.accounts.actions.${change}`)}
              </PillButton>
            ))}
          </div>
        </>
      ) : null}
      {state.error === null || pending ? null : (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      )}
      {state.reauthenticate && !pending ? (
        <form action={signInAgain} className={styles.again}>
          <input type="hidden" name="path" value={path} />
          <SubmitButton>{t('administration.accounts.actions.signInAgain')}</SubmitButton>
        </form>
      ) : null}
      <ConfirmationDialog
        open={confirming}
        title={t(`administration.accounts.actions.${asked}Title`, { name })}
        consequence={t(`administration.accounts.actions.${consequence}Consequence`)}
        confirmLabel={t(`administration.accounts.actions.${asked}Confirm`)}
        confirmTone={GIVING.has(asked) ? 'solid' : 'danger'}
        language={language}
        onConfirm={() => post(asked)}
        onCancel={() => setConfirming(false)}
      />
      {viewed === null ? null : (
        <ConfirmationDialog
          open={viewing}
          title={t('administration.accounts.block.title', { name })}
          consequence={reasonText(viewed.block.kind, viewed.block.count, t)}
          confirmLabel={t('administration.accounts.actions.keep')}
          cancelLabel={t('administration.accounts.block.close')}
          secondary={{ label: t('administration.accounts.actions.unblock'), onClick: () => post('unblock') }}
          language={language}
          onConfirm={() => post('keep')}
          onCancel={() => setViewing(false)}
        >
          <BlockDetails block={viewed.block} now={viewed.at} language={language} />
        </ConfirmationDialog>
      )}
    </div>
  );
}
