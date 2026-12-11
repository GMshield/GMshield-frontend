'use client';

import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

import { Spinner } from './Spinner';

/**
 * One choice of a segmented control in the preferences form (modernization pass, 2026-12-10): a submit button that
 * carries its own name and value, as before, and now shows a spinner from the press until the page comes back in the
 * chosen theme or language. Without JavaScript it is the plain submit button it was.
 */
export function PreferenceSegment({
  name,
  value,
  pressed,
  className,
  lang,
  children,
}: {
  readonly name: 'theme' | 'language';
  readonly value: string;
  readonly pressed: boolean;
  readonly className: string | undefined;
  readonly lang?: string;
  readonly children: ReactNode;
}) {
  const status = useFormStatus();
  const pending = status.pending && status.data?.get(name) === value;
  return (
    <button type="submit" name={name} value={value} className={className} aria-pressed={pressed} aria-busy={pending || undefined} lang={lang}>
      {pending ? <Spinner /> : null}
      {children}
    </button>
  );
}
