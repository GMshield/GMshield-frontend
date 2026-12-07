import type { Metadata } from 'next';

import { translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { requestAccount } from '@/server/accounts';
import { currentSessionToken } from '@/server/session-cookies';

/** The title of the pages of "Administração", for administrators only: to anyone else they do not exist. */
export async function administrationMetadata(): Promise<Metadata> {
  const [{ language }, token] = await Promise.all([currentPreferences(), currentSessionToken()]);
  const account = await requestAccount(token ?? '');
  return account.ok && account.data.administrator ? { title: translator(language)('administration.title') } : {};
}
