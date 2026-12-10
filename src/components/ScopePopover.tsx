'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type SyntheticEvent } from 'react';

import type { Language } from '@/messages';

import { returnFocus, trapTab } from './ConfirmationDialog';
import { CloseIcon, NamedIcon } from './Icons';
import type { Scope } from './scope';
import { ScopeControls, type ScopeControlsHandle, type ScopeControlsProps } from './ScopeControls';
import styles from './ScopePopover.module.css';
import { useScopePopoverRegistry } from './ScopePopoverContext';

export type ScopePopoverProps = {
  /** "Campanha + Sistema · conhecimento do modelo desligado": the button's text. */
  readonly summary: string;
  /** "Escopo": spoken before the summary ("Escopo: Campanha + Sistema · …"), so the button says what it opens. */
  readonly label: string;
  /** The dialog's title, "Escopo da campanha". */
  readonly panel: string;
  /** "Fechar o escopo": the spoken name of the dialog's close button. */
  readonly close: string;
  readonly campaignId: string;
  readonly scope: Scope;
  readonly language: Language;
  readonly action: ScopeControlsProps['action'];
};

/**
 * The context bar's scope summary and its dialog (Story 3.6; a modal from 2026-12-07): a button showing the summary,
 * which opens the scope panel in a modal dialog (`showModal()`) titled "Escopo da campanha", with focus on its first
 * control and Tab kept inside it. Its body is the one thing that scrolls; the title and the panel's bar (the unsaved
 * changes, "Cancelar" and "Salvar") stay in view. Esc, the close button and a press on the dimmed page ask the panel to
 * close: with unsaved changes it asks once ("Descartar e fechar" discards), otherwise it closes and gives focus back to what
 * opened it. The panel stays mounted while the dialog is closed, so a save still running shows its answer once it opens
 * again; it is keyed by the campaign, so a campaign chosen meanwhile starts it again. Story 3.8: it hands
 * `ScopePopoverProvider` its opener, so the page can open it (the offer under a silent answer), focus going back to the
 * offer when it closes. Under 768px the summary is not shown, but the dialog still opens that way.
 */
export function ScopePopover({ summary, label, panel, close, campaignId, scope, language, action }: ScopePopoverProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<ScopeControlsHandle>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Where the last press started: a drag from inside the panel that ends on the dimmed page does not close it.
  const pressedRef = useRef<EventTarget | null>(null);
  const registry = useScopePopoverRegistry();

  useEffect(() => {
    if (registry === null) {
      return undefined;
    }
    registry.register(() => setOpen(true));
    return () => registry.register(null);
  }, [registry]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      // Where a click does not focus the button (Safari), the focus is on the page: it goes back to the button then.
      const active = document.activeElement;
      openerRef.current = active instanceof HTMLElement && active !== document.body ? active : triggerRef.current;
      dialog.showModal();
      // Focus goes to the panel's first control (the first tier's switch), past the title and the close button.
      contentRef.current?.querySelector<HTMLElement>('button, input')?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      returnFocus(openerRef);
    }
  }, [open]);

  // Unmounted while open: focus still goes back to the opener.
  useEffect(() => () => returnFocus(openerRef), []);

  const requestClose = () => controlsRef.current?.requestClose();

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      requestClose();
      return;
    }
    if (event.key === 'Tab') {
      trapTab(event);
    }
  }

  // The browser's own close request (a back gesture): the panel decides, as for Esc.
  function onNativeCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    requestClose();
  }

  // Closed by the browser with no cancel event first (or by anything but this component): the state follows, and the
  // focus goes back to the opener. Closed by this component, `open` is already false.
  function onNativeClose() {
    if (open) {
      setOpen(false);
      returnFocus(openerRef);
    }
  }

  function onPressStart(event: PointerEvent<HTMLDialogElement>) {
    pressedRef.current = event.target;
  }

  // The dialog has no padding of its own, so a press on the dialog element itself is a press on the dimmed page; it
  // closes only when it also started there.
  function onPress(event: MouseEvent<HTMLDialogElement>) {
    const started = pressedRef.current;
    pressedRef.current = null;
    if (event.target === event.currentTarget && started === event.currentTarget) {
      requestClose();
    }
  }

  return (
    <div className={styles.popover}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        data-guide="scope"
        // Its name holds the words shown (WCAG 2.5.3), after what they summarise.
        aria-label={`${label}: ${summary}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(true)}
      >
        <span className={styles.chevron}>
          <NamedIcon name="view" size={16} />
        </span>
        <span className={styles.summary}>{summary}</span>
        <span className={styles.chevron}>
          <NamedIcon name="chevronDown" size={16} />
        </span>
      </button>
      <dialog
        ref={dialogRef}
        id={id}
        className={styles.dialog}
        aria-labelledby={`${id}-title`}
        onKeyDown={onKeyDown}
        onCancel={onNativeCancel}
        onClose={onNativeClose}
        onPointerDown={onPressStart}
        onClick={onPress}
      >
        <div className={styles.head}>
          <h2 id={`${id}-title`} className={styles.title}>
            {panel}
          </h2>
          <button type="button" className={styles.close} aria-label={close} onClick={requestClose}>
            <CloseIcon />
          </button>
        </div>
        <div ref={contentRef} className={styles.content}>
          <ScopeControls key={campaignId} ref={controlsRef} campaignId={campaignId} scope={scope} language={language} action={action} onClose={() => setOpen(false)} />
        </div>
      </dialog>
    </div>
  );
}
