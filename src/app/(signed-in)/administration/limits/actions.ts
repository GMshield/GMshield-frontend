'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { changeSettings, readSettings, type AdministrationSettingChange } from '@/server/administration';
import { flash } from '@/server/flash';
import { currentSessionToken, endedPath } from '@/server/session-cookies';
import { SETTING_NAMES, isSettingName, isSettingReason, parseSetting, reasonText, settingText, type SettingName } from '@/setting-values';

import { leaveForSession } from '../session';
import { NO_SETTINGS_ANSWER, type SettingsFormState } from './form-state';

const PATH = '/administration/limits';
/** At most 15 digits: always a safe integer. */
const VERSION = /^(?:0|[1-9]\d{0,14})$/;

/**
 * "Salvar" of a card of "Limites" (Story 9.9): the fields that were changed, each as typed under its name with the version
 * it was read at under `<name>.version`. Saved, a toast says so and the pages are read again. A value that is no number is
 * refused before the backend is called; every refusal comes back as text beside its field, or under the card. A value
 * someone else changed meanwhile comes back with the one now in force. The proxy (src/proxy.ts) and Next.js refuse a
 * cross-origin post before this runs.
 */
export async function changeSettingsAction(previous: SettingsFormState, form: FormData): Promise<SettingsFormState> {
  const { language } = await currentPreferences();
  const t = translator(language);
  const answer: SettingsFormState = { ...NO_SETTINGS_ANSWER, serial: previous.serial + 1 };
  const changes: AdministrationSettingChange[] = [];
  const errors: Partial<Record<SettingName, string>> = {};
  for (const name of SETTING_NAMES) {
    const typed = form.get(name);
    if (typed === null) {
      continue;
    }
    const version = form.get(`${name}.version`);
    if (typeof typed !== 'string' || typeof version !== 'string' || !VERSION.test(version)) {
      return { ...answer, error: errorText({ category: 'request', code: 'request.invalid' }, language) };
    }
    const parsed = parseSetting(name, typed, language);
    if ('reason' in parsed) {
      errors[name] = reasonText(name, parsed.reason, language, t);
    } else {
      changes.push({ name, value: parsed.value, version: Number(version) });
    }
  }
  if (Object.keys(errors).length > 0) {
    return { ...answer, errors };
  }
  if (changes.length === 0) {
    return { ...answer, error: t('administration.limits.nothing') };
  }
  const token = await currentSessionToken();
  if (token === null) {
    redirect(endedPath(PATH));
  }
  const result = await changeSettings(token, changes);
  if (result.ok) {
    await flash('success', t('feedback.settingsSaved'));
    revalidatePath('/', 'layout');
    return { ...answer, saved: true, items: result.data.settings };
  }
  await leaveForSession(result.problem, token, PATH);
  const { code, params } = problemFields(result.problem);
  if (code === 'request.invalid' && isSettingName(params.setting) && isSettingReason(params.reason)) {
    return { ...answer, errors: { [params.setting]: reasonText(params.setting, params.reason, language, t) } };
  }
  if (code === 'request.stale_version') {
    const now = await readSettings(token);
    if (now.ok) {
      const items = now.data.settings;
      const stale = changes.flatMap(({ name, version }) => {
        const item = items.find((one) => one.name === name);
        return isSettingName(name) && item !== undefined && item.version !== version ? [{ name, value: item.value }] : [];
      });
      if (stale.length > 0) {
        return {
          ...answer,
          errors: Object.fromEntries(stale.map(({ name, value }) => [name, t('administration.limits.stale', { value: settingText(name, value, language, t) })])),
          stale: stale.map(({ name }) => name),
          items,
        };
      }
    }
  }
  return { ...answer, error: errorText(result.problem, language) };
}
