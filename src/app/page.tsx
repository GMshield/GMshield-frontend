import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ClearBrowserDrafts } from '@/components/ClearBrowserDrafts';
import { Logo } from '@/components/Logo';
import { PillLink } from '@/components/PillLink';
import { PreferencesForm } from '@/components/PreferencesForm';
import { Dots, OpenBook, Sword } from '@/components/landing/Drawings';
import { LandingNav } from '@/components/landing/LandingNav';
import { messagesFor, problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { currentAccount } from '@/server/accounts';
import { SIGNED_IN_HOME, currentSessionToken, renewPath } from '@/server/session-cookies';
import { contactEmail } from '@/server/settings';

import styles from './landing.module.css';
import { SIGN_IN_PATH } from './sign-in/notice';

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** The steps of "Como funciona", in order. */
const STEPS = ['upload', 'campaign', 'ask'] as const;

/** An address from before Story 10.1, when `/` was the sign-in screen and showed its notices: the same query there. */
function oldNoticeLink(query: Query): string | null {
  if (query.signIn === undefined && query.notice === undefined) {
    return null;
  }
  const same = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    for (const one of value === undefined ? [] : [value].flat()) {
      same.append(name, one);
    }
  }
  return `${SIGN_IN_PATH}?${same}`;
}

/**
 * Whether a live session is here, and whether there is no session cookie at all (F19: then the GM's unsent drafts go).
 * Without a session cookie the backend is not asked. A seal version that rose renews the session and comes back; any
 * other failure (an ended session, the backend down, a rate refusal) counts as signed out, and nothing is said here.
 */
async function sessionHere(): Promise<{ readonly signedIn: boolean; readonly noCookie: boolean }> {
  const token = await currentSessionToken();
  if (token === null) {
    return { signedIn: false, noCookie: true };
  }
  const account = await currentAccount(token);
  if (!account.ok && problemFields(account.problem).code === 'session.renewal_required') {
    redirect(renewPath('/'));
  }
  return { signedIn: account.ok, noCookie: false };
}

/**
 * `/`, the public landing page (Story 10.1): what GMshield is, how it works, about and contact, for anyone. It looks the
 * same in every theme. Signed in, "Começar" and the one button of the navigation go to `/questions`. The sign-in screen,
 * here until then, is at `/sign-in`.
 */
export default async function LandingPage({ searchParams }: { readonly searchParams?: Promise<Query> } = {}) {
  const moved = oldNoticeLink((await searchParams) ?? {});
  if (moved !== null) {
    redirect(moved);
  }
  const [{ theme, language }, { signedIn, noCookie }] = await Promise.all([currentPreferences(), sessionHere()]);
  const t = translator(language);
  const address = contactEmail();
  const [beforeAddress, afterAddress] = messagesFor(language).landing.contact.text.split('{address}');
  return (
    <div className={styles.page} id="top">
      {/* F19: no session cookie here, so nobody is signed in in this browser. */}
      {noCookie ? <ClearBrowserDrafts /> : null}
      <header className={styles.hero}>
        <LandingNav signedIn={signedIn} language={language} />
        <div className={styles.welcome}>
          <p className={styles.tagline}>{t('landing.hero.tagline')}</p>
          <h1 className={styles.title}>{t('landing.hero.title')}</h1>
          <p className={styles.start}>
            <PillLink href={signedIn ? SIGNED_IN_HOME : '/sign-up'} prefetch={false}>
              {t('landing.hero.start')}
            </PillLink>
          </p>
        </div>
      </header>
      <main className={styles.main}>
        <section className={styles.intro} aria-labelledby="intro-title">
          <div className={styles.drawings} data-side="left">
            <Sword className={styles.sword} />
            <Dots className={styles.dots} />
          </div>
          <div className={styles.introText}>
            <h2 className={styles.heading} id="intro-title">
              {t('landing.intro.title')}
            </h2>
            <p className={styles.paragraph}>{t('landing.intro.text')}</p>
            <p className={styles.start}>
              <PillLink href="#how-it-works" prefetch={false}>
                {t('landing.intro.how')}
              </PillLink>
            </p>
          </div>
          <div className={styles.drawings} data-side="right">
            <OpenBook className={styles.book} />
            <Dots className={styles.dots} />
          </div>
        </section>
        <section className={styles.section} id="how-it-works" aria-labelledby="how-title">
          <h2 className={styles.heading} id="how-title">
            {t('landing.how.title')}
          </h2>
          <ol className={styles.steps}>
            {STEPS.map((step, index) => (
              <li key={step} className={styles.step}>
                <span className={styles.number} aria-hidden="true">
                  {index + 1}
                </span>
                <h3 className={styles.stepTitle}>{t(`landing.how.${step}.title`)}</h3>
                <p className={styles.stepText}>{t(`landing.how.${step}.text`)}</p>
              </li>
            ))}
          </ol>
        </section>
        {/* About and contact are one paragraph each: side by side in one panel, not two thin sections. */}
        <div className={styles.info}>
          <section className={styles.infoPart} id="about" aria-labelledby="about-title">
            <h2 className={styles.infoHeading} id="about-title">
              {t('landing.about.title')}
            </h2>
            <p className={styles.infoText}>{t('landing.about.text')}</p>
          </section>
          <section className={styles.infoPart} id="contact" aria-labelledby="contact-title">
            <h2 className={styles.infoHeading} id="contact-title">
              {t('landing.contact.title')}
            </h2>
            <p className={styles.infoText}>
              {beforeAddress}
              <a className={styles.address} href={`mailto:${address}`}>
                {address}
              </a>
              {afterAddress}
            </p>
          </section>
        </div>
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerRow}>
          <Logo name={t('app.title')} />
          <nav aria-label={t('landing.footer.label')}>
            <ul className={styles.footerLinks}>
              <li>
                <Link className={styles.footerLink} href="/terms" prefetch={false}>
                  {t('landing.footer.terms')}
                </Link>
              </li>
              <li>
                <Link className={styles.footerLink} href="/privacy" prefetch={false}>
                  {t('landing.footer.privacy')}
                </Link>
              </li>
              <li>
                <a className={styles.footerLink} href="#contact">
                  {t('landing.footer.contact')}
                </a>
              </li>
            </ul>
          </nav>
          <PreferencesForm theme={theme} language={language} layout="inline" languageOnly />
        </div>
      </footer>
    </div>
  );
}
