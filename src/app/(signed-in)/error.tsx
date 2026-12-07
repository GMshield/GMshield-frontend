'use client';

import { ErrorScreen } from '@/components/ErrorScreen';
import { rateWaitOfError } from '@/request-rate';

/**
 * The fallback of a page that failed unexpectedly (usability pass, 2026-11-21): `ErrorScreen`, in the interface's
 * language, with a way to try again. Nothing about the failure is shown; the server's log has it,
 * but for a page refused for the request rate (Story 9.4), which says how long to wait.
 */
export default function PageError({ error, retry }: { readonly error: unknown; readonly retry: () => void }) {
  return <ErrorScreen retry={retry} wait={rateWaitOfError(error)} />;
}
