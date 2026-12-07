import { notFound, redirect } from 'next/navigation';

import { requestAccount } from '@/server/accounts';
import { currentSessionToken } from '@/server/session-cookies';

/** "Administração" (Story 9.1) opens on the accounts (Story 9.5); anyone else gets the not-found page. */
export default async function AdministrationPage() {
  const account = await requestAccount((await currentSessionToken()) ?? '');
  // An account that could not be read is left to the accounts page, which says why.
  if (account.ok && !account.data.administrator) {
    notFound();
  }
  redirect('/administration/accounts');
}
