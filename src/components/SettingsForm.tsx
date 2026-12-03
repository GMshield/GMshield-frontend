'use client';

import { startTransition, useActionState, useId, useState, type FormEvent } from 'react';

import { NO_SETTINGS_ANSWER, type SettingsFormState } from '@/app/(signed-in)/administration/limits/form-state';
import type { Language } from '@/messages';
import { parseSetting, settingField, type SettingItem, type SettingName } from '@/setting-values';

import { PillButton } from './PillButton';
import styles from './SettingsForm.module.css';
import formStyles from './SystemForm.module.css';

export type SettingField = { readonly name: SettingName; readonly label: string; readonly unit: string; readonly hint: string };

export type SettingsFormProps = {
  readonly labelledBy: string;
  readonly fields: readonly SettingField[];
  /** The settings as the page read them. */
  readonly items: readonly SettingItem[];
  readonly language: Language;
  readonly save: string;
  readonly action: (previous: SettingsFormState, form: FormData) => Promise<SettingsFormState>;
};

/** What was typed in a field, over the version it was read at. */
type Typed = { readonly text: string; readonly version: number };

/**
 * A card of "Limites" (Story 9.9): its fields and "Salvar". A field nobody typed in shows the newest value known, and is
 * never sent: saving one field never takes back what someone else changed in another. What was typed stays over the
 * version it was read at until it is saved, so another administrator's change is told and not overwritten; the next save
 * after being told is over the new version.
 */
export function SettingsForm({ labelledBy, fields, items, language, save, action }: SettingsFormProps) {
  const base = useId();
  const [state, formAction, pending] = useActionState(action, NO_SETTINGS_ANSWER);
  const [typed, setTyped] = useState<Readonly<Partial<Record<SettingName, Typed>>>>({});
  const [seen, setSeen] = useState(0);
  const [known, setKnown] = useState<readonly SettingItem[]>(items);
  const current = (name: SettingName): SettingItem | undefined => newest(items, known, name);

  // An answer is taken in while rendering, not in an effect.
  if (state.serial !== seen) {
    setSeen(state.serial);
    if (state.items !== null) {
      setKnown(state.items);
    }
    if (state.saved) {
      setTyped({});
    } else if (state.stale.length > 0 && state.items !== null) {
      const now = state.items;
      const told = state.stale.flatMap((name) => {
        const mine = typed[name];
        const item = newest(items, now, name);
        return mine === undefined || item === undefined ? [] : [[name, { text: mine.text, version: item.version }] as const];
      });
      setTyped({ ...typed, ...Object.fromEntries(told) });
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) {
      return;
    }
    const form = new FormData();
    for (const { name } of fields) {
      const mine = typed[name];
      const item = current(name);
      if (mine === undefined || item === undefined) {
        continue;
      }
      const parsed = parseSetting(name, mine.text, language);
      // The value it was read at, typed again, is no change; over an older version it is for the backend to tell.
      const same = mine.text === settingField(name, item.value, language) || ('value' in parsed && parsed.value === item.value);
      if (!same || mine.version !== item.version) {
        form.set(name, mine.text);
        form.set(`${name}.version`, String(mine.version));
      }
    }
    startTransition(() => formAction(form));
  };

  return (
    <form className={styles.form} aria-labelledby={labelledBy} noValidate onSubmit={submit}>
      <div className={styles.fields}>
        {fields.map(({ name, label, unit, hint }) => {
          const item = current(name);
          const error = state.errors[name];
          const id = `${base}-${name}`;
          return (
            <div key={name} className={formStyles.field}>
              <label htmlFor={id} className={formStyles.label}>
                {label}
              </label>
              <div className={styles.box}>
                <input
                  id={id}
                  name={name}
                  className={formStyles.input}
                  inputMode={name === 'spending_ceiling' ? 'decimal' : 'numeric'}
                  autoComplete="off"
                  value={typed[name]?.text ?? settingField(name, item?.value ?? null, language)}
                  readOnly={pending}
                  onChange={(event) => {
                    const { value: text } = event.currentTarget;
                    setTyped((before) => ({ ...before, [name]: { text, version: before[name]?.version ?? item?.version ?? 0 } }));
                  }}
                  aria-invalid={error !== undefined}
                  aria-describedby={`${id}-unit ${id}-hint${error === undefined ? '' : ` ${id}-error`}`}
                />
                <span id={`${id}-unit`} className={styles.unit}>
                  {unit}
                </span>
              </div>
              <p id={`${id}-hint`} className={styles.hint}>
                {hint}
              </p>
              {error === undefined ? null : (
                <p id={`${id}-error`} role="alert" className={formStyles.error}>
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {state.error === null ? null : (
        <p role="alert" className={formStyles.error}>
          {state.error}
        </p>
      )}
      <PillButton type="submit" disabled={pending} pending={pending}>
        {save}
      </PillButton>
    </form>
  );
}

/** The setting from whichever reading has the higher version. */
function newest(page: readonly SettingItem[], known: readonly SettingItem[], name: SettingName): SettingItem | undefined {
  const [read, answered] = [page, known].map((items) => items.find((item) => item.name === name));
  return read === undefined || (answered !== undefined && answered.version > read.version) ? answered : read;
}
