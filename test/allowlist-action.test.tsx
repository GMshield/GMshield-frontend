// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined, replace: () => undefined, push: () => undefined }) }));

import { accountColumns, accountRow } from '@/app/(signed-in)/administration/accounts/rows';
import { AllowlistAction, type AllowlistActionProps, type AllowlistActionState } from '@/components/AllowlistAction';
import { DataTable } from '@/components/DataTable';
import { translator } from '@/messages';
import { pagingOf } from '@/paging';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ID = '0190a0b0-0000-7000-8000-000000000001';
let root: Root;
let host: HTMLElement;

beforeEach(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function show(props: Partial<AllowlistActionProps> = {}, answer: AllowlistActionState = { error: null }) {
  const action = vi.fn<AllowlistActionProps['action']>(async () => answer);
  await act(async () =>
    root.render(
      <AllowlistAction accountId={ID} name="davi" self={false} change="add" path="/administration/accounts?page=2" language="pt-BR" action={action} {...props} />,
    ),
  );
  return action;
}

const opener = () => host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
const dialog = () => host.querySelector('dialog')!;
const press = async (text: string) =>
  act(async () => [...dialog().querySelectorAll('button')].find((button) => button.textContent === text)!.click());

describe('AllowlistAction (Story 9.6)', () => {
  it('adding asks first, saying what the account becomes, then posts the account, the change and the address', async () => {
    const action = await show();
    expect(opener().getAttribute('aria-label')).toBe('Adicionar à lista de permissão: davi');
    await act(async () => opener().click());
    expect(dialog().hasAttribute('open')).toBe(true);
    expect(dialog().textContent).toContain('Adicionar «davi» à lista de permissão?');
    expect(dialog().textContent).toContain('A conta passa a ser administradora, com o modelo completo e sem limites predefinidos.');
    expect(action).not.toHaveBeenCalled();
    await press('Adicionar');
    expect(Object.fromEntries(action.mock.calls[0]![1])).toEqual({ id: ID, change: 'add', path: '/administration/accounts?page=2' });
    expect(dialog().hasAttribute('open')).toBe(false);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('cancelling changes nothing', async () => {
    const action = await show({ change: 'remove' });
    await act(async () => opener().click());
    await press('Cancelar');
    expect(action).not.toHaveBeenCalled();
    expect(dialog().hasAttribute('open')).toBe(false);
  });

  it('removing says what the account loses, and that it is your own', async () => {
    await show({ change: 'remove' });
    expect(dialog().textContent).toContain('A conta perde a Administração e passa a ter os limites e o modelo das contas comuns.');
    await show({ change: 'remove', self: true });
    expect(dialog().textContent).toContain('Esta é a sua conta: você perde a Administração');
    await show({ change: 'remove', self: true, language: 'en' });
    expect(dialog().textContent).toContain('This is your own account: you lose Administration');
  });

  it('while the action runs the button is aria-disabled and does not open the dialog again', async () => {
    let finish: (state: AllowlistActionState) => void = () => undefined;
    await show({ action: () => new Promise<AllowlistActionState>((resolve) => (finish = resolve)) });
    await act(async () => opener().click());
    await press('Adicionar');
    expect(opener().getAttribute('aria-disabled')).toBe('true');
    await act(async () => opener().click());
    expect(dialog().hasAttribute('open')).toBe(false);
    // React holds every later transition until this one ends.
    await act(async () => finish({ error: null }));
    expect(opener().getAttribute('aria-disabled')).toBe('false');
  });

  it('a row whose action flips while its dialog is open keeps what the dialog was opened for, and the button, in the table', async () => {
    const account = { id: ID, username: 'davi', state: 'active', createdAt: '2026-11-18T12:00:00Z', lastActivityAt: null, storageBytes: 0, questions: 0, costNanos: '0' };
    const t = translator('pt-BR');
    const action = vi.fn<AllowlistActionProps['action']>(async () => ({ error: null }));
    const actions = { me: 'x', path: '/administration/accounts', action };
    const table = (tier: string) =>
      act(async () =>
        root.render(
          <DataTable
            label="Contas"
            columns={accountColumns(t)}
            rows={[accountRow({ ...account, tier }, 'pt-BR', t, actions)]}
            pages={{ paging: pagingOf(1, 0, 1, 10), path: '/administration/accounts' }}
            viewKey="accounts"
            language="pt-BR"
          />,
        ),
      );
    await table('ordinary');
    const button = opener();
    await act(async () => button.click());
    const title = dialog().querySelector('h2')?.textContent;
    expect(dialog().hasAttribute('open')).toBe(true);
    await table('allowlisted');
    expect(opener().textContent).toBe('Remover da lista de permissão');
    expect(opener()).toBe(button);
    expect(dialog().querySelector('h2')?.textContent).toBe(title);
    await press('Adicionar');
    expect(action.mock.calls[0]?.[1].get('change')).toBe('add');
  });

  it('a refusal is an alert in the row', async () => {
    await show({ change: 'remove' }, { error: 'Recusado.' });
    await act(async () => opener().click());
    await press('Remover');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Recusado.');
  });
});
