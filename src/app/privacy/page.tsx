import type { Metadata } from 'next';

import { LegalText } from '@/components/LegalText';
import { translator } from '@/messages';
import { currentPreferences } from '@/preferences';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator((await currentPreferences()).language)('legal.privacy.title') };
}

/** The privacy notice (Story 10.2), open to anyone. */
export default function PrivacyPage() {
  return LegalText({ text: 'privacy' });
}
