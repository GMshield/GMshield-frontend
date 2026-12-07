import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { AcceptTermsForm } from '@/components/AcceptTermsForm';
import { legalTextsFor } from '@/components/LegalText';
import { PillButton } from '@/components/PillButton';
import { PillLink } from '@/components/PillLink';
import { PreferencesForm } from '@/components/PreferencesForm';
import { RateGate } from '@/components/RateGate';
import { SignOutForm } from '@/components/SignOutForm';
import { problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { rateRefusal, rateWaitOf } from '@/request-rate';
import { currentAccount } from '@/server/accounts';
import { acceptTermsPath, currentSessionToken, endedPath, renewPath, safeReturnPath, signedInPath, signedOutPath } from '@/server/session-cookies';

import styles from '../page.module.css';
import { SIGN_IN_PATH } from '../sign-in/notice';
import { acceptTermsAction } from './actions';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('legal.accept.title') };
}

/**
 * `/accept-terms` (Story 10.2): asks an account on an older version of the terms to read and accept the current one, then
 * goes on to `?next=`. Who does not accept can sign out or open Account. It is outside the signed-in layout, which sends
 * such an account here. Without a session, or with one that ended or must be renewed, as any signed-in page.
 */
export default async function AcceptTermsPage({
  searchParams,
}: {
  readonly searchParams?: Promise<Readonly<Record<string, string | string[] | undefined>>>;
} = {}) {
  const next = safeReturnPath((await searchParams)?.next);
  const here = acceptTermsPath(next);
  const token = await currentSessionToken();
  if (token === null) {
    redirect(signedOutPath(here));
  }
  const { theme, language } = await currentPreferences();
  const account = await currentAccount(token);
  if (!account.ok) {
    const { code } = problemFields(account.problem);
    if (code === 'session.required') {
      redirect(endedPath(here));
    }
    if (code === 'session.renewal_required') {
      redirect(renewPath(here));
    }
    const wait = rateWaitOf(account.problem);
    if (wait !== null) {
      return <RateGate refused={rateRefusal(wait)} language={language} />;
    }
    redirect(SIGN_IN_PATH);
  }
  if (account.data.termsAccepted !== false) {
    redirect(signedInPath(next));
  }
  const t = translator(language);
  return (
    <>
      <header className={styles.top}>
        <PreferencesForm theme={theme} language={language} layout="inline" />
      </header>
      <main className={styles.main}>
        <div className={styles.entry}>
          <div className={styles.card}>
            <h1 className={styles.heading}>{t('legal.accept.title')}</h1>
            <p className={styles.lead}>{t('legal.accept.lead')}</p>
            <AcceptTermsForm language={language} next={next} action={acceptTermsAction} legal={legalTextsFor(language)} />
            <p className={styles.divider}>{t('legal.accept.otherwise')}</p>
            <div className={styles.actions}>
              <PillLink href="/account" prefetch={false}>
                {t('legal.accept.account')}
              </PillLink>
              <SignOutForm>
                <PillButton type="submit">{t('shell.signOut')}</PillButton>
              </SignOutForm>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
