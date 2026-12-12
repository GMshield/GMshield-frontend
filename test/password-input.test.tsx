import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ChangePasswordForm } from '@/components/ChangePasswordForm';
import { PasswordInput } from '@/components/PasswordInput';

afterEach(() => cleanup());

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);

describe('the password field that shows or hides what was typed (2026-12-12)', () => {
  it('starts hidden, shows and hides the password as typed, and never sends the form', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: { preventDefault(): void }) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <label htmlFor="p">Password</label>
        <PasswordInput id="p" name="password" language="en" label="Password" />
      </form>,
    );
    await user.type(field('Password'), ' Blue-Lantern-77');
    expect(field('Password').type).toBe('password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect([field('Password').type, field('Password').value]).toEqual(['text', ' Blue-Lantern-77']);
    expect(field('Password').getAttribute('spellcheck')).toBe('false');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect([field('Password').type, field('Password').value]).toEqual(['password', ' Blue-Lantern-77']);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('hides a shown password when the form is sent', async () => {
    const user = userEvent.setup();
    render(
      <form aria-label="f" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="p">Password</label>
        <PasswordInput id="p" name="password" language="en" label="Password" />
      </form>,
    );
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    fireEvent.submit(screen.getByRole('form', { name: 'f' }));
    expect(field('Password').type).toBe('password');
  });

  it('two fields of one form each have their own button, named after the field', async () => {
    const user = userEvent.setup();
    render(<ChangePasswordForm language="pt-BR" username="Mestre_Ana" action={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Mostrar senha atual' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Mostrar nova senha' }));
    expect([field('Senha atual').type, field('Nova senha').type]).toEqual(['password', 'text']);
  });
});
