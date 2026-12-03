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
