import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ResendFormState } from '@/app/sign-up/sent/form-state';
import { ResendSignUpForm } from '@/components/ResendSignUpForm';
import type { Language } from '@/messages';

const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;

afterEach(() => cleanup());

type Action = (previous: ResendFormState, form: FormData) => Promise<ResendFormState>;

function resend(action: Action, language: Language = 'pt-BR', pending = true) {
  return render(<ResendSignUpForm language={language} pending={pending} action={action} />);
}

describe('"Enviar de novo" on /sign-up/sent (Story 8.1 part B)', () => {
  it('no pending sign-up: nothing at all', () => {
    const { container } = resend(vi.fn<Action>(), 'pt-BR', false);
    expect(container.innerHTML).toBe('');
  });

  it('the link sent again: an inline success notice, and the button stays for another try, in both languages', async () => {
    const user = userEvent.setup();
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      const action = vi.fn<Action>(async (previous) => ({ outcome: 'sent', error: null, serial: previous.serial + 1 }));
      resend(action, language);
      await user.click(screen.getByRole('button', { name: messages.signUp.resend }));
      expect(await screen.findByText(messages.signUp.resent)).toBeTruthy();
      expect(screen.getByRole('button', { name: messages.signUp.resend })).toBeTruthy();
      expect(action).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });

  it('a second send after the first notice was dismissed shows its notice again', async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>(async (previous) => ({ outcome: 'sent', error: null, serial: previous.serial + 1 }));
    resend(action);
    await user.click(screen.getByRole('button', { name: 'Enviar de novo' }));
    expect(await screen.findByText('Enviamos o link de novo.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: ptBR.notice.dismiss }));
    expect(screen.queryByText('Enviamos o link de novo.')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Enviar de novo' }));

    expect(await screen.findByText('Enviamos o link de novo.')).toBeTruthy();
    expect(action).toHaveBeenCalledTimes(2);
  });

  it('an expired request: "Este pedido expirou. Cadastre-se de novo." with a link to /sign-up, and no button, even once the cookie is gone', async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>(async (previous) => ({ outcome: 'expired', error: null, serial: previous.serial + 1 }));
    const { rerender } = resend(action);
    await user.click(screen.getByRole('button', { name: 'Enviar de novo' }));
    const link = await screen.findByRole('link', { name: 'Cadastre-se de novo.' });
    expect(link.getAttribute('href')).toBe('/sign-up');
    expect(link.closest('[data-status]')?.textContent).toContain('Este pedido expirou.');
    expect(screen.queryByRole('button', { name: 'Enviar de novo' })).toBeNull();
    // The button that had the focus is gone: the focus is on the way on, not lost on the page.
    expect(document.activeElement).toBe(link);
    // The page renders again without the cookie: the notice stays.
    rerender(<ResendSignUpForm language="pt-BR" pending={false} action={action} />);
    expect(screen.getByRole('link', { name: 'Cadastre-se de novo.' })).toBeTruthy();
  });

  it('any other failure: said above the button, which stays', async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>(async (previous) => ({ outcome: 'failed', error: 'O serviço está indisponível agora.', serial: previous.serial + 1 }));
    resend(action);
    await user.click(screen.getByRole('button', { name: 'Enviar de novo' }));
    const notice = (await screen.findByText('O serviço está indisponível agora.')).closest('[data-status]');
    expect(notice?.getAttribute('data-status')).toBe('danger');
    const button = screen.getByRole('button', { name: 'Enviar de novo' });
    expect(notice!.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
