import 'server-only';

import { call, type CallOptions, type Result } from './accounts';
import type { components } from './backend/generated/public';
import type { PageQuery } from './list-page';

export type AuditItem = components['schemas']['AuditItem'];
export type AuditPage = components['schemas']['AuditPage'];

/** The filters of the audit log: one action's code, and the username of the account concerned. */
export type AuditFilters = { readonly action?: string; readonly account?: string };

/** A page of the audit log, newest first (Story 9.1); `request.not_found` for anyone who is not an administrator. */
export function listAuditEntries(
  sessionToken: string,
  query: PageQuery & AuditFilters,
  options: CallOptions = {},
): Promise<Result<AuditPage>> {
  return call('administration.audit', options, (client) =>
    client.GET('/api/v1/administration/audit', { params: { header: { 'X-Session-Token': sessionToken }, query } }),
  );
}

export type AdministrationAccount = components['schemas']['AdministrationAccount'];
export type AdministrationAccountPage = components['schemas']['AdministrationAccountPage'];
export type AdministrationServer = components['schemas']['AdministrationServer'];

export const ACCOUNT_TIERS = ['ordinary', 'allowlisted'] as const;
export const ACCOUNT_STATES = ['active', 'unconfirmed', 'blocked', 'deleting'] as const;

/** What an administrator may do with an account and the allowlist (Story 9.6). */
export type AllowlistChange = 'add' | 'remove';

/** The filters of the accounts: an exact username, a tier and a state. */
export type AccountFilters = {
  readonly account?: string;
  readonly tier?: (typeof ACCOUNT_TIERS)[number];
  readonly state?: (typeof ACCOUNT_STATES)[number];
};

/** A page of the accounts, newest first (Story 9.5); `request.not_found` for anyone who is not an administrator. */
export function listAccounts(
  sessionToken: string,
  query: PageQuery & AccountFilters,
  options: CallOptions = {},
): Promise<Result<AdministrationAccountPage>> {
  return call('administration.accounts', options, (client) =>
    client.GET('/api/v1/administration/accounts', { params: { header: { 'X-Session-Token': sessionToken }, query } }),
  );
}

/**
 * Puts an account on the allowlist (Story 9.6), or takes it off. `request.account_not_eligible` when its state does not
 * allow it or it changed meanwhile, `request.last_administrator` for the last one, `request.not_found` for an unknown
 * account and for anyone who is not an administrator.
 */
export function changeAllowlist(sessionToken: string, accountId: string, change: AllowlistChange, options: CallOptions = {}): Promise<Result<unknown>> {
  return call(`administration.allowlist.${change}`, options, (client) => {
    const request = { params: { header: { 'X-Session-Token': sessionToken }, path: { accountId } } };
    return change === 'add'
      ? client.PUT('/api/v1/administration/allowlist/{accountId}', request)
      : client.DELETE('/api/v1/administration/allowlist/{accountId}', request);
  });
}

/** The server's jobs, disk, memory and AI cost (Story 9.5), refused as {@link listAccounts} is. */
export function readServer(sessionToken: string, options: CallOptions = {}): Promise<Result<AdministrationServer>> {
  return call('administration.server', options, (client) =>
    client.GET('/api/v1/administration/server', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}
