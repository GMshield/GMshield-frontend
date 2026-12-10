'use server';

import { refresh, revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { errorText, translator, type Language } from '@/messages';
import { currentPreferences } from '@/preferences';
import { storePreferences, type Result } from '@/server/accounts';
import { flash } from '@/server/flash';
import { openSampleLibrary } from '@/server/library';
import { currentSessionToken } from '@/server/session-cookies';

/**
 * The Server Actions of the first-run guidance (Story 10.5) on the conversation screens, and its "Mostrar o guia de
 * início" on the Account page.
 *
 * - Steps 1 to 3 have no action here since the modernization pass (2026-12-10): each starts its interactive guide in the
 *   browser, and the system, the campaign and the material are created on their own screens by their own actions.
 * - "Fazer a primeira pergunta" stores `done` and opens `/questions/new`; "Pular" stores `skipped` and the page renders
 *   again without the guidance. A state that cannot be stored is a toast, and the guidance stays.
 * - "Abrir a biblioteca de exemplo" opens the sample library as Story 10.4 does (not its action, which opens the
 *   campaign's page); then it stores `skipped` and opens `/questions/new` of the sample campaign. While the library is
 *   not set up (`request.sample_unavailable`) the toast says so, nothing is stored and the guidance stays.
 * - "Mostrar o guia de início" stores `open` and opens `/questions`, where the steps already done show checked.
 *
 * The proxy (src/proxy.ts) and Next.js refuse a cross-origin post before any of these runs.
 */

/** The session token; the signed-in layout has already sent a visitor without a session to the sign-in screen. */
async function token(): Promise<string> {
  return (await currentSessionToken()) ?? '';
}

/** Stores the first-run state; a failure is said in a toast and the page renders again as it was. */
async function stored(state: 'open' | 'skipped' | 'done', language: Language): Promise<boolean> {
  const result: Result<undefined> = await storePreferences(await token(), { firstRun: state });
  if (!result.ok) {
    await flash('danger', errorText(result.problem, language));
    refresh();
    return false;
  }
  return true;
}

/** "Fazer a primeira pergunta": the guidance is done, and a new question opens. */
export async function finishFirstRunAction(): Promise<void> {
  const { language } = await currentPreferences();
  if (!(await stored('done', language))) {
    return;
  }
  await flash('success', translator(language)('feedback.firstRunDone'));
  revalidatePath('/', 'layout');
  redirect('/questions/new');
}

/** "Pular": the guidance is skipped, and the page shows what it shows without it. */
export async function skipFirstRunAction(): Promise<void> {
  const { language } = await currentPreferences();
  if (!(await stored('skipped', language))) {
    return;
  }
  await flash('success', translator(language)('feedback.firstRunSkipped'));
  refresh();
}

/** "Abrir a biblioteca de exemplo" from the guidance: the sample campaign is the current one, and a new question opens. */
export async function openSampleFromFirstRunAction(): Promise<void> {
  const { language } = await currentPreferences();
  const opened = await openSampleLibrary(await token(), language);
  if (!opened.ok) {
    await flash('danger', errorText(opened.problem, language));
    refresh();
    return;
  }
  // The sample campaign is open and current whatever happens next: a state that cannot be stored is said in a toast,
  // and the guidance shows again over the sample campaign.
  const result = await storePreferences(await token(), { firstRun: 'skipped' });
  await flash(
    result.ok ? 'success' : 'danger',
    result.ok ? translator(language)('feedback.sampleOpened') : errorText(result.problem, language),
  );
  revalidatePath('/', 'layout');
  redirect('/questions/new');
}

/** "Mostrar o guia de início" on the Account page: the guidance opens again on Consultas. */
export async function reopenFirstRunAction(): Promise<void> {
  const { language } = await currentPreferences();
  if (!(await stored('open', language))) {
    return;
  }
  await flash('success', translator(language)('feedback.firstRunReopened'));
  revalidatePath('/', 'layout');
  redirect('/questions');
}
