import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ForgotPasswordForm } from '@/components/ForgotPasswordForm';
import { PillLink } from '@/components/PillLink';
import { PreferencesForm } from '@/components/PreferencesForm';
import { translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { currentAccount, signUpOpen } from '@/server/accounts';
import { currentSessionToken } from '@/server/session-cookies';

import styles from '../page.module.css';
import { requestRecoveryAction } from './actions';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('recovery.forgotTitle') };
}

/**
 * `/forgot-password` (Story 8.3), from "Esqueci minha senha" on `/sign-in`: the account's address and "Enviar link". It exists
 * only while password sign-up is open; otherwise (or when the backend does not answer) it says recovery is not open
 * yet. A signed-in visitor goes on to `/questions`, as on the other entry pages.
 */
export default async function ForgotPasswordPage() {
  const token = await currentSessionToken();
  if (token !== null && (await currentAccount(token)).ok) {
    redirect('/questions');
  }
  const { theme, language } = await currentPreferences();
  const t = translator(language);
  const open = await signUpOpen();
  return (
    <>
      <header className={styles.top}>
        <PreferencesForm theme={theme} language={language} layout="inline" />
      </header>
      <main className={styles.main}>
        <div className={styles.entry}>
          <div className={styles.card}>
            {open ? (
              <>
                <h1 className={styles.heading}>{t('recovery.forgotTitle')}</h1>
                <p className={styles.lead}>{t('recovery.forgotLead')}</p>
                <ForgotPasswordForm language={language} action={requestRecoveryAction} />
                <p className={styles.back}>
                  <Link className={styles.inlineLink} href="/sign-in">
                    {t('recovery.back')}
                  </Link>
                </p>
              </>
            ) : (
              <>
                <h1 className={styles.heading}>{t('recovery.closedTitle')}</h1>
                <p className={styles.lead}>{t('signUp.closedLead')}</p>
                <p className={styles.actions}>
                  <PillLink href="/sign-in" solid>
                    {t('recovery.back')}
                  </PillLink>
                </p>
              </>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
