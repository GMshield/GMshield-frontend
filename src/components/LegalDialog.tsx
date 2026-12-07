'use client';

import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from 'react';

import { messagesFor, translator, type Language } from '@/messages';
import { termsDate } from '@/terms';

import { returnFocus, trapTab } from './ConfirmationDialog';
import { CloseIcon } from './Icons';
import styles from './LegalDialog.module.css';
import { PillButton, SolidPillButton } from './PillButton';
import type { LegalTexts } from './TermsConsent';

export type LegalDocument = 'terms' | 'privacy';

const DOCUMENTS: readonly LegalDocument[] = ['terms', 'privacy'];

export type LegalDialogProps = {
  readonly language: Language;
  readonly legal: LegalTexts;
  readonly version: string;
  /** The text shown, or `null` when the dialog is closed. */
  readonly open: LegalDocument | null;
  /** A tab was chosen. */
  readonly onShow: (document: LegalDocument) => void;
  /** The close button, Esc, or a press on the dimmed page around the dialog. */
  readonly onClose: () => void;
  /** "Li e aceito": the form ticks its box. */
  readonly onAccept: () => void;
};

/**
 * The terms of use and the privacy notice over the form that asks to accept them: a modal dialog with a tab per text,
 * the version's date, the text in the one area that scrolls, and "Fechar" and "Li e aceito" at the bottom, always in
 * view. It closes on Esc, on its close buttons and on a press on the dimmed page, and gives focus back to the link that
 * opened it. The tabs follow the ARIA tabs pattern: the arrows, Home and End move between them.
 */
export function LegalDialog({ language, legal, version, open, onShow, onClose, onAccept }: LegalDialogProps) {
  const t = translator(language);
  const text = messagesFor(language).legal.dialog;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Partial<Record<LegalDocument, HTMLButtonElement | null>>>({});
  const id = useId();
  const shown = open ?? 'terms';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (open !== null && !dialog.open) {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      tabRefs.current[open]?.focus();
    } else if (open === null && dialog.open) {
      dialog.close();
      returnFocus(openerRef);
    }
  }, [open]);

  // Another text starts at its top.
  useEffect(() => {
    if (bodyRef.current !== null) {
      bodyRef.current.scrollTop = 0;
    }
  }, [shown]);

  useEffect(() => () => returnFocus(openerRef), []);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'Tab') {
      trapTab(event);
    }
  }

  function onNativeCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    onClose();
  }

  // The dialog has no padding of its own, so a press on the dialog element itself is a press on the dimmed page.
  function onPress(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) {
      onClose();
    }
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    const index = DOCUMENTS.indexOf(shown);
    const next =
      event.key === 'ArrowRight' ? DOCUMENTS[(index + 1) % DOCUMENTS.length]
      : event.key === 'ArrowLeft' ? DOCUMENTS[(index - 1 + DOCUMENTS.length) % DOCUMENTS.length]
      : event.key === 'Home' ? DOCUMENTS[0]
      : event.key === 'End' ? DOCUMENTS.at(-1)
      : undefined;
    if (next !== undefined) {
      event.preventDefault();
      onShow(next);
      tabRefs.current[next]?.focus();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={`${id}-title`}
      onKeyDown={onKeyDown}
      onCancel={onNativeCancel}
      onClick={onPress}
    >
      <div className={styles.frame}>
        <div className={styles.head}>
          <div className={styles.titleRow}>
            <h2 id={`${id}-title`} className={styles.title}>
              {text.title}
            </h2>
            <button type="button" className={styles.close} aria-label={text.close} onClick={onClose}>
              <CloseIcon />
            </button>
          </div>
          <p className={styles.version}>{t('legal.version', { date: termsDate(language, version) })}</p>
          <div role="tablist" aria-label={text.title} className={styles.tabs}>
            {DOCUMENTS.map((document) => (
              <button
                key={document}
                ref={(element) => {
                  tabRefs.current[document] = element;
                }}
                type="button"
                role="tab"
                id={`${id}-tab-${document}`}
                aria-selected={shown === document}
                aria-controls={`${id}-panel`}
                tabIndex={shown === document ? 0 : -1}
                className={styles.tab}
                onClick={() => onShow(document)}
                onKeyDown={onTabKey}
              >
                {t(`legal.${document}.title`)}
              </button>
            ))}
          </div>
        </div>
        <div ref={bodyRef} id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${shown}`} className={styles.body}>
          {open === null ? null : legal[shown]}
        </div>
        <div className={styles.actions}>
          <PillButton onClick={onClose}>{text.close}</PillButton>
          <SolidPillButton onClick={onAccept}>{text.accept}</SolidPillButton>
        </div>
      </div>
    </dialog>
  );
}
