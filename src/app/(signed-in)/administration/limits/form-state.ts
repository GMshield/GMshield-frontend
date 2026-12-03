import type { SettingItem, SettingName } from '@/setting-values';

/** What "Salvar" of a card of "Limites" answered (Story 9.9). */
export type SettingsFormState = {
  /** How many answers there were. */
  readonly serial: number;
  readonly saved: boolean;
  /** Why each refused value was, beside its field. */
  readonly errors: Readonly<Partial<Record<SettingName, string>>>;
  /** The changed fields whose value someone else changed meanwhile. */
  readonly stale: readonly SettingName[];
  /** A refusal about the whole card. */
  readonly error: string | null;
  /** The settings as the backend has them now; null when this answer does not know. */
  readonly items: readonly SettingItem[] | null;
};

export const NO_SETTINGS_ANSWER: SettingsFormState = { serial: 0, saved: false, errors: {}, stale: [], error: null, items: null };
