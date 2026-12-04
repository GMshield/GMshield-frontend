import type { Metadata } from 'next';

import { PillLink } from '@/components/PillLink';
import { PreferencesForm } from '@/components/PreferencesForm';
import { translator } from '@/messages';
import { currentPreferences } from '@/preferences';

import styles from '../../page.module.css';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('recovery.sentTitle') };
}

/**
 * `/forgot-password/sent` (Story 8.3): after a recovery request, whatever the address, "Se houver uma conta com este
 * endereço, enviamos um link. Ele vale por 30 minutos." It names no address and says nothing about whether one had an
 * account.
 */
export default async function ForgotPasswordSentPage() {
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
            <h1 className={styles.heading}>{t('recovery.sentTitle')}</h1>
            <p role="status" className={styles.lead}>
              {t('recovery.sentLead')} {t('recovery.sentDetail')}
            </p>
            <p className={styles.actions}>
              <PillLink href="/sign-in">{t('recovery.back')}</PillLink>
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
