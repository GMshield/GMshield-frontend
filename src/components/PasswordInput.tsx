'use client';

import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';

import { translator, type Language } from '@/messages';

import { NamedIcon } from './Icons';
import styles from './PasswordInput.module.css';

export type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'id' | 'spellCheck' | 'autoCapitalize'> & {
  readonly id: string;
  readonly language: Language;
  /** The field's label as shown ("Nova senha"): it names the button, so two fields of one form read apart. */
  readonly label: string;
};

/**
 * A password field with a button inside its right end that shows or hides what was typed (2026-12-12). It starts hidden
 * and hides again when its form is sent, so a browser never keeps the password as ordinary text. Shown or not, the
 * browser neither checks its spelling (some send the text away to do it) nor capitalizes it. Without JavaScript the
 * field works as a plain password field.
 */
export function PasswordInput({ id, language, label, className, ...input }: PasswordInputProps) {
  const t = translator(language);
  const ref = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const form = ref.current?.form;
    const hide = () => setShown(false);
    form?.addEventListener('submit', hide);
    return () => form?.removeEventListener('submit', hide);
  }, []);

  const action = t(shown ? 'passwordField.hide' : 'passwordField.show', { field: label.toLocaleLowerCase(language) });
  return (
    <div className={styles.box}>
      <input
        ref={ref}
        id={id}
        type={shown ? 'text' : 'password'}
        className={[className, styles.input].filter(Boolean).join(' ')}
        spellCheck={false}
        autoCapitalize="none"
        {...input}
      />
      <button type="button" className={styles.toggle} aria-controls={id} aria-label={action} title={action} onClick={() => setShown(!shown)}>
        <NamedIcon name={shown ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  );
}
