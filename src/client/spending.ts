import { fetchRenewing } from '@/client/session-renewal';

/** Reads from this site's relay until when the spending ceiling is reached; null when it is not or the read fails (Story 9.10). */
export async function fetchCeilingReachedUntil(signal: AbortSignal): Promise<string | null> {
  try {
    const response = await fetchRenewing(`/api/v1/spending`, { credentials: 'same-origin', cache: 'no-store', signal });
    const body: unknown = await response.json().catch(() => null);
    if (response.status !== 200 || typeof body !== 'object' || body === null) {
      return null;
    }
    const until = (body as { ceilingReachedUntil?: unknown }).ceilingReachedUntil;
    return typeof until === 'string' ? until : null;
  } catch {
    return null;
  }
}
