'use client';

import { Fragment, useRef, useState, type MouseEvent, type ReactNode } from 'react';

import { messagesFor, type Language } from '@/messages';

import { LegalDialog, type LegalDocument } from './LegalDialog';
import styles from './TermsConsent.module.css';

/** Both texts, rendered on the server (`legalTextsFor`), for the dialog. */
export type LegalTexts = { readonly terms: ReactNode; readonly privacy: ReactNode };

export type TermsConsentProps = {
  readonly language: Language;
  readonly legal: LegalTexts;
  /** The version the form sends, as `termsVersion`: the dialog says its date. */
  readonly version: string;
  readonly defaultChecked: boolean;
  readonly invalid: boolean;
  readonly describedBy?: string;
};

const LINK_PATH: Record<LegalDocument, string> = { terms: '/terms', privacy: '/privacy' };

/** A plain press opens the dialog; a press that asks for a new tab or window keeps the link's own way. */
function pressedPlainly(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * The acceptance of the terms of use and the privacy notice in one line (sign-up, the username step of a first sign-in,
 * `/accept-terms`): the box, and a sentence whose names of the two texts open them in a dialog over the form, so
 * reading them never leaves what was typed. The sentence reads as the box's name, the same as before the dialog. "Li e
 * aceito" in the dialog ticks the box. Without JavaScript the names are links to `/terms` and `/privacy` in a new tab.
 */
export function TermsConsent({ language, legal, version, defaultChecked, invalid, describedBy }: TermsConsentProps) {
  const text = messagesFor(language).legal.consent;
  const [open, setOpen] = useState<LegalDocument | null>(null);
  const boxRef = useRef<HTMLInputElement>(null);
  const names: Record<LegalDocument, string> = { terms: text.terms, privacy: text.privacy };
  const parts = text.sentence.split(/(\{terms\}|\{privacy\})/);
  return (
    <>
      <div className={styles.consent}>
        <label className={styles.check}>
          <input
            ref={boxRef}
            type="checkbox"
            name="terms"
            value="accepted"
            defaultChecked={defaultChecked}
            aria-invalid={invalid}
            aria-describedby={describedBy}
          />
          <span>
            {parts.map((part, index) => {
              const document = part === '{terms}' ? 'terms' : part === '{privacy}' ? 'privacy' : null;
              return document === null ? (
                <Fragment key={index}>{part}</Fragment>
              ) : (
                <a
                  key={index}
                  className={styles.link}
                  href={LINK_PATH[document]}
                  target="_blank"
                  rel="noopener"
                  aria-haspopup="dialog"
                  data-terms-open={document}
                  onClick={(event) => {
                    if (pressedPlainly(event)) {
                      event.preventDefault();
                      setOpen(document);
                    }
                  }}
                >
                  {names[document]}
                </a>
              );
            })}
          </span>
        </label>
      </div>
      <LegalDialog
        language={language}
        legal={legal}
        version={version}
        open={open}
        onShow={setOpen}
        onClose={() => setOpen(null)}
        onAccept={() => {
          if (boxRef.current !== null) {
            boxRef.current.checked = true;
          }
          setOpen(null);
        }}
      />
    </>
  );
}
