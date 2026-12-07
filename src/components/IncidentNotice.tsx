'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { fetchIncidentNotice, type IncidentTexts } from '@/client/incident-notice';
import { translator, type Language } from '@/messages';

import { Notice } from './Notice';

/** What the layout read: the notice shown, or null. A new object for each reading. */
export type IncidentRead = { readonly notice: IncidentTexts | null };

/**
 * The security-incident notice (Story 10.3), for every account, at the top of every signed-in screen, above the other
 * notices: one warning line in the interface's language, that cannot be closed, until an administrator withdraws it.
 * The text is plain text, never markup or a link. As {@link SpendingNotice}, the layout gives the first reading and a new
 * one when it is rendered again; in between, the component reads again on each change of page (its path or its query)
 * and when the tab becomes visible again. A failed re-read keeps the line as it was; only an answer replaces it, null
 * included. A failed reading of the layout shows no line.
 */
export function IncidentNotice({ incident, language }: { readonly incident: IncidentRead; readonly language: Language }) {
  const pathname = usePathname();
  // Null outside a router.
  const query = useSearchParams()?.toString() ?? '';
  const address = `${pathname}?${query}`;
  const [given, setGiven] = useState(incident);
  const [notice, setNotice] = useState(incident.notice);
  if (given !== incident) {
    setGiven(incident);
    setNotice(incident.notice);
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
      void fetchIncidentNotice(controller.signal).then((answer) => {
        // A failed read keeps what is shown: a security notice never goes away because the network did.
        if (!controller.signal.aborted && answer !== null) {
          setNotice(answer.notice);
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
  }, [address, incident]);

  if (notice === null) {
    return null;
  }
  return (
    <Notice
      status="warning"
      language={language}
      dismissible={false}
      // The text is content: put after the words, never into a message's placeholder.
      message={`${translator(language)('notice.incident')} ${language === 'en' ? notice.textEn : notice.textPtBr}`}
    />
  );
}
