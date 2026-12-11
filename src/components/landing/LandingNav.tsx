import { Logo } from '@/components/Logo';
import { PillLink } from '@/components/PillLink';
import { translator, type Language } from '@/messages';

import styles from './LandingNav.module.css';

/** The parts of the page the navigation leads to, in the page's order. */
const LINKS = [
  ['features', '#features'],
  ['assistants', '#assistants'],
  ['how', '#how-it-works'],
  ['about', '#about'],
  ['contact', '#contact'],
] as const;

/**
 * The landing page's navigation (Story 10.1): a glass pill with the logo, the links to the page's parts, then "Login" and
 * "Criar Conta", or "Abrir o GMshield" alone when signed in.
 *
 * Landing refactor (2026-12-10): every link leads to a part of this page ("O que faz", "Assistentes", "Como funciona",
 * "Sobre", "Contato"). "Início" and "Minhas Campanhas" left: the first led to where the visitor already was, and the
 * second to a page of the signed-in application, which "Abrir o GMshield" opens for whoever is signed in.
 *
 * On a phone the links are a row under the pill. The list is written twice, once for each place, and CSS shows only
 * one of them, so the Tab key always follows the order on the screen.
 *
 * Nothing is prefetched: reading a signed-in page ahead while signed out would set the cookie that brings the visitor
 * back there after signing in.
 */
export function LandingNav({ signedIn, language }: { readonly signedIn: boolean; readonly language: Language }) {
  const t = translator(language);
  const links = LINKS.map(([key, href]) => (
    <li key={key}>
      <a className={styles.link} href={href}>
        {t(`landing.nav.${key}`)}
      </a>
    </li>
  ));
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
