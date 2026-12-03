'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import type { Language } from '@/messages';
import type { RateRefusal } from '@/request-rate';

import { ErrorScreen } from './ErrorScreen';

/**
 * What a page shows when the backend refused it for the request rate (Story 9.4). With nothing shown before, it says how
 * long to wait, with "Tentar de novo". A page already shown stays, so an upload or a typed text is not lost, and is asked
 * for again after the wait. The session is kept either way.
 */
export function RateGate({
  refused,
  language,
  children,
}: {
  readonly refused: RateRefusal | null;
  readonly language: Language;
  readonly children?: ReactNode;
}) {
  const router = useRouter();
  const [last, setLast] = useState<ReactNode>(null);
  if (refused === null && last !== children) {
    setLast(children);
  }
  const seconds = refused?.seconds ?? null;
  const at = refused?.at ?? null;
  const kept = last !== null;
  useEffect(() => {
    if (seconds === null || !kept) {
      return undefined;
    }
    const timer = setTimeout(() => router.refresh(), seconds * 1000);
    return () => clearTimeout(timer);
  }, [seconds, at, kept, router]);
  if (refused === null) {
    return children;
  }
  return kept ? last : (
    <main>
      <ErrorScreen retry={() => router.refresh()} wait={refused.seconds} language={language} />
    </main>
  );
}
