'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { fetchCeilingReachedUntil } from '@/client/spending';
import { resetText } from '@/limits';
import { translator, type Language } from '@/messages';

import { Notice } from './Notice';

/** What the layout read: until when the ceiling is reached, or null. A new object for each reading. */
export type SpendingRead = { readonly until: string | null };

/**
 * "The AI spending ceiling was reached" (Story 9.10), for every account, at the top of every signed-in screen. The layout
 * gives the first reading, and a new one when it is rendered again (as after a save in "Limites"). In between, the
 * component reads again on each change of page (its path or its query) and when the tab becomes visible again, because a layout is not rendered
 * again then. A failed reading shows no notice. Closed, it stays closed until the next full load.
 */
export function SpendingNotice({ spending, language }: { readonly spending: SpendingRead; readonly language: Language }) {
  const pathname = usePathname();
  // Null outside a router.
  const query = useSearchParams()?.toString() ?? '';
  const address = `${pathname}?${query}`;
  const [given, setGiven] = useState(spending);
  const [until, setUntil] = useState(spending.until);
  const [closed, setClosed] = useState(false);
  if (given !== spending) {
    setGiven(spending);
    setUntil(spending.until);
  }
  // The page that the last reading is of.
  const page = useRef(address);

  // A new reading from the layout starts this again, which drops an older one still on its way.
  useEffect(() => {
    let current: AbortController | null = null;
    const read = () => {
      current?.abort();
      const controller = new AbortController();
      current = controller;
      void fetchCeilingReachedUntil(controller.signal).then((answer) => {
        if (!controller.signal.aborted) {
          setUntil(answer);
        }
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        read();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    if (page.current !== address) {
      page.current = address;
      read();
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      current?.abort();
    };
  }, [address, spending]);

  const reset = resetText(until, language);
  if (reset === null || closed) {
    return null;
  }
  return (
    <Notice
      status="warning"
      language={language}
      message={translator(language)('notice.ceilingReached', { reset })}
      onDismiss={() => setClosed(true)}
    />
  );
}
