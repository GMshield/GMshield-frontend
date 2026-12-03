import 'server-only';

import type { AccountChange } from '@/components/AccountActions';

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
 * Puts an account on the allowlist or takes it off (Story 9.6), blocks, unblocks or deletes it (Story 9.7), or makes its
 * automatic block permanent (Story 9.8).
 * `request.account_not_eligible` when its state does not allow it or it changed meanwhile, `request.account_allowlisted`
 * for blocking or deleting an administrator, `request.last_administrator` for removing the last one,
 * `session.reauthentication_required` for deleting with an old sign-in, `request.not_found` for an unknown account and for
 * anyone who is not an administrator.
 */
export function changeAccount(sessionToken: string, accountId: string, change: AccountChange, options: CallOptions = {}): Promise<Result<unknown>> {
  return call(`administration.account.${change}`, options, (client) => {
    const request = { params: { header: { 'X-Session-Token': sessionToken }, path: { accountId } } };
    switch (change) {
      case 'add':
        return client.PUT('/api/v1/administration/allowlist/{accountId}', request);
      case 'remove':
        return client.DELETE('/api/v1/administration/allowlist/{accountId}', request);
      case 'block':
        return client.PUT('/api/v1/administration/blocks/{accountId}', request);
      case 'unblock':
        return client.DELETE('/api/v1/administration/blocks/{accountId}', request);
      case 'keep':
        return client.PUT('/api/v1/administration/blocks/{accountId}/permanent', request);
      case 'delete':
        return client.DELETE('/api/v1/administration/accounts/{accountId}', request);
    }
  });
}

/** The server's jobs, disk, memory and AI cost (Story 9.5), refused as {@link listAccounts} is. */
export function readServer(sessionToken: string, options: CallOptions = {}): Promise<Result<AdministrationServer>> {
  return call('administration.server', options, (client) =>
    client.GET('/api/v1/administration/server', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}
