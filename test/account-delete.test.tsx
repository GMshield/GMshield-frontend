import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AccountDeleteState } from '@/app/(signed-in)/account/form-state';

/**
 * Story 8.7 part B: the confirmation of "Excluir conta" on `/account?delete=confirm`: its count wording, "Cancelar" and
 * Esc dropping the query, the delete, and the refusal that asks for a new sign-in.
 */
const replace = vi.fn();
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace, prefetch: () => undefined }),
}));

const { AccountDeleteDialog, accountDeletionConsequence } = await import('@/components/AccountDeleteDialog');
const { translator } = await import('@/messages');

const COUNTS = { systems: 1, campaigns: 2, materials: 0, artifacts: 1, conversations: 3, rolls: 5 };
const NONE = { systems: 0, campaigns: 0, materials: 0, artifacts: 0, conversations: 0, rolls: 0 };

// jsdom has no modal dialogs: the smallest stand-in for showModal() and close().
beforeAll(() => {
  if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
});

beforeEach(() => {
  replace.mockClear();
});

afterEach(() => {
  cleanup();
});

describe('the count wording (Story 8.7 part B)', () => {
  const pt = translator('pt-BR');
  const en = translator('en');

  it('names each non-zero count with its plural, a zero left out', () => {
    expect(accountDeletionConsequence(pt, 'pt-BR', COUNTS)).toBe(
      'Vão junto, para sempre: 1 sistema, 2 campanhas, 1 artefato, 3 conversas e 5 rolagens de dados. Tudo é apagado em até 24 horas e não há como desfazer.',
    );
    expect(accountDeletionConsequence(en, 'en', COUNTS)).toBe(
      'Going with it, for good: 1 system, 2 campaigns, 1 artifact, 3 conversations, and 5 dice rolls. Everything is erased within 24 hours and there is no undo.',
    );
    expect(accountDeletionConsequence(pt, 'pt-BR', { ...NONE, materials: 1, rolls: 1 })).toContain('1 material e 1 rolagem de dados.');
    expect(accountDeletionConsequence(pt, 'pt-BR', { ...NONE, materials: 4 })).toContain('para sempre: 4 materiais.');
    expect(accountDeletionConsequence(en, 'en', { ...NONE, systems: 2, materials: 1 })).toContain('2 systems and 1 material.');
    // Counts are formatted in the language: 1.234 in Portuguese, 1,234 in English.
    expect(accountDeletionConsequence(pt, 'pt-BR', { ...NONE, rolls: 1234 })).toContain('para sempre: 1.234 rolagens de dados.');
    expect(accountDeletionConsequence(en, 'en', { ...NONE, rolls: 1234 })).toContain('for good: 1,234 dice rolls.');
  });

  it('an empty account holds nothing yet; counts that failed are said without numbers', () => {
    expect(accountDeletionConsequence(pt, 'pt-BR', NONE)).toBe('A conta ainda não guarda nada. Ela é apagada em até 24 horas e não há como desfazer.');
    expect(accountDeletionConsequence(en, 'en', NONE)).toBe('The account holds nothing yet. It is erased within 24 hours and there is no undo.');
    expect(accountDeletionConsequence(pt, 'pt-BR', null)).toBe(
      'Vão junto, para sempre, todos os seus sistemas, campanhas, materiais, artefatos, conversas e rolagens de dados. Tudo é apagado em até 24 horas e não há como desfazer.',
    );
    expect(accountDeletionConsequence(en, 'en', null)).toContain('all your systems, campaigns, materials, artifacts, conversations and dice rolls');
  });
});

describe('the confirmation of "Excluir conta" (Story 8.7 part B)', () => {
  function renderDialog(deleteAction: (previous: AccountDeleteState) => Promise<AccountDeleteState>, language: 'pt-BR' | 'en' = 'pt-BR') {
    const startAction = vi.fn(async () => undefined);
    render(<AccountDeleteDialog counts={COUNTS} language={language} deleteAction={deleteAction} startAction={startAction} />);
    return { startAction };
  }

  it('opens at once with the title, the counts, "Cancelar" and the filled danger confirmation', () => {
    renderDialog(vi.fn());
    const dialog = screen.getByRole('dialog', { name: 'Excluir conta?' });
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog).toHaveProperty('textContent', expect.stringContaining('1 sistema, 2 campanhas'));
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBe(document.activeElement);
    expect(screen.getByRole('button', { name: 'Excluir conta' }).dataset.variant).toBe('danger');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('"Cancelar" closes it and drops ?delete=confirm from the address; Esc too', async () => {
    const user = userEvent.setup();
    const deleteAction = vi.fn();
    renderDialog(deleteAction);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('dialog', { hidden: true }).hasAttribute('open')).toBe(false);
    expect(replace).toHaveBeenCalledWith('/account', { scroll: false });
    cleanup();

    replace.mockClear();
    renderDialog(deleteAction);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { hidden: true }).hasAttribute('open')).toBe(false);
    expect(replace).toHaveBeenCalledWith('/account', { scroll: false });
    expect(deleteAction).not.toHaveBeenCalled();
  });

  it('confirming runs the delete; a sign-in too old shows the alert with "Entrar de novo", the confirmation no longer pressable', async () => {
    const user = userEvent.setup();
    const deleteAction = vi.fn(async () => ({ error: 'Faz mais de 10 minutos que você entrou. Entre de novo para excluir.', reauthenticate: true }));
    const { startAction } = renderDialog(deleteAction);
    await user.click(screen.getByRole('button', { name: 'Excluir conta' }));
    expect(deleteAction).toHaveBeenCalledTimes(1);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Faz mais de 10 minutos que você entrou. Entre de novo para excluir.');
    const confirm = screen.getByRole('button', { name: 'Excluir conta' });
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    expect(confirm.getAttribute('aria-describedby')).toBe(alert.id);
    await user.click(confirm);
    expect(deleteAction).toHaveBeenCalledTimes(1);
    // Still open, nothing replaced.
    expect(screen.getByRole('dialog').hasAttribute('open')).toBe(true);
    expect(replace).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Entrar de novo' }));
    await waitFor(() => expect(startAction).toHaveBeenCalledTimes(1));
  });

  it('while the delete runs the confirmation cannot be pressed again, and Esc or "Cancelar" do not close it', async () => {
    const user = userEvent.setup();
    let resolve: (state: AccountDeleteState) => void = () => undefined;
    const deleteAction = vi.fn(
      () =>
        new Promise<AccountDeleteState>((done) => {
          resolve = done;
        }),
    );
    renderDialog(deleteAction);
    const confirm = screen.getByRole('button', { name: 'Excluir conta' });
    await user.click(confirm);
    await waitFor(() => expect(confirm.getAttribute('aria-disabled')).toBe('true'));
    await user.click(confirm);
    expect(deleteAction).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('dialog').hasAttribute('open')).toBe(true);
    expect(replace).not.toHaveBeenCalled();
    await act(async () => resolve({ error: 'O serviço está indisponível agora.', reauthenticate: false }));
    expect((await screen.findByRole('alert')).textContent).toBe('O serviço está indisponível agora.');
    expect(confirm.getAttribute('aria-disabled')).toBeNull();
  });

  it('any other refusal is an alert with no "Entrar de novo", and the confirmation can be pressed again; in English too', async () => {
    const user = userEvent.setup();
    const deleteAction = vi.fn(async () => ({ error: 'The service is unavailable right now.', reauthenticate: false }));
    renderDialog(deleteAction, 'en');
    expect(screen.getByRole('dialog', { name: 'Delete account?' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The service is unavailable right now.');
    expect(screen.queryByRole('button', { name: 'Sign in again' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    await waitFor(() => expect(deleteAction).toHaveBeenCalledTimes(2));
  });
});
