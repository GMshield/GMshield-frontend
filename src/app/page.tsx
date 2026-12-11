import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ClearBrowserDrafts } from '@/components/ClearBrowserDrafts';
import { NamedIcon } from '@/components/Icons';
import { Logo } from '@/components/Logo';
import { PillLink } from '@/components/PillLink';
import { PreferencesForm } from '@/components/PreferencesForm';
import { OpenBook, Sword } from '@/components/landing/Drawings';
import { LandingNav } from '@/components/landing/LandingNav';
import { messagesFor, problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { currentAccount } from '@/server/accounts';
import { SIGNED_IN_HOME, currentSessionToken, renewPath } from '@/server/session-cookies';
import { contactEmail } from '@/server/settings';

import styles from './landing.module.css';
import { SIGN_IN_PATH } from './sign-in/notice';

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** What an answer gives, beside the example of one. */
const POINTS = ['cited', 'page', 'silent'] as const;

/** The creation assistants' cards, each with its icon from the sidebar, then what a saved draft becomes. */
const ASSISTANTS = [
  ['rules', 'rules'],
  ['stories', 'stories'],
  ['character-creation', 'character-creation'],
  ['monsters', 'monsters'],
  ['encounters', 'encounters'],
  ['artifacts', 'bookmark'],
] as const;

/** The steps of "Como funciona", in order. */
const STEPS = ['upload', 'campaign', 'ask'] as const;

/** What stays the GM's own. */
const YOURS = [
  ['private', 'eye'],
  ['grounded', 'search'],
  ['control', 'settings'],
] as const;

/** The two sources of the example answer, by their number. */
const SOURCES = ['sourceOne', 'sourceTwo'] as const;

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
 * same in every theme. Signed in, "Começar" and the buttons that open the application go to `/questions`. The sign-in
 * screen, here until then, is at `/sign-in`.
 *
 * Landing refactor (2026-12-10): under the illustrated hero the page says what GMshield does now. An answer with its
 * sources (with an example of one, which is text only: nothing in it can be pressed), the creation assistants, the three
 * steps, what stays the GM's own, a closing invitation, then about and contact. The one solid button is the
 * navigation's.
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
  const start = signedIn ? SIGNED_IN_HOME : '/sign-up';
  return (
    <div className={styles.page}>
      {/* F19: no session cookie here, so nobody is signed in in this browser. */}
      {noCookie ? <ClearBrowserDrafts /> : null}
      <header className={styles.hero}>
        <LandingNav signedIn={signedIn} language={language} />
        <div className={styles.welcome}>
          <p className={styles.tagline}>{t('landing.hero.tagline')}</p>
          <h1 className={styles.title}>{t('landing.hero.title')}</h1>
          <p className={styles.lead}>{t('landing.hero.lead')}</p>
          <p className={styles.actions}>
            <PillLink href={start} prefetch={false}>
              {t('landing.hero.start')}
            </PillLink>
            <a className={styles.more} href="#how-it-works">
              {t('landing.hero.how')}
              <NamedIcon name="chevronDown" size={16} />
            </a>
          </p>
        </div>
      </header>
      <main className={styles.main}>
        <section className={styles.split} id="features" aria-labelledby="features-title">
          <div className={styles.splitText}>
            <p className={styles.eyebrow}>{t('landing.features.eyebrow')}</p>
            <h2 className={styles.heading} id="features-title">
              {t('landing.features.title')}
            </h2>
            <p className={styles.paragraph}>{t('landing.features.text')}</p>
            <ul className={styles.points}>
              {POINTS.map((point) => (
                <li key={point} className={styles.point}>
                  <span className={styles.pointMark}>
                    <NamedIcon name="check" size={16} />
                  </span>
                  {t(`landing.features.points.${point}`)}
                </li>
              ))}
            </ul>
          </div>
          {/* An example of an answer, as text: the question, the answer with its numbered sources, and the sources. */}
          <figure className={styles.preview}>
            <div className={styles.previewCard}>
              <p className={styles.previewArea}>
                <NamedIcon name="questions" size={16} />
                {t('landing.preview.area')}
              </p>
              <p className={styles.previewQuestion}>{t('landing.preview.question')}</p>
              <p className={styles.previewAnswer}>
                {t('landing.preview.answerOne')}
                <sup className={styles.previewMark}>1</sup> {t('landing.preview.answerTwo')}
                <sup className={styles.previewMark}>2</sup>
              </p>
              <p className={styles.previewSourcesLabel}>{t('landing.preview.sources')}</p>
              <ol className={styles.previewSources}>
                {SOURCES.map((source, index) => (
                  <li key={source} className={styles.previewSource}>
                    <span className={styles.previewNumber}>{index + 1}</span>
                    <span className={styles.previewTier}>{t(`landing.preview.${source}.tier`)}</span>
                    <span className={styles.previewName}>{t(`landing.preview.${source}.name`)}</span>
                  </li>
                ))}
              </ol>
            </div>
            <figcaption className={styles.caption}>{t('landing.preview.caption')}</figcaption>
          </figure>
        </section>
        <section id="assistants" aria-labelledby="assistants-title">
          <div className={styles.sectionHead}>
            <p className={styles.eyebrow}>{t('landing.assistants.eyebrow')}</p>
            <h2 className={styles.heading} id="assistants-title">
              {t('landing.assistants.title')}
            </h2>
            <p className={styles.paragraph}>{t('landing.assistants.text')}</p>
          </div>
          <ul className={styles.cards}>
            {ASSISTANTS.map(([item, icon]) => (
              <li key={item} className={styles.card}>
                <span className={styles.cardIcon}>
                  <NamedIcon name={icon} />
                </span>
                <h3 className={styles.cardTitle}>{t(`landing.assistants.items.${item}.title`)}</h3>
                <p className={styles.cardText}>{t(`landing.assistants.items.${item}.text`)}</p>
              </li>
            ))}
          </ul>
        </section>
        <section id="how-it-works" aria-labelledby="how-title">
          <div className={styles.sectionHead}>
            <h2 className={styles.heading} id="how-title">
              {t('landing.how.title')}
            </h2>
          </div>
          <ol className={styles.steps}>
            {STEPS.map((step, index) => (
              <li key={step} className={styles.step}>
                <span className={styles.number} aria-hidden="true">
                  {index + 1}
                </span>
                <h3 className={styles.cardTitle}>{t(`landing.how.${step}.title`)}</h3>
                <p className={styles.cardText}>{t(`landing.how.${step}.text`)}</p>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="yours-title">
          <div className={styles.sectionHead}>
            <h2 className={styles.heading} id="yours-title">
              {t('landing.yours.title')}
            </h2>
          </div>
          <ul className={styles.yours}>
            {YOURS.map(([item, icon]) => (
              <li key={item} className={styles.yoursItem}>
                <span className={styles.yoursIcon}>
                  <NamedIcon name={icon} />
                </span>
                <h3 className={styles.cardTitle}>{t(`landing.yours.items.${item}.title`)}</h3>
                <p className={styles.cardText}>{t(`landing.yours.items.${item}.text`)}</p>
              </li>
            ))}
          </ul>
        </section>
        {/* The closing invitation, between the page's two line drawings. Signed in, it opens the application. */}
        <section className={styles.cta} aria-labelledby="cta-title">
          <Sword className={styles.sword} />
          <div className={styles.ctaText}>
            <h2 className={styles.heading} id="cta-title">
              {t('landing.cta.title')}
            </h2>
            {signedIn ? null : <p className={styles.paragraph}>{t('landing.cta.text')}</p>}
            <p className={styles.actions}>
              <PillLink href={start} prefetch={false}>
                {t(signedIn ? 'landing.nav.open' : 'landing.nav.signUp')}
              </PillLink>
            </p>
          </div>
          <OpenBook className={styles.book} />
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
