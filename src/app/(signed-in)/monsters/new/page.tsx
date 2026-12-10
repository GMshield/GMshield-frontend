import type { Metadata } from 'next';

import { newConversationPage } from '../../conversation-pages';
import { sectionMetadata } from '../../section-metadata';

export function generateMetadata(): Promise<Metadata> {
  return sectionMetadata('monsters');
}

/** A new conversation of Criação de Monstros (2026-12-10): made by its first question. */
export default function NewMonstersConversationPage() {
  return newConversationPage('monsters');
}
