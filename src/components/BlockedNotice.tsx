'use client';

import { useSyncExternalStore } from 'react';

import { translator, type Language } from '@/messages';

import { momentText } from './LocalTime';
import { Notice } from './Notice';

const subscribeNothing = () => () => undefined;

/**
 * A sign-in refused for an automatic block (Story 9.8): until when, in the visitor's own time (the server's page says it
 * in UTC, as {@link LocalTime} does), with the contact address.
 */
export function BlockedNotice({ until, language, link }: { readonly until: string; readonly language: Language; readonly link: { readonly href: string; readonly label: string } }) {
  const local = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const message = translator(language)('signIn.blockedUntil', { until: momentText(until, language, local) });
  return <Notice status="danger" language={language} message={message} link={link} />;
}
