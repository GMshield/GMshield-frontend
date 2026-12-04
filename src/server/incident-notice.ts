import 'server-only';

import { call, type CallOptions, type Result } from './accounts';
import type { components } from './backend/generated/public';

export type IncidentNoticeView = components['schemas']['IncidentNotice'];
export type ShownIncidentNotice = components['schemas']['ShownIncidentNotice'];

/** The security-incident notice shown now, or null, for any signed-in account (Story 10.3). */
export function readIncidentNotice(sessionToken: string, options: CallOptions = {}): Promise<Result<IncidentNoticeView>> {
  return call('incident.read', options, (client) =>
    client.GET('/api/v1/incident-notice', { params: { header: { 'X-Session-Token': sessionToken } } }),
  );
}

/** The texts of the notice for a page (the line shows nothing else). */
export type IncidentLine = { readonly id: string; readonly textPtBr: string; readonly textEn: string };

/** Its texts when `notice` holds them all; null for anything else. */
function lineOf(notice: unknown): IncidentLine | null {
  if (typeof notice !== 'object' || notice === null) {
    return null;
  }
  const { id, textPtBr, textEn } = notice as Partial<Record<keyof ShownIncidentNotice, unknown>>;
  return typeof id === 'string' && typeof textPtBr === 'string' && typeof textEn === 'string' ? { id, textPtBr, textEn } : null;
}

/** The notice for a page: null when none is shown, and when it cannot be read or makes no sense, whatever failed. */
export async function shownIncidentNotice(sessionToken: string): Promise<IncidentLine | null> {
  try {
    const read = await readIncidentNotice(sessionToken);
    return read.ok ? lineOf((read.data as { notice?: unknown } | null)?.notice) : null;
  } catch {
    return null;
  }
}
