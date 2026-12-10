import type { Metadata } from 'next';

import { conversationListPage } from '../../conversation-pages';
import { sectionMetadata } from '../../section-metadata';

export function generateMetadata(): Promise<Metadata> {
  return sectionMetadata('encounters');
}

/**
 * Every conversation of Criação de Encontros in the current campaign (Story 3.10; here since the chat sidebar, 2026-12-10), the
 * most recently asked first, paged.
 */
export default function EncountersHistoryPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  return conversationListPage('encounters', searchParams);
}
