'use client';

import { startTransition, useActionState, useId, useState, type FormEvent, type KeyboardEvent } from 'react';

import { NO_INCIDENT_ANSWER, type IncidentField, type IncidentFormState } from '@/app/(signed-in)/administration/incident/form-state';
import { translator, type Language } from '@/messages';

import styles from './IncidentForm.module.css';
import { SolidPillButton } from './PillButton';
import formStyles from './SystemForm.module.css';

export type IncidentFormProps = {
  readonly labelledBy: string;
  readonly language: Language;
  readonly action: (previous: IncidentFormState, form: FormData) => Promise<IncidentFormState>;
};

/** Enter would put a line break in a text that may have none; the one that ends an IME composition is left alone. */
function noBreak(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
    event.preventDefault();
  }
}

/**
 * "Publicar um aviso" on "Aviso de incidente" (Story 10.3): the text in Portuguese and in English, "Também enviar por
 * e-mail", and "Publicar". What was typed stays while a refusal is told beside its field or under the form.
 */
export function IncidentForm({ labelledBy, language, action }: IncidentFormProps) {
  const t = translator(language);
  const base = useId();
  const [state, formAction, pending] = useActionState(action, NO_INCIDENT_ANSWER);
  const [texts, setTexts] = useState<Readonly<Record<IncidentField, string>>>({ textPtBr: '', textEn: '' });
  const [mail, setMail] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) {
      return;
    }
    const form = new FormData();
    form.set('textPtBr', texts.textPtBr);
    form.set('textEn', texts.textEn);
    form.set('mail', String(mail));
    startTransition(() => formAction(form));
  };

  const field = (name: IncidentField) => {
    const id = `${base}-${name}`;
    const error = state.errors[name];
    return (
      <div className={formStyles.field}>
        <label htmlFor={id} className={formStyles.label}>
          {t(`administration.incident.${name}`)}
        </label>
        <textarea
          id={id}
          name={name}
          className={`${formStyles.textarea} ${styles.text}`}
          rows={3}
          lang={name === 'textEn' ? 'en' : 'pt-BR'}
          value={texts[name]}
          readOnly={pending}
          onKeyDown={noBreak}
          onChange={(event) => {
            const { value } = event.currentTarget;
            setTexts((before) => ({ ...before, [name]: value }));
          }}
          aria-invalid={error !== undefined}
          aria-describedby={`${base}-hint${error === undefined ? '' : ` ${id}-error`}`}
        />
        {error === undefined ? null : (
          <p id={`${id}-error`} role="alert" className={formStyles.error}>
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <form className={formStyles.form} aria-labelledby={labelledBy} noValidate onSubmit={submit}>
      <div className={formStyles.fields}>
        <p id={`${base}-hint`} className={styles.hint}>
          {t('administration.incident.textHint')}
        </p>
        {field('textPtBr')}
        {field('textEn')}
        <div className={formStyles.field}>
          <label className={styles.check}>
            <input type="checkbox" name="mail" checked={mail} disabled={pending} onChange={(event) => setMail(event.currentTarget.checked)} aria-describedby={`${base}-mail`} />
            {t('administration.incident.mail')}
          </label>
          <p id={`${base}-mail`} className={styles.hint}>
            {t('administration.incident.mailHint')}
          </p>
        </div>
      </div>
      {state.error === null || pending ? null : (
        <p role="alert" className={formStyles.error}>
          {state.error}
        </p>
      )}
      <div className={formStyles.actions}>
        <SolidPillButton type="submit" aria-disabled={pending} pending={pending}>
          {t('administration.incident.publish')}
        </SolidPillButton>
      </div>
    </form>
  );
}
