import type { Metadata } from 'next';

import { PillLink } from '@/components/PillLink';
import { PreferencesForm } from '@/components/PreferencesForm';
import { translator } from '@/messages';
import { currentPreferences } from '@/preferences';

import styles from '../../page.module.css';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('signUp.sentTitle') };
}

/**
 * `/sign-up/sent` (Story 8.1): after a sign-up, whatever the address, "Confirme seu endereço pelo link que enviamos."
 * It names no address and says nothing about whether one had an account. Part B adds "Enviar de novo".
 */
export default async function SignUpSentPage() {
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
            <h1 className={styles.heading}>{t('signUp.sentTitle')}</h1>
            <p role="status" className={styles.lead}>
              {t('signUp.sentLead')} {t('signUp.sentDetail')}
            </p>
            <p className={styles.actions}>
              <PillLink href="/">{t('signUp.back')}</PillLink>
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
