'use client';

import { useSyncExternalStore } from 'react';

import type { Language } from '@/messages';

const subscribeNothing = () => () => undefined;

/**
 * A moment as the reader reads it (Story 8.6 part B: until when an export is kept): day, month, hour and minute. The
 * server does not know the reader's time zone, so the page first says it in UTC ("2 de dez., 14:30 UTC"), which reads
 * the same without JavaScript; in the browser it becomes the reader's own time. `year` adds the year (Story 9.1: the
 * audit log keeps entries for years).
 */
export function LocalTime({ iso, language, year = false }: { readonly iso: string; readonly language: Language; readonly year?: boolean }) {
  const local = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return <time dateTime={iso}>{momentText(iso, language, local, year)}</time>;
}

/** The moment's text: in the browser's time zone when `local`, else in UTC, naming it. The text itself when not a date. */
export function momentText(iso: string, language: Language, local: boolean, year = false): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
    ...(year ? { year: 'numeric' as const } : {}),
    hour: '2-digit',
    minute: '2-digit',
    ...(local ? {} : { timeZone: 'UTC', timeZoneName: 'short' }),
  }).format(date);
}
