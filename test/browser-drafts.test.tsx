import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** F19: the GM's unsent drafts, composer modes and unsaved save cards leave the browser once nobody is signed in. */
const storedAtSignOut = vi.hoisted(() => ({ keys: null as string[] | null }));
const signOut = vi.hoisted(() =>
  vi.fn(async () => {
    storedAtSignOut.keys = Object.keys(globalThis.localStorage);
  }),
);
vi.mock('@/app/sign-in/actions', () => ({ signOutAction: signOut, passwordSignInAction: async () => undefined }));
/** Whether this browser sends a session cookie. */
const session = vi.hoisted(() => ({ cookie: false }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) =>
      session.cookie && name === '__Host-gmshield-session' ? { name, value: 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.9999999999' } : undefined,
    set: () => undefined,
  }),
}));
/** The account read fails as when the backend is down. */
vi.mock('@/server/accounts', () => ({
  currentAccount: async () => ({ ok: false, problem: { status: 503, category: 'server', code: 'server.unavailable', params: {} } }),
  signUpOpen: async () => false,
}));

const { BROWSER_DRAFT_PREFIXES, DRAFT_PREFIX, MODE_PREFIX, SAVE_PREFIX, clearBrowserDrafts } = await import('@/client/browser-drafts');
const { SignOutForm } = await import('@/components/SignOutForm');
const { ClearBrowserDrafts } = await import('@/components/ClearBrowserDrafts');
const { AccountOnly } = await import('@/components/AccountOnly');
const { default: SignInPage } = await import('@/app/sign-in/page');

const CAMPAIGN = '0190a0b0-0000-7000-8000-000000000002';
const OTHER_CAMPAIGN = '0190a0b0-0000-7000-8000-000000000003';
const CONVERSATION = '0190a0b0-0000-7000-8000-000000000c01';
const TURN = '0190a0b0-0000-7000-8000-000000000d01';
const OTHER_TURN = '0190a0b0-0000-7000-8000-000000000d02';

/** What stays: a pending roll, a key of another site part, and look-alikes that do not start with a prefix. */
const KEPT: Readonly<Record<string, string>> = {
  [`gmshield:rolls:0190a0b0-0000-7000-8000-0000000000a1:0190a0b0-0000-7000-8000-000000000a01`]: '[{"key":"r1"}]',
  'gmshield:theme': 'dark',
  'other:gmshield:draft:x': 'kept',
  'gmshield:drafts': 'kept',
};

/** A draft, a mode and a save card for two campaigns. */
function storeDrafts(): void {
  localStorage.setItem(`${DRAFT_PREFIX}${CAMPAIGN}:new:questions`, 'Quanto dano causa Fire Bolt?');
  localStorage.setItem(`${DRAFT_PREFIX}${OTHER_CAMPAIGN}:${CONVERSATION}`, 'Outra pergunta');
  localStorage.setItem(`${MODE_PREFIX}${CAMPAIGN}:new:questions`, 'draft');
  localStorage.setItem(`${MODE_PREFIX}${OTHER_CAMPAIGN}:${CONVERSATION}`, 'question');
  localStorage.setItem(`${SAVE_PREFIX}${TURN}`, JSON.stringify({ name: 'Cripta', recordType: 'encounter', content: '## Cripta' }));
  localStorage.setItem(`${SAVE_PREFIX}${OTHER_TURN}`, JSON.stringify({ name: 'Lobo', recordType: 'creature', content: '## Lobo' }));
  for (const [key, value] of Object.entries(KEPT)) {
    localStorage.setItem(key, value);
  }
}

function expectOnlyKeptLeft(keys: readonly string[] = Object.keys(localStorage)): void {
  expect([...keys].sort()).toEqual(Object.keys(KEPT).sort());
  for (const [key, value] of Object.entries(KEPT)) {
    expect(localStorage.getItem(key)).toBe(value);
  }
}

beforeEach(() => {
  localStorage.clear();
  signOut.mockClear();
  storedAtSignOut.keys = null;
  session.cookie = false;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('clearBrowserDrafts (F19)', () => {
  it('removes the three prefixes and only them', () => {
    storeDrafts();
    clearBrowserDrafts();
    expectOnlyKeptLeft();
  });

  it('removes the drafts and the guide under way, never the rolls\' nor the finished guides', () => {
    expect(BROWSER_DRAFT_PREFIXES).toEqual(['gmshield:draft:', 'gmshield:mode:', 'gmshield:save:', 'gmshield:guide:active']);
    expect(BROWSER_DRAFT_PREFIXES.some((prefix) => 'gmshield:guide:done'.startsWith(prefix))).toBe(false);
    expect(BROWSER_DRAFT_PREFIXES.some((prefix) => 'gmshield:rolls:'.startsWith(prefix))).toBe(false);
  });

  it('does nothing on an empty storage', () => {
    expect(() => clearBrowserDrafts()).not.toThrow();
    expect(localStorage.length).toBe(0);
  });

  it('never throws when storage cannot be reached', () => {
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(() => clearBrowserDrafts()).not.toThrow();
  });

  it('never throws when storage cannot be read', () => {
    storeDrafts();
    vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(() => clearBrowserDrafts()).not.toThrow();
  });

  it('a key that will not go keeps neither the others nor the caller', () => {
    storeDrafts();
    const stuck = `${DRAFT_PREFIX}${CAMPAIGN}:new:questions`;
    const remove = Storage.prototype.removeItem;
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key: string) {
      if (key === stuck) {
        throw new DOMException('denied', 'SecurityError');
      }
      remove.call(this, key);
    });
    expect(() => clearBrowserDrafts()).not.toThrow();
    expectOnlyKeptLeft(Object.keys(localStorage).filter((key) => key !== stuck));
    expect(localStorage.getItem(stuck)).toBe('Quanto dano causa Fire Bolt?');
  });

  it('ignores a key that went while it runs', () => {
    storeDrafts();
    const remove = Storage.prototype.removeItem;
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key: string) {
      // Another tab got there first: the key is already gone.
      remove.call(this, `${MODE_PREFIX}${CAMPAIGN}:new:questions`);
      remove.call(this, key);
    });
    expect(() => clearBrowserDrafts()).not.toThrow();
    expectOnlyKeptLeft();
  });
});

describe('"Sair" (F19)', () => {
  async function clickSair() {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    });
  }

  it('removes the drafts, modes and save cards of every campaign before the sign-out leaves, and nothing else', async () => {
    storeDrafts();
    render(
      <SignOutForm>
        <button type="submit">Sair</button>
      </SignOutForm>,
    );
    await clickSair();
    expect(signOut).toHaveBeenCalledTimes(1);
    expectOnlyKeptLeft(storedAtSignOut.keys ?? []);
    expectOnlyKeptLeft();
  });

  it('on the Account page of an account that has not accepted the terms', async () => {
    storeDrafts();
    render(<AccountOnly language="pt-BR">conta</AccountOnly>);
    await clickSair();
    expect(signOut).toHaveBeenCalledTimes(1);
    expectOnlyKeptLeft(storedAtSignOut.keys ?? []);
  });

  it('still signs out when storage cannot be reached', async () => {
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    signOut.mockImplementationOnce(async () => undefined);
    render(
      <SignOutForm className="out">
        <button type="submit">Sair</button>
      </SignOutForm>,
    );
    expect(screen.getByRole('button', { name: 'Sair' }).closest('form')?.className).toBe('out');
    await clickSair();
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});

describe('the sign-in screen (F19)', () => {
  it('removes what a GM left unsent once it shows, and nothing else', async () => {
    storeDrafts();
    await act(async () => {
      render(await SignInPage());
    });
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expectOnlyKeptLeft();
  });

  it('keeps them when a session cookie is there but the account could not be read (the backend down)', async () => {
    storeDrafts();
    session.cookie = true;
    await act(async () => {
      render(await SignInPage());
    });
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(localStorage.getItem(`${DRAFT_PREFIX}${CAMPAIGN}:new:questions`)).toBe('Quanto dano causa Fire Bolt?');
    expect(localStorage.getItem(`${SAVE_PREFIX}${TURN}`)).not.toBeNull();
  });

  it('shows as before when storage cannot be reached', async () => {
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(() => render(<ClearBrowserDrafts />)).not.toThrow();
  });
});
