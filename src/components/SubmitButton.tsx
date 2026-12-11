'use client';

import { useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';

import { PillButton, type PillButtonProps } from './PillButton';

export type SubmitButtonProps = Omit<PillButtonProps, 'type' | 'pending' | 'onClick'> & {
  /**
   * For a form that posts to an address instead of a Server Action ("Continuar com Google"): React reports no status
   * for it, so the button counts itself pending from its form's submission until the browser leaves the page.
   */
  readonly native?: boolean;
};

/**
 * The submit button of a form whose answer takes a moment (modernization pass, 2026-12-10): while its form is being
 * sent it shows a spinner, says it is busy and cannot be pressed again, so no press is left without an answer. It
 * works without JavaScript as a plain submit button. One place for what several forms each did on their own, and for
 * the forms that did not do it at all ("Sair", "Excluir conta", "Entrar de novo", "Abrir a biblioteca de exemplo").
 * `disabled` adds the caller's own reason (another form of the same row is being sent). Of several submit buttons with
 * a `name` in one form, only the one that was pressed turns.
 */
export function SubmitButton({ native = false, name, value, disabled = false, children, ...rest }: SubmitButtonProps) {
  const status = useFormStatus();
  const [sent, setSent] = useState(false);
  // Back from the page the form led to (the browser's back keeps this one as it was): the button is ready again.
  useEffect(() => {
    if (!native) {
      return undefined;
    }
    const reset = () => setSent(false);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, [native]);
  const own = name === undefined || status.data?.get(name) === value;
  const pending = native ? sent : status.pending && own;
  return (
    <PillButton
      {...rest}
      type="submit"
      name={name}
      value={value}
      pending={pending}
      // Not `disabled` when native: a disabled button would not be sent with the form it has just submitted.
      disabled={disabled || (!native && status.pending)}
      aria-disabled={native && sent ? true : rest['aria-disabled']}
      onClick={
        native
          ? (event) => {
              if (sent) {
                event.preventDefault();
                return;
              }
              const form = event.currentTarget.form;
              if (form === null || form.checkValidity()) {
                // After this press has submitted the form.
                setTimeout(() => setSent(true), 0);
              }
            }
          : undefined
      }
    >
      {children}
    </PillButton>
  );
}
