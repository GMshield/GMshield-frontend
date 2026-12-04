import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AccountDeleteCard } from '@/components/AccountDeleteCard';
import { ChangeEmailForm } from '@/components/ChangeEmailForm';
import { ChangePasswordForm } from '@/components/ChangePasswordForm';
import { DataExportCard, type DataExportCardProps } from '@/components/DataExportCard';
import { FirstRunReopen } from '@/components/FirstRunGuide';
import { Notice } from '@/components/Notice';
import { Card, PageHeader, PageSubtitle } from '@/components/PageHeader';
import { PreferencesForm } from '@/components/PreferencesForm';
import { UsageCard } from '@/components/UsageCard';
import { errorText, problemFields, translator } from '@/messages';
import { DEFAULT_PAGE_SIZE, pageParam } from '@/paging';
import { currentPreferences } from '@/preferences';
import { accountDeletionCounts, accountDetails, accountUsage, requestAccount, type AccountDetails } from '@/server/accounts';
import { dataExport, exportFileHref } from '@/server/data-export';
import { listPage } from '@/server/list-page';
import { listMaterials, type MaterialState } from '@/server/materials';
import { currentSessionToken, endedPath, renewPath, signedOutPath } from '@/server/session-cookies';

import styles from './account.module.css';
import {
  changeEmailAction,
  changePasswordAction,
  deleteAccountAction,
  requestExportAction,
  startAccountDeletionAction,
} from './actions';

export const dynamic = 'force-dynamic';

const ACCOUNT_PATH = '/account';
/** The tiers the interface names; any other is shown as the backend spells it. */
const TIERS = ['ordinary', 'allowlisted'] as const;
/**
 * The materials whose original the "Exportar dados" card offers (Story 8.6 part B): a list row carries no `original`,
 * but ingestion stores the cleaned original before review, so a material to review or ready always has one.
 */
const WITH_ORIGINAL: readonly MaterialState[] = ['ready', 'needs_review'];
/** The query field that pages the card's list of originals, apart from any other list. */
const ORIGINALS_FIELD = 'originals';
/** Story 8.7: `?delete=confirm`, where the fresh sign-in of "Excluir conta" comes back to, opens its confirmation. */
const DELETE_FIELD = 'delete';
const DELETE_CONFIRM = 'confirm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('account.title') };
}

/** How the account signs in, in words. */
function methodsOf(account: AccountDetails, t: ReturnType<typeof translator>): string {
  if (account.hasPassword && account.hasGoogle) {
    return t('account.methods.both');
  }
  return account.hasGoogle ? t('account.methods.google') : t('account.methods.password');
}

function tierOf(tier: string, t: ReturnType<typeof translator>): string {
  return TIERS.find((known) => known === tier) === undefined ? tier : t(`account.tiers.${tier as (typeof TIERS)[number]}`);
}

/** The counts of the deletion's confirmation (Story 8.7), or null when they could not be read: it then names no numbers. */
async function deletionCounts(token: string) {
  const counts = await accountDeletionCounts(token);
  return counts.ok ? counts.data : null;
}

/**
 * The "Exportar dados" card's reads (Story 8.6 part B), side by side: the account's export (none is a 404) and one page
 * of the materials that have an original.
 */
async function exportCard(token: string, page: number): Promise<Pick<DataExportCardProps, 'exported' | 'originals'>> {
  const [exported, originals] = await Promise.all([
    dataExport(token),
    listPage((ask) => listMaterials(token, WITH_ORIGINAL, ask), page, DEFAULT_PAGE_SIZE),
  ]);
  return {
    exported: exported.ok
      ? { ok: true, data: exported.data }
      : problemFields(exported.problem).code === 'request.not_found'
        ? { ok: true, data: null }
        : { ok: false, problem: exported.problem },
    originals: originals.ok
      ? {
          ok: true,
          rows: originals.data.rows.map((material) => ({ id: material.id, name: material.name })),
          paging: originals.data.paging,
          path: ACCOUNT_PATH,
          field: ORIGINALS_FIELD,
        }
      : { ok: false, problem: originals.problem },
  };
}

/**
 * `/account` (Story 8.4 part A), opened from "Conta" in the account menu: the username, the address, how the account
 * signs in and its tier; the password change ("Esta conta entra com Google" instead for an account without a password);
 * the theme and the language, the account menu's own form, which applies a choice at once and stores it on the account;
 * and the links to the terms and the privacy notice. The email change (part B): a password-only account gets "Novo
 * e-mail" with its current password, which mails a link to the new address and changes nothing until it is confirmed;
 * an account linked to Google shows its address as managed by Google, with no form. It works without JavaScript. An ended session goes through
 * `/sign-in/ended` and a risen seal version through `/session/renew`, both back here; any other failure to read the
 * account says why, and the preferences and links still show. Story 8.6 part B adds the "Exportar dados" card between
 * the password and the preferences ({@link DataExportCard}), its list of originals paged on `?originals=`.
 * Story 8.7 adds the "Excluir conta" card after the preferences ({@link AccountDeleteCard}); opened as
 * `?delete=confirm` (back from its fresh sign-in), its confirmation opens at once with the counts, read only then. Story
 * 9.3 adds the use of the account's limits after its details ({@link UsageCard}); when it cannot be read, its card says so.
 * Story 10.5 adds the "Guia de início" card after the preferences, while the first-run guidance is skipped or done: its
 * "Mostrar o guia de início" opens it again on Consultas. A backend that does not send the state shows no card.
 */
export default async function AccountPage({
  searchParams,
}: {
  readonly searchParams?: Promise<Readonly<Record<string, string | string[] | undefined>>>;
} = {}) {
  const [token, { theme, language }, query] = await Promise.all([
    currentSessionToken(),
    currentPreferences(),
    searchParams ?? Promise.resolve<Readonly<Record<string, string | string[] | undefined>>>({}),
  ]);
  const t = translator(language);
  // Story 8.7: a visit to the deletion's confirmation comes back to it after any sign-in on the way.
  const deleting = query[DELETE_FIELD] === DELETE_CONFIRM;
  const here = deleting ? `${ACCOUNT_PATH}?${DELETE_FIELD}=${DELETE_CONFIRM}` : ACCOUNT_PATH;
  // Next renders the layout and this page in parallel: without a session cookie, go the layout's quiet way back to the
  // sign-in screen before any backend call, so an ended-session redirect never wins over it.
  if (token === null) {
    redirect(signedOutPath(here));
  }
  const result = await accountDetails(token);
  if (!result.ok) {
    const { code } = problemFields(result.problem);
    if (code === 'session.required') {
      redirect(endedPath(here));
    }
    if (code === 'session.renewal_required') {
      redirect(renewPath(here));
    }
  }
  const account = result.ok ? result.data : null;
  const confirming = account !== null && deleting;
  const [card, counts, usage, me] =
    account === null
      ? [null, null, null, null]
      : await Promise.all([
          exportCard(token, pageParam(query[ORIGINALS_FIELD])),
          confirming ? deletionCounts(token) : null,
          accountUsage(token),
          requestAccount(token),
        ]);
  const firstRun = me?.ok ? me.data.firstRun : undefined;
  return (
    <>
      <PageHeader title={t('account.title')}>
        <PageSubtitle>{t('account.lead')}</PageSubtitle>
      </PageHeader>
      {account === null ? (
        <Notice status="danger" language={language} message={errorText(result.ok ? null : result.problem, language)} dismissible={false} />
      ) : (
        <>
          <Card heading={t('account.details')} headingId="account-details">
            <dl className={styles.facts}>
              <dt>{t('account.username')}</dt>
              <dd>{account.username}</dd>
              <dt>{t('account.email')}</dt>
              <dd>{account.email}</dd>
              <dt>{t('account.methods.label')}</dt>
              <dd>{methodsOf(account, t)}</dd>
              <dt>{t('account.tier')}</dt>
              <dd>{tierOf(account.tier, t)}</dd>
            </dl>
          </Card>
          <UsageCard usage={usage?.ok ? usage.data : null} language={language} />
          <Card heading={t('account.emailHeading')} headingId="account-email">
            {account.hasGoogle ? (
              <p className={styles.text}>{t('account.emailGoogle')}</p>
            ) : (
              <div className={styles.narrow}>
                <p className={styles.lead}>{t('account.emailLead')}</p>
                <ChangeEmailForm language={language} action={changeEmailAction} />
              </div>
            )}
          </Card>
          <Card heading={t('account.password')} headingId="account-password">
            {account.hasPassword ? (
              <div className={styles.narrow}>
                <ChangePasswordForm language={language} username={account.username} action={changePasswordAction} />
              </div>
            ) : (
              <p className={styles.text}>{t('account.googleOnly')}</p>
            )}
          </Card>
          {card === null ? null : (
            <DataExportCard
              exported={card.exported}
              originals={card.originals}
              action={requestExportAction}
              fileHref={exportFileHref}
              language={language}
            />
          )}
        </>
      )}
      <Card heading={t('account.preferences')} headingId="account-preferences">
        <div className={styles.narrow}>
          <PreferencesForm theme={theme} language={language} />
        </div>
      </Card>
      {firstRun === 'skipped' || firstRun === 'done' ? (
        <Card heading={t('account.firstRun.heading')} headingId="account-first-run">
          <p className={styles.text}>{t('account.firstRun.lead')}</p>
          <FirstRunReopen label={t('account.firstRun.show')} />
        </Card>
      ) : null}
      {account === null ? null : (
        <AccountDeleteCard
          confirm={confirming ? { counts } : undefined}
          startAction={startAccountDeletionAction}
          deleteAction={deleteAccountAction}
          language={language}
        />
      )}
      <Card heading={t('account.legal')} headingId="account-legal">
        <ul className={styles.links}>
          <li>
            <Link href="/terms">{t('legal.terms.title')}</Link>
          </li>
          <li>
            <Link href="/privacy">{t('legal.privacy.title')}</Link>
          </li>
        </ul>
      </Card>
    </>
  );
}
