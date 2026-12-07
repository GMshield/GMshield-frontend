import { cleanup, render, within } from '@testing-library/react';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let cookieJar: Record<string, string> = {};
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-gmshield-path': '/' }),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
  }),
}));

/** The props of every `next/link` rendered; it renders as a plain link. */
const linkProps = vi.hoisted((): { href?: unknown; prefetch?: unknown }[] => []);
vi.mock('next/link', () => ({
  default: ({ prefetch, ...rest }: ComponentProps<'a'> & { prefetch?: unknown }) => {
    linkProps.push({ href: rest.href, prefetch });
    return <a {...rest} />;
  },
}));

const { default: LandingPage } = await import('@/app/page');
const { SIGN_IN_NOTICES } = await import('@/app/sign-in/notice');
const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;
const { captureOutput } = await import('./support/capture');
const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const problem = (status: number, code: string, params: Record<string, unknown> = {}) => ({
  status,
  body: { status, category: code.split('.')[0], code, params },
});

type Reply = { status: number; body: unknown };
type Call = { request: string; token: unknown };
let backend: Server | null = null;

async function stopBackend(): Promise<void> {
  const server = backend;
  backend = null;
  server?.closeAllConnections();
  await new Promise<void>((resolve) => (server === null ? resolve() : server.close(() => resolve())));
}

/** A backend that answers `GET /api/v1/me`, if told how, and records every call. */
async function startBackend(me?: Reply): Promise<Call[]> {
  await stopBackend();
  const calls: Call[] = [];
  const server = createServer((request, response) => {
    calls.push({ request: `${request.method} ${request.url}`, token: request.headers['x-session-token'] });
    const reply = me !== undefined && request.url === '/api/v1/me' ? me : problem(404, 'request.not_found');
    response.writeHead(reply.status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  backend = server;
  vi.stubEnv('GMSHIELD_BACKEND_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  return calls;
}

function signedIn(): void {
  cookieJar['__Host-gmshield-session'] = `${SESSION}.9999999999`;
}

async function redirectOf(query?: Record<string, string | string[]>): Promise<string> {
  try {
    await LandingPage({ searchParams: Promise.resolve(query ?? {}) });
  } catch (error) {
    const digest = String((error as { digest?: unknown }).digest);
    expect(digest).toMatch(/^NEXT_REDIRECT;/);
    return digest.split(';')[2] ?? '';
  }
  expect.unreachable('the page redirects');
  return '';
}

/** The links of a list or a block, in order, as [text, address]. */
function linksOf(element: Element | null): [string, string | null][] {
  return [...(element?.querySelectorAll('a') ?? [])].map((link) => [link.textContent ?? '', link.getAttribute('href')]);
}

beforeEach(() => {
  cookieJar = {};
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', 'configured-service-credential-0123456789');
});

afterEach(async () => {
  cleanup();
  await stopBackend();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** What a signed-out visitor sees: the two ways in, "Começar" to the sign-up, and no notice. */
function expectSignedOut(view: ReturnType<typeof render>): void {
  expect(view.getByRole('link', { name: ptBR.landing.nav.signIn }).getAttribute('href')).toBe('/sign-in');
  expect(view.getByRole('link', { name: ptBR.landing.nav.signUp }).getAttribute('href')).toBe('/sign-up');
  expect(view.getByRole('link', { name: ptBR.landing.hero.start }).getAttribute('href')).toBe('/sign-up');
  expect(view.queryByRole('link', { name: ptBR.landing.nav.open })).toBeNull();
  expect(view.queryByRole('status')).toBeNull();
  expect(view.queryByRole('alert')).toBeNull();
}

describe('the landing page (/, Story 10.1)', () => {
  it('a visitor, in both languages: the navigation, the sections and the footer, with no backend call', async () => {
    const calls = await startBackend();
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      cookieJar = { '__Host-gmshield-lang': language };
      const view = render(await LandingPage());
      const text = messages.landing;

      const nav = view.getByRole('navigation', { name: text.nav.label });
      const five = [
        [text.nav.home, '#top'],
        [text.nav.campaigns, '/campaigns'],
        [text.nav.how, '#how-it-works'],
        [text.nav.contact, '#contact'],
        [text.nav.about, '#about'],
      ];
      // The list is there twice (in the pill, and under it on a phone); CSS shows one of them.
      expect(linksOf(nav.querySelector('[data-place="pill"]'))).toEqual(five);
      expect(linksOf(nav.querySelector('[data-place="below"]'))).toEqual(five);
      const ways = [...nav.querySelectorAll('a[data-variant]')].map((link) => [link.textContent, link.getAttribute('href'), link.getAttribute('data-variant')]);
      expect(ways).toEqual([
        [text.nav.signIn, '/sign-in', 'default'],
        [text.nav.signUp, '/sign-up', 'solid'],
      ]);
      expect(view.container.querySelectorAll('[data-variant="solid"]')).toHaveLength(1);

      expect(view.getByRole('heading', { level: 1 }).textContent).toBe(text.hero.title);
      expect(view.getByText(text.hero.tagline)).toBeTruthy();
      expect(view.getByRole('link', { name: text.hero.start }).getAttribute('href')).toBe('/sign-up');
      expect(view.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
        text.intro.title, text.how.title, text.about.title, text.contact.title,
      ]);
      expect(view.getByRole('link', { name: text.intro.how }).getAttribute('href')).toBe('#how-it-works');
      const steps = within(view.getByRole('region', { name: text.how.title })).getAllByRole('listitem');
      expect(steps.map((step) => step.textContent)).toEqual([
        `1${text.how.upload.title}${text.how.upload.text}`,
        `2${text.how.campaign.title}${text.how.campaign.text}`,
        `3${text.how.ask.title}${text.how.ask.text}`,
      ]);
      expect(view.getByText(text.about.text)).toBeTruthy();

      const footer = view.getByRole('contentinfo');
      expect(linksOf(footer)).toEqual([
        [text.footer.terms, '/terms'],
        [text.footer.privacy, '/privacy'],
        [text.footer.contact, '#contact'],
      ]);
      // The language choice is in the footer; there is no theme to choose, as the page is the same in all three.
      const pressed = within(footer).getAllByRole('button').map((button) => [button.getAttribute('name'), button.getAttribute('value'), button.getAttribute('aria-pressed')]);
      expect(pressed).toEqual([
        ['language', 'pt-BR', String(language === 'pt-BR')],
        ['language', 'en', String(language === 'en')],
      ]);
      expect(view.getAllByRole('button')).toHaveLength(2);

      // Every link to a part of the page has its part.
      for (const link of view.container.querySelectorAll('a[href^="#"]')) {
        expect(view.container.querySelectorAll(`[id="${link.getAttribute('href')?.slice(1)}"]`), link.outerHTML).toHaveLength(1);
      }
      cleanup();
    }
    expect(calls).toEqual([]);
  });

  it('the contact address is the configured one, and the default without it', async () => {
    vi.stubEnv('GMSHIELD_BACKEND_URL', 'http://backend.invalid:8080');
    const address = async () => {
      const view = render(await LandingPage());
      const region = view.getByRole('region', { name: ptBR.landing.contact.title });
      const said = { text: region.querySelector('p')?.textContent, links: linksOf(region) };
      cleanup();
      return said;
    };
    expect(await address()).toEqual({
      text: 'Dúvidas, problemas ou sugestões? Escreva para resenhasecretarpg@gmail.com.',
      links: [['resenhasecretarpg@gmail.com', 'mailto:resenhasecretarpg@gmail.com']],
    });
    vi.stubEnv('GMSHIELD_CONTACT_EMAIL', 'ajuda@example.org');
    expect((await address()).links).toEqual([['ajuda@example.org', 'mailto:ajuda@example.org']]);
  });

  it('the backend down: the page still shows, with or without a session cookie', async () => {
    captureOutput();
    await startBackend();
    // Nothing listens at its address any more.
    await stopBackend();
    expectSignedOut(render(await LandingPage()));
    cleanup();
    signedIn();
    expectSignedOut(render(await LandingPage()));
  });

  it('signed in: "Abrir o GMshield" in place of the two ways in, and "Começar", both to /questions', async () => {
    const calls = await startBackend({ status: 200, body: { username: 'Mestre_Ana' } });
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      cookieJar = { '__Host-gmshield-lang': language };
      signedIn();
      const view = render(await LandingPage());
      const open = view.getByRole('link', { name: messages.landing.nav.open });
      expect(open.getAttribute('href')).toBe('/questions');
      expect(open.dataset.variant).toBe('solid');
      expect(view.getByRole('link', { name: messages.landing.hero.start }).getAttribute('href')).toBe('/questions');
      expect(view.container.querySelector('a[href="/sign-in"], a[href="/sign-up"]')).toBeNull();
      cleanup();
    }
    expect(calls).toEqual(Array(2).fill({ request: 'GET /api/v1/me', token: SESSION }));
  });

  it('an ended session, a failed call and a rate refusal: the page as signed out, with nothing said', async () => {
    captureOutput();
    for (const reply of [
      problem(401, 'session.required'),
      problem(500, 'integrity.failed'),
      problem(403, 'request.account_blocked'),
      problem(429, 'limit.request_rate', { retryAfterSeconds: 7 }),
    ]) {
      const calls = await startBackend(reply);
      signedIn();
      expectSignedOut(render(await LandingPage()));
      expect(calls, reply.body.code).toHaveLength(1);
      cleanup();
    }
  });

  it('F19: with no session cookie, the drafts, modes and save cards left in the browser go; the rolls stay', async () => {
    await startBackend();
    localStorage.clear();
    localStorage.setItem('gmshield:draft:c1:new:questions', 'Pergunta');
    localStorage.setItem('gmshield:mode:c1:new:questions', 'draft');
    localStorage.setItem('gmshield:save:t1', '{}');
    localStorage.setItem('gmshield:rolls:a1:s1', '[]');
    expectSignedOut(render(await LandingPage()));
    expect(Object.keys(localStorage)).toEqual(['gmshield:rolls:a1:s1']);
    localStorage.clear();
  });

  it('F19: with a session cookie, the drafts stay, whether the account was read or the backend failed', async () => {
    captureOutput();
    for (const reply of [{ status: 200, body: { username: 'Mestre_Ana' } }, problem(500, 'server.unexpected')]) {
      await startBackend(reply);
      localStorage.clear();
      localStorage.setItem('gmshield:draft:c1:new:questions', 'Pergunta');
      signedIn();
      render(await LandingPage());
      expect(localStorage.getItem('gmshield:draft:c1:new:questions'), String(reply.status)).toBe('Pergunta');
      cleanup();
    }
    localStorage.clear();
  });

  it('prefetches no page, signed out or signed in', async () => {
    await startBackend({ status: 200, body: { username: 'Mestre_Ana' } });
    for (const [session, paths] of [
      [false, ['/campaigns', '/sign-in', '/sign-up', '/terms', '/privacy']],
      [true, ['/campaigns', '/questions', '/terms', '/privacy']],
    ] as const) {
      if (session) {
        signedIn();
      }
      linkProps.length = 0;
      render(await LandingPage());
      expect(linkProps.map((props) => props.href)).toEqual(expect.arrayContaining([...paths]));
      expect(linkProps.filter((props) => props.prefetch !== false).map((props) => props.href)).toEqual([]);
      cleanup();
    }
  });

  it('a session due for renewal: renewed, then / again', async () => {
    await startBackend(problem(401, 'session.renewal_required'));
    signedIn();
    expect(await redirectOf()).toBe('/session/renew?next=%2F');
  });

  it('an old notice link goes to /sign-in with the same query, signed in or not, before any backend call', async () => {
    const calls = await startBackend({ status: 200, body: { username: 'Mestre_Ana' } });
    for (const cookie of [false, true]) {
      if (cookie) {
        signedIn();
      }
      for (const code of SIGN_IN_NOTICES) {
        expect(await redirectOf({ signIn: code })).toBe(`/sign-in?signIn=${code}`);
      }
      expect(await redirectOf({ notice: 'email_changed' })).toBe('/sign-in?notice=email_changed');
      expect(await redirectOf({ signIn: 'limit.request_rate', wait: '7' })).toBe('/sign-in?signIn=limit.request_rate&wait=7');
      const until = '2026-12-03T10:00:00Z';
      expect(await redirectOf({ signIn: 'request.account_blocked', until })).toBe(
        `/sign-in?signIn=request.account_blocked&until=${encodeURIComponent(until)}`,
      );
      // Anything else is carried along escaped, always to /sign-in, which ignores what it does not know.
      expect(await redirectOf({ signIn: ['a&b', '//evil.example'] })).toBe('/sign-in?signIn=a%26b&signIn=%2F%2Fevil.example');
    }
    expect(calls).toEqual([]);
    cookieJar = {};
    const other = render(await LandingPage({ searchParams: Promise.resolve({ utm: 'x' }) }));
    expect(other.getByRole('heading', { level: 1 })).toBeTruthy();
  });
});
