import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PasswordStrength } from '@/components/PasswordStrength';
import { errorText, type Language } from '@/messages';
import { passwordChecks, passwordStrength } from '@/password-rules';

const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;

afterEach(() => cleanup());

const MET = { length: true, uppercase: true, digit: true, special: true };

describe('the password rules, as the backend checks them (contract 1.95.0)', () => {
  it('reads the matrix of the spec the way PasswordRules does', () => {
    expect(passwordChecks('Dragao-Verde42')).toEqual(MET);
    expect(passwordChecks('dragaoverde-42x')).toEqual({ ...MET, uppercase: false });
    expect(passwordChecks('dragaoverdeazul')).toEqual({ length: true, uppercase: false, digit: false, special: false });
    expect(passwordChecks('Ab1!')).toEqual({ ...MET, length: false });
    // The backend refuses over 128 characters (password_too_long): the length item is unmet, and the level weak.
    expect(passwordChecks(`Aa1!${'x'.repeat(124)}`)).toEqual(MET);
    expect(passwordChecks(`Aa1!${'x'.repeat(125)}`)).toEqual({ ...MET, length: false });
    expect(passwordStrength(`Aa1!${'x'.repeat(125)}`).level).toBe('weak');
    expect(passwordChecks('🎲'.repeat(128) + 'A1').length).toBe(false);
    // É is uppercase, the spaces are special, 7 is a digit.
    expect(passwordChecks('Ébano escuro 7')).toEqual(MET);
  });

  it('uses Unicode classes: Nd digits only, any non-letter non-digit is special, code points in NFC', () => {
    // An Arabic-Indic seven is an Nd digit; one half is a number but not Nd, so it is special and no digit.
    expect(passwordChecks('Dragao verde٧').digit).toBe(true);
    expect(passwordChecks('Dragaoverde½')).toMatchObject({ digit: false, special: true });
    // Letters of any script are letters, not special.
    expect(passwordChecks('Ñandúcaféção').special).toBe(false);
    // Eleven "é" typed as e + combining accent (two code points each) are eleven characters once in NFC, as in the
    // backend.
    expect('e\u0301'.length).toBe(2);
    expect(passwordChecks('e\u0301'.repeat(11)).length).toBe(false);
    expect(passwordChecks('e\u0301'.repeat(12)).length).toBe(true);
    // Twelve dice are twelve characters, all special.
    expect(passwordChecks('🎲'.repeat(12))).toEqual({ length: true, uppercase: false, digit: false, special: true });
  });

  it('scores weak until every rule is met, then fair to strong by length and variety', () => {
    expect(passwordStrength('').level).toBeNull();
    expect(passwordStrength('a').level).toBe('weak');
    expect(passwordStrength('dragaoverdeazul-claro-42').level).toBe('weak');
    expect(passwordStrength('Aaaaaaaaaa1!').level).toBe('fair');
    expect(passwordStrength('Dragao-Verde42').level).toBe('good');
    expect(passwordStrength('Dragao-Verde-42-x').level).toBe('strong');
    expect(passwordStrength(`A${'a'.repeat(14)}1!`).level).toBe('good');
    expect(passwordStrength('Dragao-Verde-Azul-2026!').level).toBe('strong');
  });
});

describe('PasswordStrength', () => {
  it('lists the four rules, each met or not met in words, and is announced politely', () => {
    const { rerender } = render(<PasswordStrength language="pt-BR" id="hint" password="" />);
    const region = screen.getByTestId('password-strength');
    expect(region.id).toBe('hint');
    // Only the level is announced: the checklist is read through aria-describedby, not on every keystroke.
    expect(region.hasAttribute('aria-live')).toBe(false);
    expect([...region.querySelectorAll('[aria-live]')].map((node) => [node.getAttribute('aria-live'), node.textContent])).toEqual([
      ['polite', 'Força: digite uma senha'],
    ]);
    const items = () => [...region.querySelectorAll('li')].map((item) => item.textContent);
    expect(items()).toEqual([
      'De 12 a 128 caracteres: não atendido',
      'Uma letra maiúscula: não atendido',
      'Um número: não atendido',
      'Um caractere especial: não atendido',
    ].map((text) => `○${text}`));
    expect(region.textContent).toContain('Força: digite uma senha');

    rerender(<PasswordStrength language="en" id="hint" password="dragaoverde-42x" />);
    expect(items()).toEqual([
      '✓12 to 128 characters: met',
      '○An uppercase letter: not met',
      '✓A number: met',
      '✓A special character: met',
    ]);
    expect(region.textContent).toContain('Strength: weak');
    rerender(<PasswordStrength language="en" id="hint" password="Dragao-Verde42" />);
    expect(region.querySelectorAll('[data-met="false"]')).toHaveLength(0);
    expect(region.textContent).toContain('Strength: good');
  });

  it.each([
    ['SignUpForm', 'Senha'],
    ['ResetPasswordForm', 'Nova senha'],
    ['ChangePasswordForm', 'Nova senha'],
  ] as const)('%s: the checklist and meter move as the GM types, and the form still submits with items unmet', async (name, label) => {
    const user = userEvent.setup();
    const action = vi.fn(async () => ({ username: '', email: '', termsAccepted: false, termsVersion: '2026-12-03', error: null, field: null }));
    if (name === 'SignUpForm') {
      const { SignUpForm } = await import('@/components/SignUpForm');
      render(<SignUpForm language="pt-BR" action={action} legal={{ terms: null, privacy: null }} />);
    } else if (name === 'ResetPasswordForm') {
      const { ResetPasswordForm } = await import('@/components/ResetPasswordForm');
      render(<ResetPasswordForm language="pt-BR" action={action} token="t" />);
    } else {
      const { ChangePasswordForm } = await import('@/components/ChangePasswordForm');
      render(<ChangePasswordForm language="pt-BR" action={action} username="mestre_ana" />);
    }
    const field = screen.getByLabelText(label);
    const region = document.getElementById(field.getAttribute('aria-describedby')?.split(' ')[0] ?? '');
    expect(region?.dataset.testid).toBe('password-strength');
    const met = () => [...(region?.querySelectorAll('li') ?? [])].map((item) => item.dataset.met);

    await user.type(field, 'dragao');
    expect(met()).toEqual(['false', 'false', 'false', 'false']);
    expect(region?.textContent).toContain('Força: fraca');
    await user.type(field, 'Verde-42');
    expect(met()).toEqual(['true', 'true', 'true', 'true']);
    expect(region?.textContent).toContain('Força: boa');

    await user.clear(field);
    await user.type(field, 'curta');
    await user.click(screen.getByRole('button', { name: name === 'SignUpForm' ? 'Criar conta' : 'Salvar senha' }));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('a submit that brings back no new state (an accepted change redirects to the same page) empties the checklist with the field', async () => {
    const user = userEvent.setup();
    const { ChangePasswordForm } = await import('@/components/ChangePasswordForm');
    const action = vi.fn(async (previous: { readonly error: string | null; readonly field: 'current' | 'new' | null }) => previous);
    render(<ChangePasswordForm language="pt-BR" action={action} username="mestre_ana" />);
    const field = screen.getByLabelText<HTMLInputElement>('Nova senha');
    await user.type(field, 'Dragao-Verde42');
    expect(screen.getByTestId('password-strength').querySelectorAll('[data-met="true"]')).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    await act(async () => {});
    expect(action).toHaveBeenCalledTimes(1);
    expect(field.value).toBe('');
    expect(screen.getByTestId('password-strength').querySelectorAll('[data-met="true"]')).toHaveLength(0);
    expect(screen.getByTestId('password-strength').textContent).toContain('Força: digite uma senha');
  });
});

describe('the refusal of a too simple password', () => {
  it('lists every kind missing in words, in both languages', () => {
    const refusal = (missing: unknown, language: Language) =>
      errorText({ status: 400, category: 'request', code: 'request.password_too_simple', params: { missing } }, language);
    expect(refusal(['uppercase'], 'pt-BR')).toBe('A senha precisa de uma letra maiúscula.');
    expect(refusal(['uppercase', 'digit', 'special'], 'pt-BR')).toBe('A senha precisa de uma letra maiúscula, um número e um caractere especial.');
    expect(refusal(['digit', 'special'], 'en')).toBe('The password needs a number and a special character.');
    expect(refusal(['uppercase', 'digit', 'special'], 'en')).toBe('The password needs an uppercase letter, a number, and a special character.');
    // Unknown kinds are left out; with none known, the category's text, never a placeholder.
    expect(refusal(['digit', 'emoji'], 'en')).toBe('The password needs a number.');
    for (const missing of [[], ['emoji'], 'uppercase', undefined, [3]]) {
      expect(refusal(missing, 'en')).toBe(en.errors.categories.request);
    }
  });

  it('says nothing of breaches before the backend refuses', () => {
    for (const messages of [ptBR, en]) {
      const texts = JSON.stringify({ ...messages, errors: undefined });
      expect(texts).not.toMatch(/breach|vazament/i);
    }
    expect(JSON.stringify(ptBR)).not.toContain('Senhas conhecidas de vazamentos não são aceitas');
    expect(JSON.stringify(en)).not.toContain('Passwords known from breaches are not accepted');
  });
});
