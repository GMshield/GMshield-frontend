import 'server-only';

import { call, type CallOptions, type Result } from './accounts';
import type { components } from './backend/generated/public';

/**
 * The account's data export (Story 8.6 part B, public contract 1.76.0), through the backend: read where it stands, and
 * ask for one. The archive itself is downloaded through the relay route (`server/backend/data-export-relay.ts`), never
 * here. Nothing here logs more than the event and the status.
 */
export type DataExport = components['schemas']['DataExport'];
export type DataExportLanguage = components['schemas']['DataExportRequest']['language'];

/** The account's export: preparing, ready or failed; `request.not_found` when there is none. */
export function dataExport(sessionToken: string, options: CallOptions = {}): Promise<Result<DataExport>> {
  return call('account.export_read', options, (client) =>
    client.GET('/api/v1/account/export', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}

/**
 * Asks for an export (202): a new one is prepared in the background, the one already preparing is answered as it is,
 * and a ready or failed one is replaced. `language` is the README's.
 */
export function requestDataExport(sessionToken: string, language: DataExportLanguage, options: CallOptions = {}): Promise<Result<DataExport>> {
  return call('account.export_request', options, (client) =>
    client.POST('/api/v1/account/export', { params: { header: { 'X-Session-Token': sessionToken } }, body: { language } }),
  );
}

/** The address of an export's archive on this site: the relay route, which streams the backend's file. */
export function exportFileHref(exportId: string): string {
  return `/api/v1/account/exports/${encodeURIComponent(exportId)}/file`;
}
