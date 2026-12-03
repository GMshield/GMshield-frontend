import Form from 'next/form';
import { notFound } from 'next/navigation';

import { notFoundFor } from '@/app/not-found';
import { DataTable } from '@/components/DataTable';
import { Notice } from '@/components/Notice';
import { EmptyState } from '@/components/PageHeader';
import { PillButton } from '@/components/PillButton';
import { PillLink } from '@/components/PillLink';
import { errorText, translator, type Translate } from '@/messages';
import { pageHref, pageParam } from '@/paging';
import { currentPreferences, currentViews } from '@/preferences';
import { requestAccount } from '@/server/accounts';
import { ACCOUNT_STATES, ACCOUNT_TIERS, listAccounts, type AccountFilters } from '@/server/administration';
import { listPage } from '@/server/list-page';
import { currentSessionToken } from '@/server/session-cookies';

import { AdministrationHeader } from '../AdministrationHeader';
import { readSpendingWarning } from '../spending';
import styles from '../filters.module.css';
import { changeAccountAction, signInAgainAction } from './actions';
import { accountColumns, accountRow, stateText, tierText } from './rows';

export { administrationMetadata as generateMetadata } from '../metadata';

const PATH = '/administration/accounts';
const MOST_FILTER = 64;

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** The filters in the address, without blanks, a word that is no tier or state, or half a character left by the cut. */
function filtersOf(query: Query): AccountFilters {
  const account = typeof query.account === 'string' ? query.account.trim().slice(0, MOST_FILTER).toWellFormed() : '';
  const tier = ACCOUNT_TIERS.find((value) => value === query.tier);
  const state = ACCOUNT_STATES.find((value) => value === query.state);
  return {
    ...(account === '' ? {} : { account }),
    ...(tier === undefined ? {} : { tier }),
    ...(state === undefined ? {} : { state }),
  };
}

function Filters({ filters, t }: { readonly filters: AccountFilters; readonly t: Translate }) {
  return (
    // A GET form, as the audit log's: the filters are in the address, and the key makes the fields read it again.
    <Form
      key={`${filters.account ?? ''} ${filters.tier ?? ''} ${filters.state ?? ''}`}
      className={styles.filters}
      action={PATH}
      aria-label={t('administration.filters')}
    >
      <label className={styles.field}>
        <span className={styles.label}>{t('administration.account')}</span>
        <input
          className={styles.input}
          type="text"
          name="account"
          maxLength={MOST_FILTER}
          defaultValue={filters.account ?? ''}
          placeholder={t('administration.accountPlaceholder')}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{t('administration.accounts.columns.tier')}</span>
        <select className={styles.input} name="tier" defaultValue={filters.tier ?? ''}>
          <option value="">{t('administration.accounts.allTiers')}</option>
          {ACCOUNT_TIERS.map((tier) => (
            <option key={tier} value={tier}>
              {tierText(tier, t)}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{t('administration.accounts.columns.state')}</span>
        <select className={styles.input} name="state" defaultValue={filters.state ?? ''}>
          <option value="">{t('administration.accounts.allStates')}</option>
          {ACCOUNT_STATES.map((state) => (
            <option key={state} value={state}>
              {stateText(state, t)}
            </option>
          ))}
        </select>
      </label>
      <PillButton type="submit">{t('administration.apply')}</PillButton>
      {Object.keys(filters).length === 0 ? null : <PillLink href={PATH}>{t('administration.clear')}</PillLink>}
    </Form>
  );
}

/**
 * The accounts (Story 9.5), for administrators: who uses GMshield and how much, newest first, a page at a time, filtered
 * by username, tier and state (all in the address). Numbers and usernames only; each row may act on its account (Stories
 * 9.6 and 9.7). Anyone else gets
 * the single not-found page, as for an unknown address; the backend refuses them the same way.
 */
export default async function AccountsPage({ searchParams }: { readonly searchParams?: Promise<Query> } = {}) {
  const [query, { language }, views, token] = await Promise.all([
    searchParams ?? Promise.resolve<Query>({}),
    currentPreferences(),
    currentViews(),
    currentSessionToken(),
  ]);
  const account = await requestAccount(token ?? '');
  if (account.ok && !account.data.administrator) {
    notFound();
  }
  const t = translator(language);
  const filters = filtersOf(query);
  const [list, warning] = account.ok
    ? await Promise.all([
        listPage((ask) => listAccounts(token ?? '', { ...ask, ...filters }), pageParam(query.page), views.accounts.size),
        readSpendingWarning(token ?? '', language, t),
      ])
    : [account, null];
  if (!list.ok) {
    notFoundFor(list.problem);
  }
  const filtered = Object.keys(filters).length > 0;
  const actions = {
    me: account.ok ? account.data.id : '',
    path: pageHref(PATH, filters as Readonly<Record<string, string>>, pageParam(query.page)),
    action: changeAccountAction,
    signInAgain: signInAgainAction,
  };
  const toolbar = <Filters filters={filters} t={t} />;
  return (
    <>
      <AdministrationHeader current="accounts" subtitle={t('administration.accounts.subtitle')} warning={warning} language={language} t={t} />
      {!list.ok ? (
        <>
          {filtered ? toolbar : null}
          <Notice status="danger" language={language} message={errorText(list.problem, language)} dismissible={false} />
        </>
      ) : list.data.paging.total > 0 ? (
        <DataTable
          label={t('administration.accounts.list')}
          columns={accountColumns(t)}
          rows={list.data.rows.map((item) => accountRow(item, language, t, actions))}
          pages={{ paging: list.data.paging, path: PATH, query: filters as Readonly<Record<string, string>> }}
          viewKey="accounts"
          view={views.accounts}
          language={language}
          toolbar={toolbar}
        />
      ) : (
        <>
          {filtered ? toolbar : null}
          <EmptyState icon="characters" text={t(filtered ? 'administration.accounts.none' : 'administration.accounts.empty')} />
        </>
      )}
    </>
  );
}
