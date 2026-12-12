import { fetchRenewing } from '@/client/session-renewal';

/** The texts of the security-incident notice shown now (Story 10.3). */
export type IncidentTexts = { readonly id: string; readonly textPtBr: string; readonly textEn: string };

function isTexts(value: unknown): value is IncidentTexts {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { id, textPtBr, textEn } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof textPtBr === 'string' && typeof textEn === 'string';
}

/**
 * Reads from this site's relay the notice shown now (Story 10.3): `{ notice }`, null inside when none is shown; null
 * itself when the read failed or its answer makes no sense, so that the caller keeps what it shows.
 */
export async function fetchIncidentNotice(signal: AbortSignal): Promise<{ readonly notice: IncidentTexts | null } | null> {
  try {
    const response = await fetchRenewing(`/api/v1/incident-notice`, { credentials: 'same-origin', cache: 'no-store', signal });
    const body: unknown = await response.json().catch(() => null);
    if (response.status !== 200 || typeof body !== 'object' || body === null || !Object.hasOwn(body, 'notice')) {
      return null;
    }
    const notice = (body as { notice: unknown }).notice;
    if (notice === null) {
      return { notice: null };
    }
    return isTexts(notice) ? { notice: { id: notice.id, textPtBr: notice.textPtBr, textEn: notice.textEn } } : null;
  } catch {
    return null;
  }
}
