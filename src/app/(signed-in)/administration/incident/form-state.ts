/** The two texts of a security-incident notice (Story 10.3), by their names in the form and in the backend's refusals. */
export const INCIDENT_FIELDS = ['textPtBr', 'textEn'] as const;
export type IncidentField = (typeof INCIDENT_FIELDS)[number];

/** The most characters a text may have, as the backend counts them (code points). */
export const INCIDENT_TEXT_MAX = 500;

/** Why a text is refused before it is sent: nothing, more than 500 characters, or a line break or other control character. */
export type IncidentTextReason = 'empty' | 'long' | 'line';

/** Line breaks, tabs and every other control character, and the Unicode line and paragraph separators. */
const BREAKS = /[\p{Cc}\u2028\u2029]/u;

/** What the backend would refuse in a text, trimmed as it trims it; null when it takes it. */
export function incidentTextReason(text: string): IncidentTextReason | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return 'empty';
  }
  if (BREAKS.test(trimmed)) {
    return 'line';
  }
  return [...trimmed].length > INCIDENT_TEXT_MAX ? 'long' : null;
}

/** What "Publicar" answered (Story 10.3). Published, the page is read again and shows the notice instead of the form. */
export type IncidentFormState = {
  /** How many answers there were. */
  readonly serial: number;
  /** Why each refused text was, beside its field. */
  readonly errors: Readonly<Partial<Record<IncidentField, string>>>;
  /** A refusal about the whole form. */
  readonly error: string | null;
};

export const NO_INCIDENT_ANSWER: IncidentFormState = { serial: 0, errors: {}, error: null };

/** What "Enviar por e-mail" and "Retirar" may do with the notice shown. */
export type IncidentChange = 'mail' | 'withdraw';

/** What a change left to say: the text of the refusal, or nothing. */
export type IncidentChangeState = { readonly error: string | null };

export const NO_INCIDENT_CHANGE: IncidentChangeState = { error: null };
