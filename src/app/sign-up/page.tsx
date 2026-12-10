import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { legalTextsFor } from '@/components/LegalText';
import { SubmitButton } from '@/components/SubmitButton';
import { PillLink } from '@/components/PillLink';
import { PreferencesForm } from '@/components/PreferencesForm';
import { SignUpForm } from '@/components/SignUpForm';
import { translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { currentAccount, signUpOpen } from '@/server/accounts';
import { currentSessionToken } from '@/server/session-cookies';

import styles from '../page.module.css';
import { signUpAction } from './actions';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('signUp.title') };
}

/**
 * `/sign-up` (Story 8.1): the password sign-up form, with "Continuar com Google" beside it and the way back to sign-in.
 * While the backend's switch is off (or the backend does not answer), it says sign-up is not open yet. A signed-in
 * visitor goes on to `/questions`, as on the other entry pages.
 */
export default async function SignUpPage() {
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
                <h1 className={styles.heading}>{t('signUp.title')}</h1>
                <p className={styles.lead}>{t('signUp.lead')}</p>
                <SignUpForm language={language} action={signUpAction} legal={legalTextsFor(language)} />
                <p className={styles.divider}>{t('signUp.or')}</p>
                {/* The same plain post as on the sign-in screen: the browser goes to Google in full. */}
                <form method="post" action="/sign-in/google" className={styles.signIn} aria-label={t('signIn.title')}>
                  <SubmitButton native>{t('signIn.google')}</SubmitButton>
                </form>
                <p className={styles.legal}>
                  {t('signUp.haveAccount')}{' '}
                  <Link className={styles.inlineLink} href="/sign-in">
                    {t('signUp.signIn')}
                  </Link>
                </p>
              </>
            ) : (
              <>
                <h1 className={styles.heading}>{t('signUp.closedTitle')}</h1>
                <p className={styles.lead}>{t('signUp.closedLead')}</p>
                <p className={styles.actions}>
                  <PillLink href="/sign-in" solid>
                    {t('signUp.back')}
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
