'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { errorText, problemFields, translator, type Language, type MessagePath, type Translate } from '@/messages';
import { currentPreferences } from '@/preferences';
import { mailIncidentNotice, publishIncidentNotice, withdrawIncidentNotice } from '@/server/administration';
import { flash } from '@/server/flash';
import { currentSessionToken, endedPath } from '@/server/session-cookies';

import { leaveForSession } from '../session';
import {
  INCIDENT_FIELDS,
  INCIDENT_TEXT_MAX,
  NO_INCIDENT_ANSWER,
  incidentTextReason,
  type IncidentChange,
  type IncidentChangeState,
  type IncidentField,
  type IncidentFormState,
} from './form-state';

const PATH = '/administration/incident';
/** An id as the backend mints it; anything else is a notice nowhere. */
const ID = /^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;

const isField = (value: unknown): value is IncidentField => INCIDENT_FIELDS.some((field) => field === value);

function invalid(language: Language): string {
  return errorText({ category: 'request', code: 'request.invalid' }, language);
}

/** Why a text is refused, in words. */
function reasonText(text: string, t: Translate): string | null {
  const reason = incidentTextReason(text);
  return reason === null ? null : t(`administration.incident.reasons.${reason}`, { max: INCIDENT_TEXT_MAX, count: [...text.trim()].length });
}

/**
 * "Publicar" on "Aviso de incidente" (Story 10.3): the two texts, and `mail` when "Também enviar por e-mail" is ticked.
 * A text the backend would refuse (empty, longer than 500 characters, a line break) is told beside its field before the
 * backend is called; the backend's own refusal of a text comes back there too. Published, a toast says so and every page is
 * read again, this one showing the notice and the line at the top. The proxy (src/proxy.ts) and Next.js refuse a
 * cross-origin post before this runs.
 */
export async function publishIncidentAction(previous: IncidentFormState, form: FormData): Promise<IncidentFormState> {
  const { language } = await currentPreferences();
  const t = translator(language);
  const answer: IncidentFormState = { ...NO_INCIDENT_ANSWER, serial: previous.serial + 1 };
  const textPtBr = form.get('textPtBr');
  const textEn = form.get('textEn');
  if (typeof textPtBr !== 'string' || typeof textEn !== 'string') {
    return { ...answer, error: invalid(language) };
  }
  const mail = form.get('mail') === 'true';
  const errors: Partial<Record<IncidentField, string>> = {};
  for (const [field, text] of [['textPtBr', textPtBr], ['textEn', textEn]] as const) {
    const reason = reasonText(text, t);
    if (reason !== null) {
      errors[field] = reason;
    }
  }
  if (Object.keys(errors).length > 0) {
    return { ...answer, errors };
  }
  const token = await currentSessionToken();
  if (token === null) {
    redirect(endedPath(PATH));
  }
  const result = await publishIncidentNotice(token, { textPtBr: textPtBr.trim(), textEn: textEn.trim(), mail });
  if (result.ok) {
    await flash('success', t(mail ? 'feedback.incidentPublishedMailing' : 'feedback.incidentPublished'));
    revalidatePath('/', 'layout');
    return answer;
  }
  await leaveForSession(result.problem, token, PATH);
  const { code, params } = problemFields(result.problem);
  if (code === 'request.invalid' && isField(params.field)) {
    const min = typeof params.min === 'number' ? params.min : 1;
    const max = typeof params.max === 'number' ? params.max : INCIDENT_TEXT_MAX;
    return { ...answer, errors: { [params.field]: t('administration.incident.reasons.invalid', { min, max }) } };
  }
  if (code === 'request.notice_published') {
    // Another administrator published first: the page shows theirs.
    revalidatePath('/', 'layout');
  }
  return { ...answer, error: errorText(result.problem, language) };
}

/** The toast of each change that was made. */
const DONE = { mail: 'feedback.incidentMailing', withdraw: 'feedback.incidentWithdrawn' } as const satisfies Record<IncidentChange, MessagePath>;

function changeFrom(value: unknown): IncidentChange | null {
  return typeof value === 'string' && Object.hasOwn(DONE, value) ? (value as IncidentChange) : null;
}

/**
 * "Enviar por e-mail" or "Retirar", confirmed on the notice shown (Story 10.3), with the notice's id and the change. Once
 * the backend has done it, a toast says so and every page is read again. A refusal comes back as text. A malformed form
 * never reaches the backend.
 */
export async function changeIncidentAction(_previous: IncidentChangeState, form: FormData): Promise<IncidentChangeState> {
  const { language } = await currentPreferences();
  const t = translator(language);
  const id = form.get('id');
  const change = changeFrom(form.get('change'));
  if (typeof id !== 'string' || !ID.test(id) || change === null) {
    return { error: invalid(language) };
  }
  const token = await currentSessionToken();
  if (token === null) {
    redirect(endedPath(PATH));
  }
  const result = change === 'mail' ? await mailIncidentNotice(token, id) : await withdrawIncidentNotice(token, id);
  if (!result.ok) {
    await leaveForSession(result.problem, token, PATH);
    if (problemFields(result.problem).code === 'request.notice_not_sendable') {
      revalidatePath('/', 'layout');
    }
    return { error: errorText(result.problem, language) };
  }
  await flash('success', t(DONE[change]));
  revalidatePath('/', 'layout');
  return { error: null };
}
