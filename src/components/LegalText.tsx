import Link from 'next/link';
import { Fragment } from 'react';

import styles from '@/app/page.module.css';
import { messagesFor, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { contactEmail } from '@/server/settings';
import { TERMS_VERSION, termsDate } from '@/terms';

import legal from './LegalText.module.css';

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

/** The terms of use or the privacy notice (Story 10.2): the version's date, then the numbered sections. */
export async function LegalText({ text }: { readonly text: 'terms' | 'privacy' }) {
  const { language } = await currentPreferences();
  const t = translator(language);
  const address = contactEmail();
  return (
    <main className={styles.main}>
      <h1 className={styles.heading}>{t(`legal.${text}.title`)}</h1>
      <p className={styles.lead}>
        <time dateTime={TERMS_VERSION}>{t('legal.version', { date: termsDate(language) })}</time>
      </p>
      <ol className={legal.sections}>
        {Object.entries(messagesFor(language).legal[text].sections).map(([key, section], index) => (
          <li key={key}>
            <h2 className={legal.title}>
              {index + 1}. {section.title}
            </h2>
            <p className={legal.paragraph}>{withContact(section.text, address)}</p>
          </li>
        ))}
      </ol>
      <Link className={styles.link} href="/">
        {t('legal.home')}
      </Link>
    </main>
  );
}
