'use server';

import { refresh, revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { CampaignDeleteState } from '@/components/CampaignDeleteAction';
import type { ScopeFormState } from '@/components/ScopeControls';
import { errorText, problemFields, translator, type Language } from '@/messages';
import { currentPreferences } from '@/preferences';
import {
  changeCampaign,
  changeCampaignParty,
  changeCampaignScope,
  chooseCampaign,
  createCampaign,
  deleteCampaign,
  getCampaign,
  getCampaignScope,
  openSampleLibrary,
} from '@/server/library';
import { AREAS } from '@/server/conversations';
import { flash } from '@/server/flash';
import { currentSessionToken } from '@/server/session-cookies';

import type {
  CampaignActionState,
  CampaignField,
  CampaignFormState,
  CampaignFormValues,
  PartyField,
  PartyFormState,
} from './form-state';

/**
 * The Server Actions of the campaigns pages and of the campaign switcher (Story 3.2): a new campaign (it becomes the
 * current one, and its page opens), a rename, an archive or a restore, the choice of the current campaign, and "Abrir" on
 * a campaign's conversation. The backend checks every field; a refusal comes back
 * as text under the field it is about (or under the form, or under the pill), never a code. A rename the backend finds
 * stale comes back with the campaign's current name and version, and says so. The current campaign is the backend's:
 * nothing about it is kept in the browser. A create, a rename and "Abrir" change what the shared signed-in layout
 * shows (the switcher and the context bar), so each revalidates the layout before it redirects: a redirect alone renders
 * only the destination below that layout, which kept the previous campaign until the next load. The proxy
 * (src/proxy.ts) and Next.js refuse a cross-origin post before any of these runs.
 *
 * Story 3.2 part B: the delete of a campaign, confirmed in its dialog, which revalidates the layout (the switcher and
 * the context bar no longer show it; the current campaign has fallen back) and opens Minhas Mesas.
 *
 * Story 3.6: a press on a scope switch, in the context bar's popover or the campaign page's scope tab.
 *
 * Story 7.1: "Salvar" in the party form of a campaign's overview.
 *
 * Story 10.4: "Abrir a biblioteca de exemplo" on Minhas Mesas (Story 10.5 calls the same action).
 */

/** An id as the backend mints it; anything else is an item nowhere. */
const ID = /^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;
/** At most 15 digits: always a safe integer. */
const VERSION = /^(?:0|[1-9]\d{0,14})$/;
/** The most material ids a scope change may list (the backend checks it again). */
const MAX_MATERIALS_OFF = 1000;
/** Far past the limit, so the backend still sees a name too long and names it; only a runaway post is cut. */
const MOST = 10_000;

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.slice(0, MOST) : '';
}

function valuesOf(form: FormData): CampaignFormValues {
  return { name: text(form, 'name'), systemId: text(form, 'systemId') };
}

/** The field a backend problem is about, or null for one about the whole form. */
function fieldOf(problem: unknown): CampaignField | null {
  switch (problemFields(problem).code) {
    case 'request.campaign_name_invalid':
    case 'request.campaign_name_taken':
      return 'name';
    default:
      return null;
  }
}

function invalid(language: Language): string {
  return errorText({ category: 'request', code: 'request.invalid' }, language);
}

/** A party value as typed (Story 7.1): digits only; "4.0", "2,5" or "1.000" are refused before the backend is called. */
const PARTY_NUMBER = /^\d{1,6}$/;
/** The party field each backend problem is about (Story 7.1), and the limits each says when the form refuses first. */
const PARTY_FIELDS: Readonly<Record<PartyField, { readonly code: string; readonly max: number }>> = {
  size: { code: 'request.party_size_invalid', max: 20 },
  level: { code: 'request.party_level_invalid', max: 999 },
};

/** A party field's value (Story 7.1): null for empty (not set), a number to send, or undefined for anything else. */
function partyValue(form: FormData, name: PartyField): number | null | undefined {
  const value = form.get(name);
  const typed = typeof value === 'string' ? value.trim() : '';
  if (typed === '') {
    return null;
  }
  return PARTY_NUMBER.test(typed) ? Number(typed) : undefined;
}

/** The party field a backend problem is about, or null for one about the whole form. */
function partyFieldOf(problem: unknown): PartyField | null {
  const code = problemFields(problem).code;
  return (Object.keys(PARTY_FIELDS) as PartyField[]).find((field) => PARTY_FIELDS[field].code === code) ?? null;
}

/**
 * "Salvar" in a campaign overview's party form (Story 7.1): the form's `size` and `level` (empty: not set, which clears
 * a stored value) go to the backend on the form's `version`. Once saved, a toast says the change applies from the next
 * question and the page is refreshed, so the overview shows the new values. A value that is not digits only (a
 * letter, a sign or a decimal) is refused beside its field before the backend is called; a value the backend refuses comes back beside its field too. A stale
 * version brings the campaign's current values and version into the form, which stays open, and says so. The proxy
 * (src/proxy.ts) and Next.js refuse a cross-origin post before this runs.
 */
export async function changePartyAction(previous: PartyFormState, form: FormData): Promise<PartyFormState> {
  const { language } = await currentPreferences();
  const serial = previous.serial + 1;
  const refused = (error: string, field: PartyField | null): PartyFormState => ({
    ...previous,
    error,
    field,
    stale: false,
    saved: false,
    serial,
  });
  const id = form.get('id');
  const version = form.get('version');
  if (typeof id !== 'string' || !ID.test(id) || typeof version !== 'string' || !VERSION.test(version)) {
    return refused(invalid(language), null);
  }
  const size = partyValue(form, 'size');
  const level = partyValue(form, 'level');
  for (const [field, value] of [['size', size], ['level', level]] as const) {
    if (value === undefined) {
      const { code, max } = PARTY_FIELDS[field];
      return refused(errorText({ category: 'request', code, params: { min: 1, max } }, language), field);
    }
  }
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const token = (await currentSessionToken()) ?? '';
  const result = await changeCampaignParty(token, id, { version: Number(version), size: size ?? null, level: level ?? null });
  if (result.ok) {
    const t = translator(language);
    await flash('success', `${t('feedback.partySaved')} ${t('artifacts.edit.saved')}`);
    refresh();
    const { partySize, partyLevel } = result.data;
    return { version: result.data.version, size: partySize, level: partyLevel, error: null, field: null, stale: false, saved: true, serial };
  }
  if (problemFields(result.problem).code === 'request.stale_version') {
    const current = await getCampaign(token, id);
    if (current.ok) {
      refresh();
      return {
        version: current.data.version,
        size: current.data.partySize,
        level: current.data.partyLevel,
        error: translator(language)('campaigns.party.stale'),
        field: null,
        stale: true,
        saved: false,
        serial,
      };
    }
    return refused(errorText(current.problem, language), null);
  }
  return refused(errorText(result.problem, language), partyFieldOf(result.problem));
}

/** "Criar campanha": the new campaign's page (it is now the current one), or the form again with the refusal. */
export async function createCampaignAction(_previous: CampaignFormState, form: FormData): Promise<CampaignFormState> {
  const { language } = await currentPreferences();
  const values = valuesOf(form);
  if (!ID.test(values.systemId)) {
    return { values, version: null, error: invalid(language), field: 'systemId', stale: false };
  }
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const token = (await currentSessionToken()) ?? '';
  const result = await createCampaign(token, { name: values.name, systemId: values.systemId });
  if (result.ok) {
    await flash('success', translator(language)('feedback.campaignCreated', { name: result.data.name }));
    revalidatePath('/', 'layout');
    redirect(`/campaigns/${encodeURIComponent(result.data.id)}`);
  }
  // A system that is gone (deleted meanwhile, or another owner's) is said under its choice.
  const field = problemFields(result.problem).code === 'request.not_found' ? 'systemId' : fieldOf(result.problem);
  return { values, version: null, error: errorText(result.problem, language), field, stale: false };
}

/**
 * "Salvar" on a campaign's rename page: the campaign's page, or the form again. A stale version brings the campaign's
 * current name and version into the form.
 */
export async function renameCampaignAction(previous: CampaignFormState, form: FormData): Promise<CampaignFormState> {
  const { language } = await currentPreferences();
  const values = valuesOf(form);
  const id = form.get('id');
  const version = form.get('version');
  if (typeof id !== 'string' || !ID.test(id) || typeof version !== 'string' || !VERSION.test(version)) {
    return { values, version: previous.version, error: invalid(language), field: null, stale: false };
  }
  const token = (await currentSessionToken()) ?? '';
  const result = await changeCampaign(token, id, { version: Number(version), name: values.name });
  if (result.ok) {
    await flash('success', translator(language)('feedback.campaignRenamed', { name: result.data.name }));
    revalidatePath('/', 'layout');
    redirect(`/campaigns/${encodeURIComponent(id)}`);
  }
  if (problemFields(result.problem).code === 'request.stale_version') {
    const current = await getCampaign(token, id);
    if (current.ok) {
      return {
        values: { name: current.data.name, systemId: '' },
        version: current.data.version,
        error: translator(language)('campaigns.form.stale'),
        field: null,
        stale: true,
      };
    }
    return { values, version: Number(version), error: errorText(current.problem, language), field: null, stale: false };
  }
  return { values, version: Number(version), error: errorText(result.problem, language), field: fieldOf(result.problem), stale: false };
}

/**
 * "Arquivar" or "Restaurar" on a campaign's page (the form's `archived`: `true` or `false`), on the version the page
 * was read at. Reversible, so it asks no confirmation. The page is refreshed either way, so it shows the campaign as
 * the backend has it; a refusal (a stale version: it changed elsewhere) comes back as its text.
 */
export async function archiveCampaignAction(previous: CampaignActionState, form: FormData): Promise<CampaignActionState> {
  const { language } = await currentPreferences();
  const id = form.get('id');
  const version = form.get('version');
  const archived = form.get('archived');
  if (typeof id !== 'string' || !ID.test(id) || typeof version !== 'string' || !VERSION.test(version) || (archived !== 'true' && archived !== 'false')) {
    return { ...previous, error: invalid(language) };
  }
  const result = await changeCampaign((await currentSessionToken()) ?? '', id, { version: Number(version), archived: archived === 'true' });
  if (result.ok) {
    const key = archived === 'true' ? 'feedback.campaignArchived' : 'feedback.campaignRestored';
    await flash('success', translator(language)(key, { name: result.data.name }));
  }
  refresh();
  return result.ok ? { error: null, done: previous.done + 1 } : { ...previous, error: errorText(result.problem, language) };
}

/**
 * A campaign picked in the switcher, or "Usar esta campanha" on its page: it becomes the current campaign, and the
 * page is refreshed, so the conversation, the context bar and the switcher act on it. A refusal (an archived campaign,
 * one gone meanwhile) comes back as its text.
 */
export async function chooseCampaignAction(previous: CampaignActionState, form: FormData): Promise<CampaignActionState> {
  const { language } = await currentPreferences();
  const id = form.get('id');
  if (typeof id !== 'string' || !ID.test(id)) {
    return { ...previous, error: invalid(language) };
  }
  const result = await chooseCampaign((await currentSessionToken()) ?? '', id);
  if (result.ok) {
    await flash('success', translator(language)('feedback.campaignChosen', { name: result.data.name }));
  }
  refresh();
  return result.ok ? { error: null, done: previous.done + 1 } : { ...previous, error: errorText(result.problem, language) };
}

/**
 * "Abrir" on a campaign's area of conversations (the form's `area`: `questions`, `rules` or `stories`, Story 3.10): the
 * campaign becomes the current one, and that area's list of conversations opens on it (`/{area}/history` since the
 * chat sidebar of 2026-12-10, where the area's own address is a new conversation).
 */
export async function openConversationAction(previous: CampaignActionState, form: FormData): Promise<CampaignActionState> {
  const { language } = await currentPreferences();
  const id = form.get('id');
  const area = AREAS.find((word) => word === form.get('area'));
  if (typeof id !== 'string' || !ID.test(id) || area === undefined) {
    return { ...previous, error: invalid(language) };
  }
  const result = await chooseCampaign((await currentSessionToken()) ?? '', id);
  if (result.ok) {
    // The current campaign changed under the GM's feet: say which one the conversations now belong to.
    await flash('success', translator(language)('feedback.campaignChosen', { name: result.data.name }));
    revalidatePath('/', 'layout');
    redirect(`/${area}/history`);
  }
  return { ...previous, error: errorText(result.problem, language) };
}

/**
 * Story 3.12: "Ir" on a saved answer of another campaign (the form's `id`, the campaign, with the answer's
 * `conversationId`, `area` and `turnId`): that campaign becomes the current one, a toast names it, the shared layout is
 * rendered again, and its conversation opens at the answer (`?turn=`). A refusal (the campaign archived or gone
 * meanwhile) comes back as its text beside the control; malformed fields never reach the backend.
 */
export async function openSavedAnswerAction(previous: CampaignActionState, form: FormData): Promise<CampaignActionState> {
  const { language } = await currentPreferences();
  const id = form.get('id');
  const conversationId = form.get('conversationId');
  const turnId = form.get('turnId');
  const area = AREAS.find((word) => word === form.get('area'));
  if (
    typeof id !== 'string' ||
    !ID.test(id) ||
    typeof conversationId !== 'string' ||
    !ID.test(conversationId) ||
    typeof turnId !== 'string' ||
    !ID.test(turnId) ||
    area === undefined
  ) {
    return { ...previous, error: invalid(language) };
  }
  const result = await chooseCampaign((await currentSessionToken()) ?? '', id);
  if (result.ok) {
    await flash('success', translator(language)('saved.switched', { name: result.data.name }));
    revalidatePath('/', 'layout');
    redirect(`/${area}/${conversationId}?turn=${turnId}`);
  }
  return { ...previous, error: errorText(result.problem, language) };
}

/**
 * "Excluir campanha" in a campaign's confirmation: the backend deletes it (its conversation and its materials go in the
 * background), the shared layout is rendered again (the switcher and the context bar no longer show it), and Minhas
 * Mesas opens without it. A refusal comes back as its text; a malformed id never reaches the backend.
 */
export async function deleteCampaignAction(_previous: CampaignDeleteState, form: FormData): Promise<CampaignDeleteState> {
  const { language } = await currentPreferences();
  const id = form.get('id');
  if (typeof id !== 'string' || !ID.test(id)) {
    return { error: invalid(language) };
  }
  const result = await deleteCampaign((await currentSessionToken()) ?? '', id);
  if (result.ok) {
    await flash('success', translator(language)('feedback.campaignDeleted'));
    revalidatePath('/', 'layout');
    redirect('/campaigns');
  }
  return { error: errorText(result.problem, language) };
}

/** A scope switch as the form posts it ("true" or "false"); null for anything else. */
function switchOf(form: FormData, name: string): boolean | null {
  const value = form.get(name);
  return value === 'true' ? true : value === 'false' ? false : null;
}

/**
 * A press on a scope switch (Story 3.6): the form's whole settings (`campaign`, `version`, the four switches and each
 * `materialsOff`) go to the backend on the version last read. Once saved, the shared layout is rendered again, so the
 * context bar's summary follows, and the answer brings the settings as stored. A stale version brings the settings as
 * they are now (the layout is rendered again too) with the stale line; any other refusal comes back as its text, the
 * settings shown unchanged. A malformed form never reaches the backend. The proxy (src/proxy.ts) and Next.js refuse a
 * cross-origin post before this runs.
 */
export async function changeScopeAction(previous: ScopeFormState, form: FormData): Promise<ScopeFormState> {
  const { language } = await currentPreferences();
  const id = form.get('campaign');
  const version = form.get('version');
  const campaignTier = switchOf(form, 'campaignTier');
  const systemTier = switchOf(form, 'systemTier');
  const otherTier = switchOf(form, 'otherTier');
  const modelKnowledge = switchOf(form, 'modelKnowledge');
  const materialsOff = form.getAll('materialsOff');
  if (
    typeof id !== 'string' ||
    !ID.test(id) ||
    typeof version !== 'string' ||
    !VERSION.test(version) ||
    campaignTier === null ||
    systemTier === null ||
    otherTier === null ||
    modelKnowledge === null ||
    materialsOff.length > MAX_MATERIALS_OFF ||
    !materialsOff.every((value): value is string => typeof value === 'string' && ID.test(value))
  ) {
    return { ...previous, error: invalid(language), saved: false };
  }
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const token = (await currentSessionToken()) ?? '';
  const result = await changeCampaignScope(token, id, {
    version: Number(version),
    campaignTier,
    systemTier,
    otherTier,
    modelKnowledge,
    materialsOff,
  });
  if (result.ok) {
    revalidatePath('/', 'layout');
    return { scope: result.data, error: null, saved: true };
  }
  if (problemFields(result.problem).code === 'request.stale_version') {
    const current = await getCampaignScope(token, id);
    if (current.ok) {
      revalidatePath('/', 'layout');
      return { scope: current.data, error: translator(language)('campaigns.scope.stale'), saved: false };
    }
    return { ...previous, error: errorText(current.problem, language), saved: false };
  }
  return { ...previous, error: errorText(result.problem, language), saved: false };
}

/**
 * "Abrir a biblioteca de exemplo" (Story 10.4): the backend creates the account's sample system and campaign the first
 * time, or chooses that campaign later, in the account's language; the layout is revalidated (the switcher and the
 * context bar show it), and the campaign's page opens. A refusal (the library not set up yet:
 * `request.sample_unavailable`) comes back as a toast and the page stays as it was. Story 10.5 reuses it.
 */
export async function openSampleLibraryAction(): Promise<void> {
  const { language } = await currentPreferences();
  const result = await openSampleLibrary((await currentSessionToken()) ?? '', language);
  if (!result.ok) {
    await flash('danger', errorText(result.problem, language));
    refresh();
    return;
  }
  await flash('success', translator(language)('feedback.sampleOpened'));
  revalidatePath('/', 'layout');
  redirect(`/campaigns/${encodeURIComponent(result.data.campaignId)}`);
}
