import type { Metadata } from 'next';

import { areaHomePage } from '../conversation-pages';
import { sectionMetadata } from '../section-metadata';

/** The page's title, after its sidebar entry (usability pass, 2026-11-21). */
export function generateMetadata(): Promise<Metadata> {
  return sectionMetadata('encounters');
}

/**
 * Criação de Encontros, chosen in the sidebar (chat sidebar, 2026-12-10): a new conversation of the area, with its suggestions; the
 * area's earlier conversations are in the sidebar and, all of them, on `/encounters/history`.
 */
export default function EncountersPage() {
  return areaHomePage('encounters');
}
