import Link from 'next/link';
import { redirect } from 'next/navigation';

import { BlockedNotice } from '@/components/BlockedNotice';
import { ClearBrowserDrafts } from '@/components/ClearBrowserDrafts';
import { LogoMark } from '@/components/Logo';
import { Notice } from '@/components/Notice';
import { PasswordSignInForm } from '@/components/PasswordSignInForm';
import { SubmitButton } from '@/components/SubmitButton';
import { PreferencesForm } from '@/components/PreferencesForm';
import { RateGate } from '@/components/RateGate';
import { errorText, problemFields, translator, type Language } from '@/messages';
import { currentPreferences, type Preferences } from '@/preferences';
import { rateRefusal, rateSeconds, rateWaitOf } from '@/request-rate';
import { currentAccount, signUpOpen } from '@/server/accounts';
import { SIGNED_IN_HOME, currentSessionToken, endedPath, renewPath } from '@/server/session-cookies';
import { contactEmail } from '@/server/settings';

import styles from '../page.module.css';
import { passwordSignInAction } from './actions';
import { SIGN_IN_INFO_NOTICES, blockedUntil, signInNoticeFor, signInNoticeFrom, type SignInNotice } from './notice';

type SearchParams = Promise<Readonly<Record<string, string | string[] | undefined>>>;

/** This page's path, where an ended session comes back to. */
const HOME = '/sign-in';

/**
 * `?notice=` after a confirmed email change in a browser signed out (Story 8.4 part B): the screen says the address
 * changed. Only this value is ever shown, so the URL cannot put text on the page.
 */
const EMAIL_CHANGED = 'email_changed';

/**
 * `/sign-in` (at `/` until Story 10.1). Signed out, the sign-in screen: "Continuar com Google" and the preferences form; while password sign-up is open
 * (Story 8.1), also the password sign-in form above Google (Story 8.2) with "Esqueci minha senha" under it (Story 8.3),
 * and the way to `/sign-up`. Signed in, the shell's
 * first page. A sign-in outcome that a redirect put in `?signIn=` is shown only when it is one of the known codes; a
 * blocked account's comes with the contact address. `?notice=email_changed` says an email change was confirmed here.
 * Story 8.7: `?signIn=session.reauthentication_required` asks to sign in again to delete the account (a note, not an
 * error), and `?signIn=account.deleted` says the account was deleted, in place of the toast a signed-in page would show.
 */
export default async function SignInPage({ searchParams }: { readonly searchParams?: SearchParams } = {}) {
  const preferences = await currentPreferences();
  const query = (await searchParams) ?? {};
  let notice: SignInNotice | null = signInNoticeFrom(query.signIn);
  const token = await currentSessionToken();
  if (token !== null) {
    const account = await currentAccount(token);
    if (account.ok) {
      redirect(SIGNED_IN_HOME);
    }
    const { code } = problemFields(account.problem);
    if (code === 'session.required') {
      // An ended session: the stale cookie goes, then the sign-in screen says so once, and comes back here.
      redirect(endedPath(HOME));
    }
    if (code === 'session.renewal_required') {
      // The account's seal version rose (Story 1.10): renew the token, then go on as any
      // signed-in visitor here does (this page is no return path).
      redirect(renewPath(SIGNED_IN_HOME));
    }
    const wait = rateWaitOf(account.problem);
    if (wait !== null) {
      // Story 9.4: still signed in, so this is no place to ask for a sign-in.
      return <RateGate refused={rateRefusal(wait)} language={preferences.language} />;
    }
    // Any other failure says what happened.
    notice = signInNoticeFor(code);
  }
  return (
    <SignInScreen
      preferences={preferences}
      notice={notice}
      wait={rateSeconds(query.wait)}
      until={blockedUntil(query.until)}
      emailChanged={query.notice === EMAIL_CHANGED}
      signUp={await signUpOpen()}
      contact={contactEmail()}
      clearDrafts={token === null}
    />
  );
}

function SignInScreen({
  preferences,
  notice,
  wait,
  until,
  emailChanged,
  signUp,
  contact,
  clearDrafts,
}: {
  readonly preferences: Preferences;
  readonly notice: SignInNotice | null;
  /** The seconds to wait, for a sign-in refused for the request rate (Story 9.4). */
  readonly wait: number;
  /** When the block of a refused sign-in ends, if it does (Story 9.8). */
  readonly until: string | null;
  /** Whether an email change was just confirmed in this browser, signed out: then it says so above the card. */
  readonly emailChanged: boolean;
  /** Whether password sign-up is open: then the password form, with "Entrar" as the one solid pill, comes first. */
  readonly signUp: boolean;
  readonly contact: string;
  /**
   * F19: whether this browser holds no session cookie, so nobody is signed in here and the GM's unsent drafts go. Not
   * when a cookie is there but the account could not be read (the backend down): that GM may still be signed in.
   */
  readonly clearDrafts: boolean;
}) {
  const t = translator(preferences.language);
  return (
    <>
      {clearDrafts ? <ClearBrowserDrafts /> : null}
      {/* The theme and the language: settings of the screen, at its top right, apart from signing in. */}
      <header className={styles.top}>
        <PreferencesForm theme={preferences.theme} language={preferences.language} layout="inline" />
      </header>
      <main className={styles.main}>
        <div className={styles.entry}>
          {notice === null ? null : <SignInNoticeLine notice={notice} wait={wait} until={until} language={preferences.language} contact={contact} />}
          {emailChanged ? <Notice status="success" language={preferences.language} message={t('confirmEmail.changedSignedOut')} /> : null}
          <div className={styles.card}>
            <LogoMark className={styles.mark} />
            <h1 className={styles.heading}>{t('home.heading')}</h1>
            <p className={styles.lead}>{t('home.lead')}</p>
            {signUp ? (
              <>
                <PasswordSignInForm language={preferences.language} action={passwordSignInAction} />
                <p className={styles.forgot}>
                  <Link className={styles.inlineLink} href="/forgot-password">
                    {t('signIn.forgot')}
                  </Link>
                </p>
                <p className={styles.divider}>{t('signIn.or')}</p>
              </>
            ) : null}
            {/* A plain post answered with a 303: the browser always navigates in full to Google. Beside the password
                form it is outlined, as on /sign-up; alone it is the one way in. */}
            <form method="post" action="/sign-in/google" className={styles.signIn} aria-label={t('signIn.google')}>
              {signUp ? (
                <SubmitButton native>{t('signIn.google')}</SubmitButton>
              ) : (
                <SubmitButton native variant="solid">
                  {t('signIn.google')}
                </SubmitButton>
              )}
              <p className={styles.legal}>
                {t('signIn.legal')}{' '}
                <Link className={styles.inlineLink} href="/terms">
                  {t('signIn.terms')}
                </Link>
                {' · '}
                <Link className={styles.inlineLink} href="/privacy">
                  {t('signIn.privacy')}
                </Link>
              </p>
            </form>
            {signUp ? (
              <p className={styles.signUp}>
                <Link className={styles.inlineLink} href="/sign-up">
                  {t('signIn.signUp')}
                </Link>
              </p>
            ) : null}
          </div>
        </div>
      </main>
    </>
  );
}

function SignInNoticeLine({
  notice,
  wait,
  until,
  language,
  contact,
}: {
  readonly notice: SignInNotice;
  readonly wait: number;
  readonly until: string | null;
  readonly language: Language;
  readonly contact: string;
}) {
  // Story 8.7: the way back to delete an account and the deleted account are not errors.
  if (Object.hasOwn(SIGN_IN_INFO_NOTICES, notice)) {
    const { status, message } = SIGN_IN_INFO_NOTICES[notice as keyof typeof SIGN_IN_INFO_NOTICES];
    return <Notice status={status} language={language} message={translator(language)(message)} />;
  }
  const [category] = notice.split('.');
  const message = errorText({ category, code: notice, params: { retryAfterSeconds: wait } }, language);
  // A blocked account is told where to write (Story 8.2).
  const link =
    notice === 'request.account_blocked'
      ? { href: `mailto:${contact}`, label: translator(language)('signIn.contact', { address: contact }) }
      : undefined;
  if (link !== undefined && until !== null) {
    return <BlockedNotice until={until} language={language} link={link} />;
  }
  return <Notice status="danger" language={language} message={message} link={link} />;
}
