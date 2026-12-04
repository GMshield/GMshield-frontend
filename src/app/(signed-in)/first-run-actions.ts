'use server';

import { refresh, revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { errorText, translator, type Language } from '@/messages';
import { currentPreferences } from '@/preferences';
import { storePreferences, type Result } from '@/server/accounts';
import { flash } from '@/server/flash';
import { createCampaign, createSystem, openSampleLibrary } from '@/server/library';
import { currentSessionToken } from '@/server/session-cookies';

import type { FirstRunNameState } from './first-run-state';

/**
 * The Server Actions of the first-run guidance (Story 10.5) on the conversation screens, and its "Mostrar o guia de
 * início" on the Account page.
 *
 * - Steps 1 and 2 create a system, then a campaign of it (which becomes the current one), with the name the user kept or
 *   typed. Both stay on the page: the layout is revalidated (the switcher and the context bar show the new campaign) and
 *   the page renders again with the step checked off; a toast names what was created. A refusal (a taken or invalid
 *   name) comes back under the field, with what was typed kept, and nothing is created.
 * - "Fazer a primeira pergunta" stores `done` and opens `/questions/new`; "Pular" stores `skipped` and the page renders
 *   again without the guidance. A state that cannot be stored is a toast, and the guidance stays.
 * - "Abrir a biblioteca de exemplo" opens the sample library as Story 10.4 does (not its action, which opens the
 *   campaign's page); then it stores `skipped` and opens `/questions/new` of the sample campaign. While the library is
 *   not set up (`request.sample_unavailable`) the toast says so, nothing is stored and the guidance stays.
 * - "Mostrar o guia de início" stores `open` and opens `/questions`, where the steps already done show checked.
 *
 * The proxy (src/proxy.ts) and Next.js refuse a cross-origin post before any of these runs.
 */

/** An id as the backend mints it; anything else is a system nowhere. */
const ID = /^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;
/** Far past the backend's limit, so it still sees a name too long and names it; only a runaway post is cut. */
const MOST = 10_000;

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.slice(0, MOST) : '';
}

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

/** Step 1, "Criar": a system named as typed. */
export async function createFirstSystemAction(previous: FirstRunNameState, form: FormData): Promise<FirstRunNameState> {
  const { language } = await currentPreferences();
  const name = text(form, 'name');
  const serial = previous.serial + 1;
  const result = await createSystem(await token(), { name });
  if (!result.ok) {
    return { name, error: errorText(result.problem, language), serial };
  }
  await flash('success', translator(language)('feedback.systemCreated', { name: result.data.name }));
  revalidatePath('/', 'layout');
  return { name: result.data.name, error: null, serial };
}

/** Step 2, "Criar": a campaign of the step-1 system (`systemId`), named as typed; it becomes the current campaign. */
export async function createFirstCampaignAction(previous: FirstRunNameState, form: FormData): Promise<FirstRunNameState> {
  const { language } = await currentPreferences();
  const name = text(form, 'name');
  const systemId = text(form, 'systemId');
  const serial = previous.serial + 1;
  if (!ID.test(systemId)) {
    return { name, error: errorText({ category: 'request', code: 'request.invalid' }, language), serial };
  }
  const result = await createCampaign(await token(), { name, systemId });
  if (!result.ok) {
    return { name, error: errorText(result.problem, language), serial };
  }
  await flash('success', translator(language)('feedback.campaignCreated', { name: result.data.name }));
  revalidatePath('/', 'layout');
  return { name: result.data.name, error: null, serial };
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
