import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Story 10.2: the ways out of an account on an older version of the terms, and the toasts of its Account page. */
const signOut = vi.hoisted(() => vi.fn(async () => undefined));
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('@/app/sign-in/actions', () => ({ signOutAction: signOut }));
vi.mock('@/app/accept-terms/actions', () => ({ acceptTermsAction: async () => undefined }));
vi.mock('@/server/accounts', () => ({ currentAccount: async () => ({ ok: true, data: { termsAccepted: false } }) }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) =>
      name === '__Host-gmshield-session' ? { name, value: 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.9999999999' } : undefined,
    set: () => undefined,
  }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/account',
  useRouter: () => router,
}));

const { default: AcceptTermsPage } = await import('@/app/accept-terms/page');
const { AccountOnly } = await import('@/components/AccountOnly');
const { FLASH_COOKIE, flashValue } = await import('@/flash-cookie');

/** jsdom keeps no `Secure` cookie on its http page. */
let cookies: Record<string, string> = {};
beforeEach(() => {
  cookies = {};
  signOut.mockClear();
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join('; '),
    // The one write is the provider's, which clears what it read.
    set: (line: string) => {
      delete cookies[line.split('=')[0]!];
    },
  });
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(document, 'cookie');
});

async function clickSair() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
  });
}

describe('the ways out of an account on an older version of the terms (Story 10.2)', () => {
  it('"Sair" on the acceptance page signs out', async () => {
    render(await AcceptTermsPage());
    await clickSair();
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('"Sair" on its Account page signs out', async () => {
    render(<AccountOnly language="pt-BR">conta</AccountOnly>);
    await clickSair();
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('its Account page shows what an action left in the flash cookie', () => {
    cookies[FLASH_COOKIE] = encodeURIComponent(flashValue({ status: 'success', message: 'Senha alterada.' }));
    render(<AccountOnly language="pt-BR">conta</AccountOnly>);
    expect(within(screen.getByRole('region', { name: 'Avisos' })).getByRole('status').textContent).toBe('Pronto. Senha alterada.');
  });
});
