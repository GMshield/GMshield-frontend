// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined, replace: () => undefined, push: () => undefined }) }));

import { accountColumns, accountRow } from '@/app/(signed-in)/administration/accounts/rows';
import { AccountActions, type AccountActionsProps, type AccountActionState } from '@/components/AccountActions';
import { DataTable } from '@/components/DataTable';
import { translator } from '@/messages';
import { pagingOf } from '@/paging';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ID = '0190a0b0-0000-7000-8000-000000000001';
const NOTHING: AccountActionState = { error: null, reauthenticate: false };
const again = vi.fn<AccountActionsProps['signInAgain']>(async () => undefined);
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

async function show(props: Partial<AccountActionsProps> = {}, answer: AccountActionState = NOTHING) {
  const action = vi.fn<AccountActionsProps['action']>(async () => answer);
  await act(async () =>
    root.render(
      <AccountActions accountId={ID} name="davi" self={false} changes={['add', 'block', 'delete']} automaticBlock={null} path="/administration/accounts?page=2" language="pt-BR" action={action} signInAgain={again} {...props} />,
    ),
  );
  return action;
}

const opener = () => host.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
const panel = () => host.querySelector<HTMLElement>('[popover]')!;
const items = () => [...panel().querySelectorAll('button')].map((button) => button.textContent);
/** Opens the menu and chooses an action. */
const choose = async (change: string) => {
  await act(async () => opener().click());
  await act(async () => panel().querySelector<HTMLButtonElement>(`[data-change="${change}"]`)!.click());
};
const dialog = () => host.querySelector('dialog[open]') ?? host.querySelector('dialog')!;
const press = async (text: string) =>
  act(async () => [...dialog().querySelectorAll('button')].find((button) => button.textContent === text)!.click());

describe('AccountActions (Stories 9.6 and 9.7)', () => {
  it('adding asks first, saying what the account becomes, then posts the account, the change and the address', async () => {
    const action = await show();
    expect(opener().getAttribute('aria-label')).toBe('Ações: davi');
    await choose('add');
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
    const action = await show({ changes: ['remove'] });
    await choose('remove');
    await press('Cancelar');
    expect(action).not.toHaveBeenCalled();
    expect(dialog().hasAttribute('open')).toBe(false);
  });

  it('removing says what the account loses, and that it is your own', async () => {
    await show({ changes: ['remove'] });
    await choose('remove');
    expect(dialog().textContent).toContain('A conta perde a Administração e passa a ter os limites e o modelo das contas comuns.');
    await show({ changes: ['remove'], self: true });
    expect(dialog().textContent).toContain('Esta é a sua conta: você perde a Administração');
    await show({ changes: ['remove'], self: true, language: 'en' });
    expect(dialog().textContent).toContain('This is your own account: you lose Administration');
  });

  it('while the action runs the button is aria-disabled and does not open the menu', async () => {
    let finish: (state: AccountActionState) => void = () => undefined;
    await show({ action: () => new Promise<AccountActionState>((resolve) => (finish = resolve)) });
    await choose('add');
    await press('Adicionar');
    expect(opener().getAttribute('aria-disabled')).toBe('true');
    await act(async () => opener().click());
    expect(panel().hidden).toBe(true);
    // React holds every later transition until this one ends.
    await act(async () => finish(NOTHING));
    expect(opener().getAttribute('aria-disabled')).toBe('false');
  });

  it('a row whose action flips while its dialog is open keeps what the dialog was opened for, and the button, in the table', async () => {
    const account = { id: ID, username: 'davi', state: 'active', createdAt: '2026-11-18T12:00:00Z', lastActivityAt: null, automaticBlock: null, storageBytes: 0, questions: 0, costNanos: '0' };
    const t = translator('pt-BR');
    const action = vi.fn<AccountActionsProps['action']>(async () => NOTHING);
    const actions = { me: 'x', path: '/administration/accounts', action, signInAgain: again };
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
    await choose('add');
    const title = dialog().querySelector('h2')?.textContent;
    expect(dialog().hasAttribute('open')).toBe(true);
    await table('allowlisted');
    expect(items()).toEqual(['Remover da lista de permissão']);
    expect(opener()).toBe(button);
    expect(dialog().querySelector('h2')?.textContent).toBe(title);
    await press('Adicionar');
    expect(action.mock.calls[0]?.[1].get('change')).toBe('add');
  });

  it('a refusal is an alert in the row', async () => {
    await show({ changes: ['remove'] }, { error: 'Recusado.', reauthenticate: false });
    await choose('remove');
    await press('Remover');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Recusado.');
  });

  it('each change has its own confirmation; a deletion says there is no undo', async () => {
    const said = [
      ['block', 'Bloquear «davi»?', 'o bloqueio não tem prazo', 'Bloquear', 'danger'],
      ['unblock', 'Desbloquear «davi»?', 'encontra a biblioteca como estava', 'Desbloquear', 'solid'],
      ['delete', 'Excluir a conta «davi»?', 'Não há como desfazer', 'Excluir conta', 'danger'],
    ] as const;
    for (const [change, title, consequence, confirm, tone] of said) {
      const action = await show({ changes: [change] });
      await choose(change);
      expect(dialog().querySelector('h2')?.textContent).toBe(title);
      expect(dialog().textContent).toContain(consequence);
      expect([...dialog().querySelectorAll('button')].at(-1)?.dataset.variant).toBe(tone);
      expect(action).not.toHaveBeenCalled();
      await press(confirm);
      expect(action.mock.calls[0]![1].get('change')).toBe(change);
    }
  });

  const BLOCK = {
    kind: 'limit',
    count: 20,
    events: [
      { at: '2026-12-03T09:00:00Z', limit: 'storage' },
      { at: '2026-12-03T09:05:00Z', limit: null },
    ],
    startedAt: '2026-12-03T09:05:00Z',
    endsAt: '2026-12-04T09:05:00Z',
  };
  const showBlock = async (now: string, language: AccountActionsProps['language'] = 'pt-BR') => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
    try {
      const action = await show({ changes: ['unblock', 'delete'], automaticBlock: BLOCK, language });
      await choose('view');
      return action;
    } finally {
      clock.mockRestore();
    }
  };

  it('"Ver bloqueio" comes first and shows the reason, the times and the time left (Story 9.8)', async () => {
    const action = await showBlock('2026-12-03T20:35:30Z');
    expect(items()).toEqual(['Ver bloqueio', 'Desbloquear', 'Excluir conta']);
    expect(dialog().querySelector('h2')?.textContent).toBe('Bloqueio de «davi»');
    expect(dialog().textContent).toContain('A conta tentou passar dos limites 20 vezes.');
    expect(dialog().textContent).toContain('12 h 30 min');
    expect([...dialog().querySelectorAll('time')].map((time) => time.getAttribute('datetime'))).toEqual([
      BLOCK.startedAt, BLOCK.endsAt, ...BLOCK.events.map((event) => event.at),
    ]);
    expect([...dialog().querySelectorAll('li')].map((event) => event.textContent?.includes('armazenamento'))).toEqual([true, false]);
    expect([...dialog().querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Fechar', 'Desbloquear', 'Manter bloqueada']);
    await press('Fechar');
    expect(dialog().hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(opener());
    expect(action).not.toHaveBeenCalled();
  });

  it('its dialog lifts or keeps the block, stays when the row changes, and says when the time is over', async () => {
    for (const [label, change] of [['Desbloquear', 'unblock'], ['Manter bloqueada', 'keep']] as const) {
      const action = await showBlock('2026-12-04T09:05:00Z');
      expect(dialog().textContent).toContain('O prazo acabou');
      // Read again: no longer blocked.
      await show({ changes: ['add'], automaticBlock: null, action });
      expect(items()).toEqual(['Adicionar à lista de permissão']);
      expect(dialog().hasAttribute('open')).toBe(true);
      await press(label);
      expect(dialog().hasAttribute('open')).toBe(false);
      expect([...action.mock.calls.at(-1)![1].entries()]).toEqual([['id', ID], ['change', change], ['path', '/administration/accounts?page=2']]);
      await act(async () => root.unmount());
      root = createRoot(host);
    }
  });

  it('a refusal to keep is an alert in the row, and English has its own words', async () => {
    await show({ changes: ['unblock'], automaticBlock: BLOCK }, { error: 'Recusado.', reauthenticate: false });
    await choose('view');
    await press('Manter bloqueada');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Recusado.');
    await act(async () => root.unmount());
    root = createRoot(host);
    await showBlock('2026-12-03T20:35:30Z', 'en');
    expect([...dialog().querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Close', 'Unblock', 'Keep blocked']);
    expect(dialog().textContent).not.toMatch(/Bloque|limites/);
  });

  it('without an action there is no pill; a menu opens in the order given and closes on Esc, a press or focus outside', async () => {
    await show({ changes: [] });
    expect(opener()).toBeNull();
    await show();
    expect(items()).toEqual(['Adicionar à lista de permissão', 'Bloquear', 'Excluir conta']);
    expect(panel().hidden).toBe(true);
    const ways = [
      () => {
        opener().focus();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      },
      () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })),
      () => document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true })),
    ];
    for (const close of ways) {
      await act(async () => opener().click());
      expect(opener().getAttribute('aria-expanded')).toBe('true');
      expect(panel().hidden).toBe(false);
      await act(async () => close());
      expect(panel().hidden).toBe(true);
    }
  });

  it('choosing closes the menu, and the dialog gives focus back to the pill', async () => {
    await show();
    await choose('block');
    expect(panel().hidden).toBe(true);
    await press('Cancelar');
    expect(document.activeElement).toBe(opener());
  });

  it('an open dialog stays when the list is read again and the row has no action left', async () => {
    const action = await show();
    await choose('delete');
    await show({ changes: [], action });
    expect(opener()).toBeNull();
    expect(dialog().hasAttribute('open')).toBe(true);
    await press('Excluir conta');
    expect(action.mock.calls[0]![1].get('change')).toBe('delete');
  });

  it('a deletion that needs a fresh sign-in offers "Entrar de novo" with the list address', async () => {
    await show({}, { error: 'Faz mais de 10 minutos.', reauthenticate: true });
    await choose('delete');
    await press('Excluir conta');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Faz mais de 10 minutos.');
    const form = host.querySelector('form')!;
    expect(form.textContent).toBe('Entrar de novo');
    await act(async () => form.requestSubmit());
    expect(again.mock.calls[0]![0].get('path')).toBe('/administration/accounts?page=2');
  });

  it('the menu is in the top layer beside its button, above without room below, follows a scroll, and is hidden on closing', async () => {
    const proto = HTMLElement.prototype as Partial<Pick<HTMLElement, 'showPopover' | 'hidePopover'>>;
    const { showPopover, hidePopover } = proto;
    const shown = vi.fn();
    const hidden = vi.fn();
    proto.showPopover = shown;
    proto.hidePopover = hidden;
    const viewport = document.documentElement;
    Object.defineProperty(viewport, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(viewport, 'clientHeight', { value: 600, configurable: true });
    let top = 100;
    const rects = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
      return this.hasAttribute('popover') ? new DOMRect(0, 0, 200, 150) : new DOMRect(600, top, 100, 40);
    });
    try {
      await show();
      await act(async () => opener().click());
      expect(shown.mock.contexts).toEqual([panel()]);
      const at = () => [panel().style.left, panel().style.top];
      // Right edges together (700 - 200), 8px under the button (100 + 40 + 8).
      expect(at()).toEqual(['500px', '148px']);
      top = 200;
      await act(async () => host.dispatchEvent(new Event('scroll')));
      expect(at()).toEqual(['500px', '248px']);
      // 540 + 150 does not fit in 600: above the button (500 - 8 - 150).
      top = 500;
      await act(async () => host.dispatchEvent(new Event('scroll')));
      expect(at()).toEqual(['500px', '342px']);
      expect(hidden).not.toHaveBeenCalled();
      await act(async () => opener().click());
      expect(hidden.mock.contexts).toEqual([panel()]);
      expect(panel().hidden).toBe(true);
      top = 100;
      await act(async () => host.dispatchEvent(new Event('scroll')));
      expect(at()).toEqual(['500px', '342px']);
      // Opened again where there is no room below, it starts above.
      top = 500;
      await act(async () => opener().click());
      expect(at()).toEqual(['500px', '342px']);
    } finally {
      rects.mockRestore();
      Reflect.deleteProperty(viewport, 'clientWidth');
      Reflect.deleteProperty(viewport, 'clientHeight');
      for (const [name, was] of [['showPopover', showPopover], ['hidePopover', hidePopover]] as const) {
        if (was === undefined) {
          Reflect.deleteProperty(proto, name);
        } else {
          Object.assign(proto, { [name]: was });
        }
      }
    }
  });
});
