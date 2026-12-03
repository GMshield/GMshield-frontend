import type { Metadata } from 'next';
import Form from 'next/form';
import { notFound } from 'next/navigation';

import { notFoundFor } from '@/app/not-found';
import { ItemList } from '@/components/ItemList';
import { Notice } from '@/components/Notice';
import { EmptyState, PageHeader, PageSubtitle } from '@/components/PageHeader';
import { PillButton } from '@/components/PillButton';
import { PillLink } from '@/components/PillLink';
import { errorText, translator, type Translate } from '@/messages';
import { pageParam } from '@/paging';
import { currentPreferences, currentViews } from '@/preferences';
import { requestAccount } from '@/server/accounts';
import { listAuditEntries, type AuditFilters } from '@/server/administration';
import { listPage } from '@/server/list-page';
import { currentSessionToken } from '@/server/session-cookies';

import styles from './audit.module.css';
import { actionText, auditRow, KNOWN_ACTIONS } from './rows';

const PATH = '/administration/audit';
/** An action's code as the backend accepts it: `area.event`. Anything else in the address is no filter. */
const ACTION = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const MOST_FILTER = 64;

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** The filters in the address, without blanks, an action that cannot be one, or half a character left by the cut. */
function filtersOf(query: Query): AuditFilters {
  const action = typeof query.action === 'string' ? query.action.trim() : '';
  const account = typeof query.account === 'string' ? query.account.trim().slice(0, MOST_FILTER).toWellFormed() : '';
  return {
    ...(action.length <= MOST_FILTER && ACTION.test(action) ? { action } : {}),
    ...(account === '' ? {} : { account }),
  };
}

/** The page's title, for administrators only: to anyone else the page does not exist. */
export async function generateMetadata(): Promise<Metadata> {
  const [{ language }, token] = await Promise.all([currentPreferences(), currentSessionToken()]);
  const account = await requestAccount(token ?? '');
  return account.ok && account.data.administrator ? { title: translator(language)('administration.title') } : {};
}

function Filters({ filters, t }: { readonly filters: AuditFilters; readonly t: Translate }) {
  const known: readonly string[] = KNOWN_ACTIONS;
  const actions = filters.action === undefined || known.includes(filters.action) ? known : [...known, filters.action];
  return (
    // next/form: a GET form, so the filters are in the address, and a plain form without JavaScript. The key makes the
    // fields read the address again when it changes.
    <Form key={`${filters.action ?? ''} ${filters.account ?? ''}`} className={styles.filters} action={PATH} aria-label={t('administration.filters')}>
      <label className={styles.field}>
        <span className={styles.label}>{t('administration.action')}</span>
        <select className={styles.input} name="action" defaultValue={filters.action ?? ''}>
          <option value="">{t('administration.allActions')}</option>
          {actions.map((action) => (
            <option key={action} value={action}>
              {actionText(action, t)}
            </option>
          ))}
        </select>
      </label>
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
      <PillButton type="submit">{t('administration.apply')}</PillButton>
      {Object.keys(filters).length === 0 ? null : <PillLink href={PATH}>{t('administration.clear')}</PillLink>}
    </Form>
  );
}

/**
 * The audit log (Story 9.1), for administrators: what happened, newest first, a page at a time, filtered by action and
 * by the account concerned (both in the address). Read only. Anyone else gets the single not-found page, as for an
 * unknown address; the backend refuses them the same way.
 */
export default async function AuditLogPage({ searchParams }: { readonly searchParams?: Promise<Query> } = {}) {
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
  const list = account.ok
    ? await listPage((ask) => listAuditEntries(token ?? '', { ...ask, ...filters }), pageParam(query.page), views.audit.size)
    : account;
  if (!list.ok) {
    notFoundFor(list.problem);
  }
  const filtered = Object.keys(filters).length > 0;
  const toolbar = <Filters filters={filters} t={t} />;
  return (
    <>
      <PageHeader title={t('administration.title')}>
        <PageSubtitle>{t('administration.subtitle')}</PageSubtitle>
      </PageHeader>
      {!list.ok ? (
        <>
          {filtered ? toolbar : null}
          <Notice status="danger" language={language} message={errorText(list.problem, language)} dismissible={false} />
        </>
      ) : list.data.paging.total > 0 ? (
        <ItemList
          label={t('administration.list')}
          rows={list.data.rows.map((item) => auditRow(item, t))}
          pages={{ paging: list.data.paging, path: PATH, query: filters as Readonly<Record<string, string>> }}
          icon="list"
          viewKey="audit"
          view={views.audit}
          language={language}
          toolbar={toolbar}
        />
      ) : (
        <>
          {filtered ? toolbar : null}
          <EmptyState icon="list" text={t(filtered ? 'administration.none' : 'administration.empty')} />
        </>
      )}
    </>
  );
}
