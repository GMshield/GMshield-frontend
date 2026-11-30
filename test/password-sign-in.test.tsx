import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PasswordSignInFormState } from '@/app/sign-in/form-state';
import { PasswordSignInForm } from '@/components/PasswordSignInForm';
import type { Language } from '@/messages';

const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;

afterEach(() => cleanup());

type Action = (previous: PasswordSignInFormState, form: FormData) => Promise<PasswordSignInFormState>;

function form(action: Action, language: Language = 'pt-BR') {
  return render(<PasswordSignInForm language={language} action={action} />);
}

describe('the password sign-in form on / (Story 8.2)', () => {
  it('labels its fields, and "Entrar" is its one solid pill, in both languages', () => {
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      form(vi.fn<Action>(), language);
      const login = screen.getByLabelText(messages.signIn.login);
      expect(login.getAttribute('name')).toBe('login');
      expect(login.getAttribute('autocomplete')).toBe('username');
      const password = screen.getByLabelText(messages.signIn.password);
      expect(password.getAttribute('type')).toBe('password');
      expect(password.getAttribute('autocomplete')).toBe('current-password');
      expect(screen.getByRole('button', { name: messages.signIn.submit }).dataset.variant).toBe('solid');
      expect(screen.queryByRole('alert')).toBeNull();
      cleanup();
    }
  });

  it('a refusal: the message above the form, the login kept and the password typed again', async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>(async (_previous, data) => ({
      login: String(data.get('login')),
      error: ptBR.errors.codes.request.credentials_wrong,
    }));
    const { container } = form(action);
    await user.type(screen.getByLabelText(ptBR.signIn.login), 'mestre_ana');
    await user.type(screen.getByLabelText(ptBR.signIn.password), 'aaaa bbbb dddd');
    await user.click(screen.getByRole('button', { name: ptBR.signIn.submit }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Nome de usuário, e-mail ou senha incorretos.');
    // Above the fields.
    expect(container.querySelector('form')?.firstElementChild).toBe(alert);
    const login = screen.getByLabelText<HTMLInputElement>(ptBR.signIn.login);
    expect(login.value).toBe('mestre_ana');
    expect(login.getAttribute('aria-invalid')).toBe('true');
    expect(login.getAttribute('aria-describedby')).toBe(alert.id);
    expect(screen.getByLabelText<HTMLInputElement>(ptBR.signIn.password).value).toBe('');
    expect(action).toHaveBeenCalledTimes(1);
    const sent = action.mock.calls[0]![1];
    expect(sent.get('login')).toBe('mestre_ana');
    expect(sent.get('password')).toBe('aaaa bbbb dddd');
  });
});
