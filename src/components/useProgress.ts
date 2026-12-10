'use client';

import { useEffect, useTransition } from 'react';

/** The events that start and end the line along the top of the window (`NavigationProgress`) from code. */
export const PROGRESS_START = 'gmshield:progress-start';
export const PROGRESS_END = 'gmshield:progress-end';

/**
 * A page change made from code (`router.push`, `replace`, `refresh`) with the same answer a followed link gets
 * (modernization pass, 2026-12-10): run it through the function this returns, and the line along the top of the window
 * shows until the new page is there. `pending` says the same to the control that started it (a spinner in a button).
 * A link needs none of this: `NavigationProgress` hears its press.
 */
export function useProgress(): readonly [boolean, (change: () => void) => void] {
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!pending) {
      return undefined;
    }
    window.dispatchEvent(new Event(PROGRESS_START));
    return () => {
      window.dispatchEvent(new Event(PROGRESS_END));
    };
  }, [pending]);
  return [pending, start];
}
