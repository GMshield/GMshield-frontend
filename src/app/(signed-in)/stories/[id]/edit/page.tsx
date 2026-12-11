import type { Metadata } from 'next';

import { renameConversationPage } from '../../../conversation-pages';
import { sectionMetadata } from '../../../section-metadata';

export function generateMetadata(): Promise<Metadata> {
  return sectionMetadata('stories');
}

/** The rename of a conversation of Criação de Histórias (2026-12-10). */
export default async function RenameStoriesConversationPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await params;
  return renameConversationPage('stories', id);
}
