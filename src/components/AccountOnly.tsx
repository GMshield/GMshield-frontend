import type { ReactNode } from 'react';

import { signOutAction } from '@/app/sign-in/actions';
import { translator, type Language } from '@/messages';

import styles from './AccountOnly.module.css';
import { NotificationsProvider } from './notifications/NotificationsProvider';
import { PillButton } from './PillButton';
import { PillLink } from './PillLink';
import { Logo } from './Logo';

/**
 * The Account page of an account that has not accepted the current terms (Story 10.2): the name, the way to accept them
 * and "Sair" above it, and nothing of the app's navigation. The toasts are here too, for what the page's actions say. The
 * notices that every signed-in screen shows (Story 10.3: a security incident) come first in the main column.
 */
export function AccountOnly({
  language,
  notices = [],
  children,
}: {
  readonly language: Language;
  readonly notices?: readonly ReactNode[];
  readonly children: ReactNode;
}) {
  const t = translator(language);
  return (
    <NotificationsProvider language={language}>
      <div className={styles.page}>
        <header className={styles.bar}>
          <Logo name={t('shell.name')} />
          <div className={styles.actions}>
            <PillLink href="/accept-terms" prefetch={false}>
              {t('legal.accept.back')}
            </PillLink>
            <form action={signOutAction} className={styles.form}>
              <PillButton type="submit">{t('shell.signOut')}</PillButton>
            </form>
          </div>
        </header>
        <main id="content" className={styles.main}>
          {notices}
          <p className={styles.pending}>{t('legal.accept.pending')}</p>
          {children}
        </main>
      </div>
    </NotificationsProvider>
  );
}
