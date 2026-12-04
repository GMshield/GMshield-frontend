import Link from 'next/link';

import { Logo } from '@/components/Logo';
import { PillLink } from '@/components/PillLink';
import { translator, type Language } from '@/messages';

import styles from './LandingNav.module.css';

/**
 * The landing page's navigation (Story 10.1): a glass pill with the logo, the five links, then "Login" and "Criar Conta",
 * or "Abrir o GMshield" alone when signed in.
 *
 * On a phone the five links are a row under the pill. The list is written twice, once for each place, and CSS shows only
 * one of them, so the Tab key always follows the order on the screen.
 *
 * Nothing is prefetched: reading `/campaigns` ahead while signed out would set the cookie that brings the visitor back
 * there after signing in.
 */
export function LandingNav({ signedIn, language }: { readonly signedIn: boolean; readonly language: Language }) {
  const t = translator(language);
  const links = (
    <>
      <li>
        <a className={styles.link} href="#top">
          {t('landing.nav.home')}
        </a>
      </li>
      <li>
        <Link className={styles.link} href="/campaigns" prefetch={false}>
          {t('landing.nav.campaigns')}
        </Link>
      </li>
      <li>
        <a className={styles.link} href="#how-it-works">
          {t('landing.nav.how')}
        </a>
      </li>
      <li>
        <a className={styles.link} href="#contact">
          {t('landing.nav.contact')}
        </a>
      </li>
      <li>
        <a className={styles.link} href="#about">
          {t('landing.nav.about')}
        </a>
      </li>
    </>
  );
  return (
    <nav className={styles.nav} aria-label={t('landing.nav.label')}>
      <div className={styles.pill}>
        <Logo name={t('app.title')} />
        <ul className={styles.links} data-place="pill">
          {links}
        </ul>
        <div className={styles.actions}>
          {signedIn ? (
            <PillLink href="/questions" solid prefetch={false}>
              {t('landing.nav.open')}
            </PillLink>
          ) : (
            <>
              <PillLink href="/sign-in" prefetch={false}>
                {t('landing.nav.signIn')}
              </PillLink>
              <PillLink href="/sign-up" solid prefetch={false}>
                {t('landing.nav.signUp')}
              </PillLink>
            </>
          )}
        </div>
      </div>
      <ul className={styles.links} data-place="below">
        {links}
      </ul>
    </nav>
  );
}
