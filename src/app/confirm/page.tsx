import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { homeWithNotice } from '@/app/sign-in/notice';
import { ConfirmSignUpForm } from '@/components/ConfirmSignUpForm';
import { PreferencesForm } from '@/components/PreferencesForm';
import { translator } from '@/messages';
import { currentPreferences } from '@/preferences';

import styles from '../page.module.css';
import { confirmSignUpAction } from './actions';
import { CONFIRMATION_TOKEN } from './form-state';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('confirm.title') };
}

/**
 * `/confirm?token=` (Story 8.1), the page a confirmation mail links to. Opening it changes nothing, so a mail scanner
 * that follows the link uses nothing up: it asks for the password chosen at sign-up, and "Confirmar" posts it with the
 * token to {@link confirmSignUpAction}. A malformed token goes straight to the sign-in screen with
 * `request.confirmation_invalid`. The token is never logged, and the proxy's `Referrer-Policy` keeps it out of any
 * other site's logs.
 */
export default async function ConfirmPage({ searchParams }: { readonly searchParams?: SearchParams } = {}) {
  const query = (await searchParams) ?? {};
  const token = query.token;
  if (typeof token !== 'string' || !CONFIRMATION_TOKEN.test(token)) {
    redirect(homeWithNotice('request.confirmation_invalid'));
  }
  const { theme, language } = await currentPreferences();
  const t = translator(language);
  return (
    <>
      <header className={styles.top}>
        <PreferencesForm theme={theme} language={language} layout="inline" />
      </header>
      <main className={styles.main}>
        <div className={styles.entry}>
          <div className={styles.card}>
            <h1 className={styles.heading}>{t('confirm.title')}</h1>
            <p className={styles.lead}>{t('confirm.lead')}</p>
            <ConfirmSignUpForm language={language} token={token} action={confirmSignUpAction} />
          </div>
        </div>
      </main>
    </>
  );
}
