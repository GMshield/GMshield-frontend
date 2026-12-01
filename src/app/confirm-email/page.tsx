import type { Metadata } from 'next';

import { ConfirmEmailForm } from '@/components/ConfirmEmailForm';
import { PillLink } from '@/components/PillLink';
import { PreferencesForm } from '@/components/PreferencesForm';
import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { checkEmailChange } from '@/server/accounts';

import styles from '../page.module.css';
import { confirmEmailAction } from './actions';
import { EMAIL_CHANGE_TOKEN } from './form-state';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Where "Voltar para a conta" leads; signed out, the sign-in screen comes first and returns there. */
const ACCOUNT_PATH = '/account';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('confirmEmail.title') };
}

/** What the page shows for a link: the confirmation, or why there is none. */
type View = { readonly kind: 'form'; readonly token: string } | { readonly kind: 'invalid' } | { readonly kind: 'failed'; readonly problem: unknown };

/** Asks the backend whether the link can still be used, without using it; a malformed token never reaches it. */
async function viewOf(token: unknown): Promise<View> {
  if (typeof token !== 'string' || !EMAIL_CHANGE_TOKEN.test(token)) {
    return { kind: 'invalid' };
  }
  const checked = await checkEmailChange(token);
  if (checked.ok) {
    return { kind: 'form', token };
  }
  const { code } = problemFields(checked.problem);
  return code === 'request.email_change_invalid' ? { kind: 'invalid' } : { kind: 'failed', problem: checked.problem };
}

/**
 * `/confirm-email?token=` (Story 8.4 part B), the page an email-change mail links to. Opening it checks the link
 * without using it, so a mail scanner that follows the link changes nothing. A usable link shows "Confirmar novo
 * e-mail", which posts the token to {@link confirmEmailAction}. A malformed, unknown, expired, used or replaced link
 * (and `/confirm-email` without one, where the action sends a dead link) says "Este link não vale mais" with "Voltar
 * para a conta". It is public and needs no session: the link may be opened in another browser. The proxy never renews
 * a session here, and it is never a return path. The token is never logged, and the proxy's `Referrer-Policy` keeps it
 * out of any other site's logs.
 */
export default async function ConfirmEmailPage({ searchParams }: { readonly searchParams?: SearchParams } = {}) {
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
                <h1 className={styles.heading}>{t('confirmEmail.title')}</h1>
                <p className={styles.lead}>{t('confirmEmail.lead')}</p>
                <ConfirmEmailForm language={language} token={view.token} action={confirmEmailAction} />
              </>
            ) : null}
            {view.kind === 'invalid' ? (
              <>
                <h1 className={styles.heading}>{t('confirmEmail.invalidTitle')}</h1>
                <p className={styles.lead}>{t('confirmEmail.invalidLead')}</p>
                <p className={styles.actions}>
                  <PillLink href={ACCOUNT_PATH} solid>
                    {t('confirmEmail.back')}
                  </PillLink>
                </p>
              </>
            ) : null}
            {view.kind === 'failed' ? (
              <>
                <h1 className={styles.heading}>{t('confirmEmail.unavailableTitle')}</h1>
                <p role="alert" className={styles.lead}>
                  {errorText(view.problem, language)}
                </p>
                <p className={styles.actions}>
                  <PillLink href={ACCOUNT_PATH}>{t('confirmEmail.back')}</PillLink>
                </p>
              </>
            ) : null}
          </div>
        </div>
      </main>
    </>
  );
}
