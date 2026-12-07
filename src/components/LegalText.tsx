import Link from 'next/link';
import { Fragment } from 'react';

import styles from '@/app/page.module.css';
import { messagesFor, translator, type Language } from '@/messages';
import { currentPreferences } from '@/preferences';
import { contactEmail } from '@/server/settings';
import { TERMS_VERSION, termsDate } from '@/terms';

import legal from './LegalText.module.css';
import type { LegalTexts } from './TermsConsent';

/** A section's text, with the contact address in place of each `{contact}`. */
function withContact(text: string, address: string) {
  return text.split('{contact}').map((part, index) => (
    <Fragment key={index}>
      {index === 0 ? null : (
        <a className={legal.address} href={`mailto:${address}`}>
          {address}
        </a>
      )}
      {part}
    </Fragment>
  ));
}

export type LegalSectionsProps = {
  readonly text: 'terms' | 'privacy';
  readonly language: Language;
  /** `h2` on its own page, `h3` inside the dialog, whose title is the `h2`. */
  readonly level?: 2 | 3;
};

/** The numbered sections of the terms of use or of the privacy notice: on their page and in the forms' dialog. */
export function LegalSections({ text, language, level = 2 }: LegalSectionsProps) {
  const address = contactEmail();
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <ol className={legal.sections}>
      {Object.entries(messagesFor(language).legal[text].sections).map(([key, section], index) => (
        <li key={key}>
          <Heading className={legal.title}>
            {index + 1}. {section.title}
          </Heading>
          <p className={legal.paragraph}>{withContact(section.text, address)}</p>
        </li>
      ))}
    </ol>
  );
}

/** Both texts as the forms' dialog shows them (sign-up, the username step, `/accept-terms`). */
export function legalTextsFor(language: Language): LegalTexts {
  return {
    terms: <LegalSections text="terms" language={language} level={3} />,
    privacy: <LegalSections text="privacy" language={language} level={3} />,
  };
}

/** The terms of use or the privacy notice (Story 10.2): the version's date, then the numbered sections. */
export async function LegalText({ text }: { readonly text: 'terms' | 'privacy' }) {
  const { language } = await currentPreferences();
  const t = translator(language);
  return (
    <main className={styles.main}>
      <h1 className={styles.heading}>{t(`legal.${text}.title`)}</h1>
      <p className={styles.lead}>
        <time dateTime={TERMS_VERSION}>{t('legal.version', { date: termsDate(language) })}</time>
      </p>
      <LegalSections text={text} language={language} />
      <Link className={styles.link} href="/">
        {t('legal.home')}
      </Link>
    </main>
  );
}
