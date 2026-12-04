import type { Metadata } from 'next';

import { PillLink } from '@/components/PillLink';
import { PreferencesForm } from '@/components/PreferencesForm';
import { ResetPasswordForm } from '@/components/ResetPasswordForm';
import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { checkRecovery } from '@/server/accounts';

import styles from '../page.module.css';
import { resetPasswordAction } from './actions';
import { RECOVERY_TOKEN } from './form-state';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('recovery.resetTitle') };
}

/** What the page shows for a link: the form, or why there is none. */
type View = { readonly kind: 'form'; readonly token: string } | { readonly kind: 'invalid' } | { readonly kind: 'closed' } | { readonly kind: 'failed'; readonly problem: unknown };

/** Asks the backend whether the link can still be used, without using it; a malformed token never reaches it. */
async function viewOf(token: unknown): Promise<View> {
  if (typeof token !== 'string' || !RECOVERY_TOKEN.test(token)) {
    return { kind: 'invalid' };
  }
  const checked = await checkRecovery(token);
  if (checked.ok) {
    return { kind: 'form', token };
  }
  const { code } = problemFields(checked.problem);
  if (code === 'request.recovery_invalid') {
    return { kind: 'invalid' };
  }
  return code === 'request.sign_up_closed' ? { kind: 'closed' } : { kind: 'failed', problem: checked.problem };
}

/**
 * `/reset-password?token=` (Story 8.3), the page a recovery mail links to. Opening it checks the link without using it,
 * so a mail scanner that follows the link uses nothing up. A usable link shows "Nova senha" and "Salvar senha", which
 * posts the token and the password to {@link resetPasswordAction}. A malformed, unknown, expired or used link (and
 * `/reset-password` without one, where the action sends a dead link) says "Este link não vale mais" with "Pedir outro
 * link". It is public: a signed-in visitor may use it too. The token is never logged, and the proxy's
 * `Referrer-Policy` keeps it out of any other site's logs.
 */
export default async function ResetPasswordPage({ searchParams }: { readonly searchParams?: SearchParams } = {}) {
  const query = (await searchParams) ?? {};
  const view = await viewOf(query.token);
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
            {view.kind === 'form' ? (
              <>
                <h1 className={styles.heading}>{t('recovery.resetTitle')}</h1>
                <p className={styles.lead}>{t('recovery.resetLead')}</p>
                <ResetPasswordForm language={language} token={view.token} action={resetPasswordAction} />
              </>
            ) : null}
            {view.kind === 'invalid' ? (
              <>
                <h1 className={styles.heading}>{t('recovery.invalidTitle')}</h1>
                <p className={styles.lead}>{t('recovery.invalidLead')}</p>
                <p className={styles.actions}>
                  <PillLink href="/forgot-password" solid>
                    {t('recovery.requestAgain')}
                  </PillLink>
                  <PillLink href="/sign-in">{t('recovery.back')}</PillLink>
                </p>
              </>
            ) : null}
            {view.kind === 'closed' ? (
              <>
                <h1 className={styles.heading}>{t('recovery.closedTitle')}</h1>
                <p className={styles.lead}>{t('signUp.closedLead')}</p>
                <p className={styles.actions}>
                  <PillLink href="/sign-in" solid>
                    {t('recovery.back')}
                  </PillLink>
                </p>
              </>
            ) : null}
            {view.kind === 'failed' ? (
              <>
                <h1 className={styles.heading}>{t('recovery.unavailableTitle')}</h1>
                <p role="alert" className={styles.lead}>
                  {errorText(view.problem, language)}
                </p>
                <p className={styles.actions}>
                  <PillLink href="/sign-in">{t('recovery.back')}</PillLink>
                </p>
              </>
            ) : null}
          </div>
        </div>
      </main>
    </>
  );
}
