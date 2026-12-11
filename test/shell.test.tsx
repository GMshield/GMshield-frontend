import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { installDialogStandIn } from './support/dialog';

let pathname = '/questions';
const refresh = vi.fn();
const push = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ refresh, push }),
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

/** F19: what `localStorage` held when the sign-out action ran. */
const storedAtSignOut = vi.hoisted(() => ({ keys: null as string[] | null }));
const signOut = vi.hoisted(() =>
  vi.fn(async () => {
    storedAtSignOut.keys = Object.keys(globalThis.localStorage);
  }),
);
vi.mock('@/app/sign-in/actions', () => ({ signOutAction: signOut }));

// Story 1.14: the browser upload module, reduced to what the shell hands it.
type StartUpload = (file: File, options: { metadata?: Record<string, string> }) => { done: Promise<never>; abort: () => Promise<void> };
const startUpload = vi.fn<StartUpload>(() => ({ done: new Promise<never>(() => undefined), abort: async () => undefined }));
vi.mock('@/client/upload', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/client/upload')>()), startUpload }));

const { Shell } = await import('@/components/Shell');
const { CHAT_ENTRIES, CONVERSATION_STARTED, LIBRARY_ENTRIES } = await import('@/components/shell-entries');
const { ShellPanel } = await import('@/components/ShellPanel');
const { useOptionalScopePopover } = await import('@/components/ScopePopoverContext');
const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;

type Language = 'pt-BR' | 'en';
const CURRENT = { system: 'Untitled system', campaign: 'First campaign' };
const COOKIE_CLOSED = '__Host-gmshield-sidebar=closed; Path=/; Max-Age=31536000; Secure; SameSite=Lax';
const COOKIE_OPEN = '__Host-gmshield-sidebar=open; Path=/; Max-Age=31536000; Secure; SameSite=Lax';

let mediaListeners: (() => void)[] = [];
let currentWidth = 1440;

/** The width the page is at: CSS decides the layout, the sidebar asks only whether it is 1280px or more. */
function atWidth(width: number): void {
  currentWidth = width;
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === '(min-width: 1280px)' ? currentWidth >= 1280 : false;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => mediaListeners.push(listener),
    removeEventListener: (_type: string, listener: () => void) => {
      mediaListeners = mediaListeners.filter((other) => other !== listener);
    },
  }));
}

/** The window is resized: the media queries' listeners hear of it. */
function resizeTo(width: number): void {
  currentWidth = width;
  act(() => {
    for (const listener of [...mediaListeners]) {
      listener();
    }
  });
}

function shell(options: {
  language?: Language;
  sidebar?: 'open' | 'closed';
  current?: typeof CURRENT | null;
  administrator?: boolean;
  administrationNeedsGoogle?: boolean;
  recents?: Parameters<typeof Shell>[0]['recents'];
  children?: ReactNode;
} = {}) {
  const language = options.language ?? 'pt-BR';
  return (
    <Shell
      preferences={{ theme: 'dark', language }}
      username="Mestre_Ana"
      administrator={options.administrator}
      administrationNeedsGoogle={options.administrationNeedsGoogle}
      current={options.current === undefined ? CURRENT : options.current}
      recents={options.recents}
      sidebar={options.sidebar ?? 'open'}
    >
      {options.children ?? <h1>Página</h1>}
    </Shell>
  );
}

let cookieLines: string[] = [];

beforeEach(() => {
  mediaListeners = [];
  pathname = '/questions';
  cookieLines = [];
  vi.spyOn(document, 'cookie', 'set').mockImplementation((line: string) => {
    cookieLines.push(line);
  });
  atWidth(1440);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const area = () => screen.getByTestId('sidebar').parentElement!;
/** The profile menu's panel, open or not. */
const profileMenu = () => document.getElementById(screen.getByRole('button', { name: /Mestre_Ana/ }).getAttribute('aria-controls')!)!;

describe('the signed-in shell (Story 1.11)', () => {
  beforeAll(installDialogStandIn);

  // Chat sidebar (2026-12-10): the sidebar holds the conversations alone.
  it('lists the logo, "Nova conversa", the chat types in order (Consultas, then the creation assistants under "Criação") and the chosen type\'s recent conversations; nothing else', () => {
    const recents = {
      questions: { items: [{ id: 'c-2', name: 'Viagens pelo deserto' }, { id: 'c-1', name: 'Descanso dos personagens' }], total: 2 },
      rules: { items: [{ id: 'r-1', name: 'Fabricar itens' }], total: 1 },
    };
    const { container } = render(shell({ recents }));
    const sidebar = screen.getByTestId('sidebar');
    const nav = within(sidebar).getByRole('navigation', { name: ptBR.shell.chatTypes });
    const links = within(nav).getAllByRole('link');
    // The creation assistants show their short name under the heading "Criação" and are spoken by their full one.
    expect(links.map((link) => link.textContent)).toEqual(['Nova conversa', 'Consultas', 'Regras', 'Histórias', 'Personagens', 'Monstros', 'Encontros']);
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      null,
      null,
      'Criação de Regras',
      'Criação de Histórias',
      'Criação de Personagens',
      'Criação de Monstros',
      'Criação de Encontros',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/questions/new', ...CHAT_ENTRIES.map((entry) => entry.href)]);
    expect(CHAT_ENTRIES.map((entry) => entry.href)).toEqual(['/questions', '/rules', '/stories', '/character-creation', '/monsters', '/encounters']);
    const creation = within(nav).getByRole('list', { name: ptBR.shell.creation });
    expect(within(nav).getByRole('heading', { name: 'Criação' })).toBeTruthy();
    expect(within(creation).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/rules', '/stories', '/character-creation', '/monsters', '/encounters']);
    expect(within(creation).queryByRole('link', { name: 'Consultas' })).toBeNull();
    // On Consultas: its entry is the current page and the chosen type, and "Recentes" lists its conversations alone.
    expect(links.filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.textContent)).toEqual(['Consultas']);
    expect(links.filter((link) => link.hasAttribute('data-chosen')).map((link) => link.textContent)).toEqual(['Consultas']);
    const recent = within(sidebar).getByRole('region', { name: `${ptBR.shell.recent} · Consultas` });
    const chats = within(recent).getAllByRole('link');
    expect(chats.map((link) => link.textContent)).toEqual(['Viagens pelo deserto', 'Descanso dos personagens']);
    expect(chats.map((link) => link.getAttribute('href'))).toEqual(['/questions/c-2', '/questions/c-1']);
    // All of them are listed: no "Ver todas".
    expect(within(recent).queryByRole('link', { name: /Ver todas/ })).toBeNull();
    expect(nav.compareDocumentPosition(recent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The logo and name come first. Usability pass: the logo is a link to the conversation, the home screen.
    const logo = within(sidebar).getByRole('link', { name: ptBR.shell.home });
    expect(logo.getAttribute('href')).toBe('/questions');
    expect(logo.textContent).toBe('GMshield');
    expect(logo.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // What left it: the library's pages, the upload, the files in progress and the campaign switcher.
    for (const name of ['Minhas Mesas', 'Sistemas', 'Meus Arquivos']) {
      expect(within(sidebar).queryByRole('link', { name })).toBeNull();
    }
    // "Personagens" in the sidebar is the creation assistant, never the library's page of characters.
    for (const href of ['/campaigns', '/systems', '/characters', '/files']) {
      expect(sidebar.querySelector(`a[href="${href}"]`)).toBeNull();
    }
    expect(within(sidebar).queryByRole('button', { name: 'Adicionar Arquivo' })).toBeNull();
    expect(within(sidebar).queryByText('First campaign')).toBeNull();
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('"Recentes" follows the chosen chat type, keeps it on a page that is no conversation, and links to the rest', () => {
    const many = Array.from({ length: 7 }, (_unused, index) => ({ id: `r-${index}`, name: `Regra ${index}` }));
    const recents = { questions: { items: [{ id: 'c-1', name: 'Descanso' }], total: 1 }, rules: { items: many, total: 12 } };
    pathname = '/rules/r-3';
    const view = render(shell({ recents }));
    const sidebar = screen.getByTestId('sidebar');
    const recent = () => within(sidebar).getByRole('region', { name: `${ptBR.shell.recent} · Regras` });
    // The opened conversation is the current page among them; its type's entry is too (a page below it).
    expect(within(recent()).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.textContent)).toEqual(['Regra 3']);
    expect(within(sidebar).getByRole('link', { name: 'Nova conversa' }).getAttribute('href')).toBe('/rules/new');
    // Five are listed of twelve: the rest are one press away.
    const all = within(recent()).getByRole('link', { name: ptBR.shell.allChats.replace('{count}', '12') });
    expect(all.getAttribute('href')).toBe('/rules/history');

    // A library page: no chat type is the current page, and the last one chosen stays chosen, with its conversations.
    pathname = '/systems';
    view.rerender(shell({ recents }));
    const entries = within(within(sidebar).getByRole('navigation', { name: ptBR.shell.chatTypes })).getAllByRole('link');
    expect(entries.filter((link) => link.getAttribute('aria-current') === 'page')).toEqual([]);
    expect(entries.filter((link) => link.hasAttribute('data-chosen')).map((link) => link.getAttribute('aria-label'))).toEqual(['Criação de Regras']);
    expect(within(recent()).getAllByRole('link')).toHaveLength(6);

    // A type with no conversation says so; without a campaign, that one is needed first.
    pathname = '/stories';
    view.rerender(shell({ recents }));
    const stories = within(sidebar).getByRole('region', { name: `${ptBR.shell.recent} · Histórias` });
    expect(stories.textContent).toContain(ptBR.shell.noRecent);
    expect(within(stories).queryAllByRole('link')).toEqual([]);
    view.rerender(shell({ current: null }));
    expect(within(sidebar).getByRole('region', { name: `${ptBR.shell.recent} · Histórias` }).textContent).toContain(ptBR.shell.noRecentCampaign);

    // Each of the newer assistants is a chat type as the others: its own "Nova conversa" and its own conversations.
    for (const [path, name, short, chat] of [
      ['/character-creation', 'Criação de Personagens', 'Personagens', 'Classe: caçador de relíquias'],
      ['/monsters', 'Criação de Monstros', 'Monstros', 'Guardião do pântano'],
      ['/encounters', 'Criação de Encontros', 'Encontros', 'Ponte estreita'],
    ] as const) {
      pathname = path;
      view.rerender(shell({ recents: { ...recents, [path.slice(1)]: { items: [{ id: 'x-1', name: chat }], total: 1 } } }));
      expect(within(sidebar).getByRole('link', { name: 'Nova conversa' }).getAttribute('href')).toBe(`${path}/new`);
      expect(within(sidebar).getByRole('link', { name }).getAttribute('aria-current')).toBe('page');
      const listed = within(within(sidebar).getByRole('region', { name: `${ptBR.shell.recent} · ${short}` })).getAllByRole('link');
      expect(listed.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([[chat, `${path}/x-1`]]);
    }
  });

  it('a conversation started on the page leads "Recentes" at once, until the server lists it', () => {
    const recents = { questions: { items: [{ id: 'c-1', name: 'Descanso' }], total: 1 } };
    const view = render(shell({ recents }));
    const names = () => within(within(screen.getByTestId('sidebar')).getByRole('region', { name: `${ptBR.shell.recent} · Consultas` })).getAllByRole('link').map((link) => link.textContent);
    act(() => {
      window.dispatchEvent(new CustomEvent(CONVERSATION_STARTED, { detail: { id: 'c-9', area: 'questions', name: 'Como funciona a iniciativa?' } }));
      // Another type's new conversation is not of this list; told twice, a conversation is listed once.
      window.dispatchEvent(new CustomEvent(CONVERSATION_STARTED, { detail: { id: 's-1', area: 'stories', name: 'O cerco' } }));
      window.dispatchEvent(new CustomEvent(CONVERSATION_STARTED, { detail: { id: 'c-9', area: 'questions', name: 'Como funciona a iniciativa?' } }));
    });
    expect(names()).toEqual(['Como funciona a iniciativa?', 'Descanso']);
    // The server's next list has it: it is listed once, in the server's order.
    view.rerender(shell({ recents: { questions: { items: [{ id: 'c-9', name: 'Iniciativa' }, { id: 'c-1', name: 'Descanso' }], total: 2 } } }));
    expect(names()).toEqual(['Iniciativa', 'Descanso']);
  });

  // Chat sidebar (2026-12-10): the library's pages are rows of the profile menu, and a row of chips on its four lists.
  it('on a library list, the other three lists are one press away; on any other page that row is absent', () => {
    pathname = '/systems';
    const view = render(shell());
    const row = within(screen.getByRole('main')).getByRole('navigation', { name: ptBR.shell.libraryNav });
    const links = within(row).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Minhas Mesas', 'Sistemas', 'Personagens', 'Meus Arquivos']);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(LIBRARY_ENTRIES.map((entry) => entry.href));
    expect(links.filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.textContent)).toEqual(['Sistemas']);
    // It comes before the page's own content.
    expect(row.compareDocumentPosition(screen.getByRole('heading', { name: 'Página' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const path of ['/systems/new', '/systems/0190a0b0-0000-7000-8000-000000000001', '/questions', '/account']) {
      pathname = path;
      view.rerender(shell());
      expect(within(screen.getByRole('main')).queryByRole('navigation', { name: ptBR.shell.libraryNav }), path).toBeNull();
    }
  });

  it('marks the current entry, and only it, on its page and every page below it (Story 3.1)', () => {
    // A library page's entry is a row of the profile menu (closed here, so hidden).
    const marked = () => [...profileMenu().querySelectorAll('a[aria-current="page"]')].map((link) => link.textContent);
    for (const path of ['/systems', '/systems/new', '/systems/0190a0b0-0000-7000-8000-000000000001', '/systems/0190a0b0-0000-7000-8000-000000000001/edit']) {
      pathname = path;
      const { unmount } = render(shell());
      expect(marked(), path).toEqual(['Sistemas']);
      expect(within(screen.getByTestId('sidebar')).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page'), path).toEqual([]);
      unmount();
    }
    // A path that only starts with the same letters is another page.
    pathname = '/systemsx';
    render(shell());
    expect(marked()).toEqual([]);
    expect(screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page')).toEqual([]);
  });

  it('puts the sidebar, the context bar and the main column in that order, in the page and in Tab order', async () => {
    const user = userEvent.setup();
    render(shell({ children: <a href="#start">início</a> }));
    const sidebar = screen.getByTestId('sidebar');
    const context = screen.getByRole('navigation', { name: ptBR.shell.context });
    const main = screen.getByRole('main');
    const bell = screen.getByRole('button', { name: ptBR.notifications.title });
    expect(bell.getAttribute('aria-expanded')).toBe('false');
    const account = screen.getByRole('button', { name: 'Conta de Mestre_Ana' });
    // Story 3.12: the saved items button comes first at the bar's end, before the bell.
    const saved = screen.getByRole('button', { name: ptBR.saved.open });
    // Modernization pass (2026-12-10): the guides' menu opens the bar's end, before the saved items.
    const guides = screen.getByRole('button', { name: ptBR.guides.open });
    expect(guides.getAttribute('aria-expanded')).toBe('false');
    expect(guides.compareDocumentPosition(saved) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const skip = screen.getByRole('link', { name: ptBR.shell.skip });
    const search = screen.getByRole('search', { name: ptBR.shell.search.label });
    const searchButton = screen.getByRole('link', { name: ptBR.shell.search.open });
    expect(sidebar.compareDocumentPosition(context) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(context.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Story 3.2: the campaign's name is the switcher's button; its list is closed (hidden).
    expect(within(context).getByRole('link', { name: 'Untitled system' })).toBeTruthy();
    expect(within(context).getByRole('button', { name: 'First campaign' }).getAttribute('aria-expanded')).toBe('false');

    // Tab from the top of the page until focus leaves the last control: every stop, by region.
    const visited: string[] = [];
    for (let i = 0; i < 40; i++) {
      await user.tab();
      const focused = document.activeElement;
      if (focused === null || focused === document.body) {
        break;
      }
      let place = 'other';
      if (area().contains(focused)) {
        place = 'sidebar';
      } else if (context.contains(focused)) {
        place = 'context';
      } else if (main.contains(focused)) {
        place = 'main';
      } else if (search.contains(focused) || focused === searchButton) {
        place = 'search';
      } else if (focused === guides || focused === saved || focused === bell || focused === account) {
        place = 'bar end';
      } else if (focused === skip) {
        place = 'skip';
      }
      visited.push(place);
    }
    const regions = visited.filter((place, index) => index === 0 || visited[index - 1] !== place);
    // Usability pass: "Pular para o conteúdo" is the first stop; the bell and the account menu close the bar above the
    // page, after the context bar and before the main column. Story 3.9: the search field (and the phone's search
    // button, which CSS shows in its place under 768px) comes between the context bar and the bell.
    expect(regions).toEqual(['skip', 'sidebar', 'context', 'search', 'bar end', 'main']);
    expect(skip.getAttribute('href')).toBe('#content');
    expect(main.id).toBe('content');
    // The logo, the collapse control, "Nova conversa" and the six chat types.
    expect(visited.filter((place) => place === 'sidebar').length).toBeGreaterThanOrEqual(9);
  });

  it('at 1280px and more, Ctrl+B closes the sidebar to "Abrir menu" and the cookie remembers it; ⌘B opens it again', async () => {
    const user = userEvent.setup();
    render(shell());
    expect(area().dataset.wide).toBe('open');

    await user.keyboard('{Control>}b{/Control}');
    expect(area().dataset.wide).toBe('closed');
    expect(cookieLines).toEqual([COOKIE_CLOSED]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Abrir menu' }));

    await user.keyboard('{Meta>}b{/Meta}');
    expect(area().dataset.wide).toBe('open');
    expect(cookieLines).toEqual([COOKIE_CLOSED, COOKIE_OPEN]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar menu' }));
    // Ctrl+Shift+B is another shortcut (none yet), not this one.
    await user.keyboard('{Control>}{Shift>}b{/Shift}{/Control}');
    expect(area().dataset.wide).toBe('open');
  });

  it('starts closed when the cookie says so, and the collapse control and the handle toggle it', async () => {
    const user = userEvent.setup();
    render(shell({ sidebar: 'closed' }));
    expect(area().dataset.wide).toBe('closed');
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    expect(area().dataset.wide).toBe('open');
    expect(cookieLines).toEqual([COOKIE_OPEN]);
    await user.click(screen.getByRole('button', { name: 'Fechar menu' }));
    expect(area().dataset.wide).toBe('closed');
  });

  it('under 1280px it starts closed whatever the cookie, the handle opens it, and choosing an entry closes it', async () => {
    const user = userEvent.setup();
    atWidth(1000);
    const view = render(shell({ sidebar: 'open' }));
    expect(area().dataset.narrow).toBe('closed');

    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    expect(area().dataset.narrow).toBe('open');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar menu' }));
    // The narrow state is never remembered.
    expect(cookieLines).toEqual([]);

    // A choice: the link closes the sheet, and the new page (another path) finds it closed.
    await user.click(screen.getByRole('link', { name: 'Criação de Regras' }));
    pathname = '/rules';
    view.rerender(shell({ sidebar: 'open' }));
    expect(area().dataset.narrow).toBe('closed');

    // Opened again, it also closes when the path changes some other way, and on Esc.
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    expect(area().dataset.narrow).toBe('open');
    pathname = '/files';
    view.rerender(shell({ sidebar: 'open' }));
    expect(area().dataset.narrow).toBe('closed');
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    await user.keyboard('{Escape}');
    expect(area().dataset.narrow).toBe('closed');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Abrir menu' }));
  });

  it('under 1280px the open sidebar makes the page behind it inert until it closes', async () => {
    const user = userEvent.setup();
    atWidth(1000);
    render(
      <Shell preferences={{ theme: 'dark', language: 'pt-BR' }} username="u" current={CURRENT} sidebar="open" panel={<a href="/x">painel</a>}>
        <a href="#start">início</a>
      </Shell>,
    );
    // Usability pass: the context bar and the bell share the bar above the page; the column holds the bar and the main.
    const column = screen.getByRole('main').parentElement!;
    const panel = screen.getByRole('complementary');
    expect(column.hasAttribute('inert')).toBe(false);
    expect(panel.hasAttribute('inert')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    expect(column.hasAttribute('inert')).toBe(true);
    expect(panel.hasAttribute('inert')).toBe(true);
    expect(column.contains(screen.getByRole('link', { name: 'início', hidden: true }))).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Fechar menu' }));
    expect(column.hasAttribute('inert')).toBe(false);
    expect(panel.hasAttribute('inert')).toBe(false);

    // Widened to 1280px while open over the page: the narrow state ends and the page is no longer inert.
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    expect(column.hasAttribute('inert')).toBe(true);
    resizeTo(1440);
    expect(area().dataset.narrow).toBe('closed');
    expect(column.hasAttribute('inert')).toBe(false);
  });

  it('at 1280px and more the page beside the sidebar is never inert', async () => {
    const user = userEvent.setup();
    render(shell());
    const column = screen.getByRole('main').parentElement!;
    await user.keyboard('{Control>}b{/Control}');
    await user.keyboard('{Control>}b{/Control}');
    expect(column.hasAttribute('inert')).toBe(false);
  });

  it('under 768px the sheet works the same way (CSS makes it full-screen)', async () => {
    const user = userEvent.setup();
    atWidth(600);
    const view = render(shell({ sidebar: 'closed' }));
    await user.keyboard('{Control>}b{/Control}');
    expect(area().dataset.narrow).toBe('open');
    expect(area().dataset.wide).toBe('closed');
    expect(screen.getByRole('main', { hidden: true }).parentElement!.hasAttribute('inert')).toBe(true);
    await user.click(screen.getByRole('link', { name: 'Criação de Histórias' }));
    pathname = '/stories';
    view.rerender(shell({ sidebar: 'closed' }));
    expect(area().dataset.narrow).toBe('closed');
    expect(screen.getByRole('main').parentElement!.hasAttribute('inert')).toBe(false);
    expect(cookieLines).toEqual([]);
  });

  it('names every icon-only control and landmark in both languages', () => {
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      render(shell({ language }));
      for (const name of [messages.shell.openMenu, messages.shell.closeMenu]) {
        const button = screen.getByRole('button', { name });
        expect(button.getAttribute('aria-label')).toBe(name);
        expect(button.textContent).toBe('');
      }
      expect(screen.getByRole('navigation', { name: messages.shell.chatTypes })).toBeTruthy();
      expect(screen.getByRole('navigation', { name: messages.shell.context })).toBeTruthy();
      expect(screen.getByRole('region', { name: `${messages.shell.recent} · ${messages.shell.entries.questions}` })).toBeTruthy();
      for (const key of ['questions', 'rules', 'stories'] as const) {
        expect(screen.getByRole('link', { name: messages.shell.entries[key] })).toBeTruthy();
      }
      // The profile menu's groups and rows, in its closed panel.
      expect(screen.getByRole('navigation', { name: messages.shell.library, hidden: true })).toBeTruthy();
      expect(screen.getByRole('region', { name: messages.shell.accountGroup, hidden: true })).toBeTruthy();
      for (const key of ['campaigns', 'systems', 'characters', 'files'] as const) {
        expect(screen.getByRole('link', { name: messages.shell.entries[key], hidden: true })).toBeTruthy();
      }
      expect(screen.getByRole('button', { name: messages.shell.entries.addFile, hidden: true })).toBeTruthy();
      cleanup();
    }
    expect(en.shell.openMenu).toBe('Open menu');
    expect(ptBR.shell.openMenu).toBe('Abrir menu');
  });

  it('Story 9.1: an administrator\'s account menu links to "Administração", in both languages; nobody else\'s does', async () => {
    const view = render(shell({ administrator: true }));
    const link = () => document.querySelector('a[href="/administration"]');
    expect(link()?.textContent).toBe('Administração');
    view.rerender(shell({ administrator: true, language: 'en' }));
    expect(link()?.textContent).toBe('Administration');
    view.rerender(shell({ administrator: false }));
    expect(link()).toBeNull();
    view.rerender(shell());
    expect(link()).toBeNull();
  });

  it('F15: an administrator signed in with a password reads, where the link would be, to sign in with Google; in both languages', () => {
    const view = render(shell({ administrationNeedsGoogle: true }));
    const link = () => document.querySelector('a[href="/administration"]');
    // The account menu's panel, open or not.
    const menu = () => document.getElementById(screen.getByRole('button', { name: /Mestre_Ana/ }).getAttribute('aria-controls')!)!;
    expect(link()).toBeNull();
    expect(menu().textContent).toContain('Para administrar, entre com o Google.');
    view.rerender(shell({ administrationNeedsGoogle: true, language: 'en' }));
    expect(menu().textContent).toContain('To administer, sign in with Google.');
    // Signed in with Google: the link and no line; an ordinary account: neither.
    view.rerender(shell({ administrator: true }));
    expect(link()).not.toBeNull();
    expect(menu().textContent).not.toContain(ptBR.shell.administrationNeedsGoogle);
    view.rerender(shell());
    expect(link()).toBeNull();
    expect(menu().textContent).not.toContain(ptBR.shell.administrationNeedsGoogle);
  });

  it('F19: the account menu\'s "Sair" removes the drafts, modes and save cards before the sign-out runs', async () => {
    const user = userEvent.setup();
    localStorage.clear();
    localStorage.setItem('gmshield:draft:c1:new:questions', 'Pergunta');
    localStorage.setItem('gmshield:mode:c1:new:questions', 'draft');
    localStorage.setItem('gmshield:save:t1', '{}');
    localStorage.setItem('gmshield:rolls:a1:s1', '[]');
    storedAtSignOut.keys = null;
    render(shell());
    await user.click(screen.getByRole('button', { name: 'Conta de Mestre_Ana' }));
    await user.click(within(screen.getByRole('group', { name: ptBR.shell.accountMenu })).getByRole('button', { name: 'Sair' }));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(storedAtSignOut.keys).toEqual(['gmshield:rolls:a1:s1']);
    localStorage.clear();
  });

  // Usability pass (2026-11-21): the account, the theme, the language and "Sair" are in the bar above the page.
  it('the account menu, in the bar, holds the account, the preferences and "Sair"; Esc closes it and gives focus back', async () => {
    const user = userEvent.setup();
    render(shell());
    const account = screen.getByRole('button', { name: 'Conta de Mestre_Ana' });
    // In the bar above the page, after the bell, never in the sidebar; its mark is the username's initial.
    expect(screen.getByTestId('sidebar').contains(account)).toBe(false);
    const bell = screen.getByRole('button', { name: ptBR.notifications.title });
    expect(bell.compareDocumentPosition(account) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(account.textContent).toBe('M');
    expect(account.getAttribute('aria-expanded')).toBe('false');
    const menu = document.getElementById(account.getAttribute('aria-controls')!)!;
    expect(menu.hidden).toBe(true);

    await user.click(account);
    expect(account.getAttribute('aria-expanded')).toBe('true');
    expect(menu.hidden).toBe(false);
    const group = screen.getByRole('group', { name: ptBR.shell.accountMenu });
    expect(within(group).getByRole('button', { name: 'Sair' })).toHaveProperty('type', 'submit');
    expect(within(group).getByRole('button', { name: ptBR.preferences.themes.dark }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('false');
    expect(group.textContent).toContain('Conectado comoMestre_Ana');
    // Chat sidebar (2026-12-10): three groups in order. "Biblioteca": the four library pages, then "Adicionar Arquivo".
    const library = within(group).getByRole('navigation', { name: ptBR.shell.library });
    expect(within(library).getByRole('heading', { level: 2, name: ptBR.shell.library })).toBeTruthy();
    expect(within(library).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Minhas Mesas', '/campaigns'],
      ['Sistemas', '/systems'],
      ['Personagens', '/characters'],
      ['Meus Arquivos', '/files'],
    ]);
    expect(within(library).getByRole('button', { name: 'Adicionar Arquivo' }).getAttribute('aria-haspopup')).toBe('dialog');
    // "Conta": the account's page (Story 8.4), its one link for a user who is not an administrator (Story 9.1), then
    // the theme and the language.
    const accountGroup = within(group).getByRole('region', { name: ptBR.shell.accountGroup });
    expect(within(accountGroup).getAllByRole('link')).toHaveLength(1);
    expect(within(accountGroup).getByRole('link', { name: ptBR.shell.accountPage }).getAttribute('href')).toBe('/account');
    expect(accountGroup.contains(within(group).getByRole('button', { name: ptBR.preferences.themes.dark }))).toBe(true);
    expect(library.compareDocumentPosition(accountGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Then the way out, last.
    expect(accountGroup.compareDocumentPosition(within(group).getByRole('button', { name: 'Sair' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.keyboard('{Escape}');
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(account);
    // Esc in the menu is the menu's: the sidebar stays as it was.
    expect(area().dataset.wide).toBe('open');

    // A press outside closes it too.
    await user.click(account);
    expect(menu.hidden).toBe(false);
    await user.click(screen.getByRole('heading', { name: 'Página' }));
    expect(menu.hidden).toBe(true);
  });

  // Story 8.4: the shell stays across pages, so moving to another one ("Conta" among them) closes the account menu.
  it('moving to another page closes the account menu', async () => {
    const user = userEvent.setup();
    const view = render(shell());
    const account = screen.getByRole('button', { name: 'Conta de Mestre_Ana' });
    const menu = document.getElementById(account.getAttribute('aria-controls')!)!;
    await user.click(account);
    expect(menu.hidden).toBe(false);

    pathname = '/account';
    view.rerender(shell());

    expect(menu.hidden).toBe(true);
    expect(account.getAttribute('aria-expanded')).toBe('false');
    // Back on the page it was opened on, it stays closed.
    pathname = '/questions';
    view.rerender(shell());
    expect(menu.hidden).toBe(true);
    // It opens again with one press, and Esc still closes it.
    await user.click(account);
    expect(menu.hidden).toBe(false);
    await user.keyboard('{Escape}');
    expect(menu.hidden).toBe(true);
  });

  it('the profile menu\'s "Adicionar Arquivo" closes the menu, opens the guided upload, and Esc gives focus back to the menu\'s button', async () => {
    const user = userEvent.setup();
    render(shell());
    const account = screen.getByRole('button', { name: 'Conta de Mestre_Ana' });
    await user.click(account);
    await user.click(within(profileMenu()).getByRole('button', { name: 'Adicionar Arquivo' }));
    const modal = screen.getByRole('dialog', { hidden: true }) as HTMLDialogElement;
    expect(modal.open).toBe(true);
    // The menu is not left open behind the dialog.
    expect(profileMenu().hidden).toBe(true);
    expect(account.getAttribute('aria-expanded')).toBe('false');
    await user.keyboard('{Escape}');
    expect(modal.open).toBe(false);
    expect(document.activeElement).toBe(account);
  });

  it('the context bar reads "system › campaign", or says there is no campaign', () => {
    render(shell({ language: 'en' }));
    const context = screen.getByRole('navigation', { name: en.shell.context });
    expect(within(context).getByRole('link', { name: 'Untitled system' }).getAttribute('href')).toBe('/systems');
    // Story 3.2: the campaign's name opens the campaign switcher.
    expect(within(context).getByRole('button', { name: 'First campaign' }).getAttribute('aria-expanded')).toBe('false');
    cleanup();
    render(shell({ current: null }));
    const none = screen.getByRole('navigation', { name: ptBR.shell.context });
    expect(within(none).getByRole('button', { name: ptBR.shell.noCampaign })).toBeTruthy();
    expect(within(none).queryByRole('link', { name: 'Untitled system' })).toBeNull();
    // Chat sidebar (2026-12-10): the switcher is in the bar alone.
    expect(within(screen.getByTestId('sidebar')).queryByRole('button', { name: ptBR.shell.noCampaign })).toBeNull();
  });

  it('Story 3.6: after the campaign, the scope summary opens the scope popover; none without a campaign or a scope', async () => {
    const user = userEvent.setup();
    const scope = {
      version: 0,
      campaignTier: true,
      systemTier: false,
      otherTier: false,
      modelKnowledge: false,
      materials: [{ id: '0190a0b0-0000-7000-8000-000000000003', name: 'Livro do Jogador.pdf', tier: 'campaign' as const, on: true, addedAt: '2026-12-01T10:00:00Z', place: { kind: 'campaign' as const, name: 'Mesa de quinta' } }],
    };
    const withScope = (language: Language, current: typeof CURRENT & { id?: string } | null, value: typeof scope | null) => (
      <Shell preferences={{ theme: 'dark', language }} username="Mestre_Ana" current={current} scope={value} sidebar="open">
        <h1>Página</h1>
      </Shell>
    );
    const { rerender } = render(withScope('pt-BR', { ...CURRENT, id: '0190a0b0-0000-7000-8000-000000000002' }, scope));
    const context = screen.getByRole('navigation', { name: ptBR.shell.context });
    // Matrix row "Tier off": the system tier off leaves "Campanha" alone.
    const summary = within(context).getByRole('button', { name: 'Escopo: Campanha · conhecimento do modelo desligado' });
    expect(summary.textContent).toBe('Campanha · conhecimento do modelo desligado');
    // After the campaign switcher, in the bar.
    const switcher = within(context).getByRole('button', { name: 'First campaign' });
    expect(switcher.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(summary.getAttribute('aria-haspopup')).toBe('dialog');
    await user.click(summary);
    // 2026-12-07: a modal dialog, with focus inside it.
    const dialog = within(context).getByRole('dialog', { name: ptBR.shell.scope.panel }) as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(within(dialog).getByRole('switch', { name: 'Livro do Jogador.pdf' }).getAttribute('aria-checked')).toBe('true');
    expect(within(dialog).getByRole('switch', { name: ptBR.campaigns.scope.system }).getAttribute('aria-checked')).toBe('false');
    // It opens over the page, never inside the main column.
    expect(screen.getByRole('main').contains(dialog)).toBe(false);
    // Esc closes it and gives focus back to the summary.
    await user.keyboard('{Escape}');
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(summary);
    rerender(withScope('en', { ...CURRENT, id: '0190a0b0-0000-7000-8000-000000000002' }, { ...scope, campaignTier: false }));
    expect(within(context).getByRole('button', { name: 'Scope: No sources · model knowledge off' })).toBeTruthy();
    // Matrix rows "Scope unreadable" and "No campaign": no summary.
    rerender(withScope('pt-BR', { ...CURRENT, id: '0190a0b0-0000-7000-8000-000000000002' }, null));
    expect(within(context).queryByRole('button', { name: /conhecimento do modelo/ })).toBeNull();
    expect(within(context).getByRole('link', { name: 'Untitled system' })).toBeTruthy();
    rerender(withScope('pt-BR', null, scope));
    expect(within(screen.getByRole('navigation', { name: ptBR.shell.context })).queryByRole('button', { name: /conhecimento do modelo/ })).toBeNull();
  });

  it('Story 3.8: the shell gives the page the scope popover\'s opener, which opens it with focus inside; none without a scope', async () => {
    const scope = { version: 0, campaignTier: true, systemTier: true, otherTier: false, modelKnowledge: false, materials: [] };
    function Opener() {
      const opener = useOptionalScopePopover();
      return opener?.available === true ? (
        <button type="button" onClick={opener.open}>
          abrir
        </button>
      ) : null;
    }
    const withScope = (value: typeof scope | null) => (
      <Shell preferences={{ theme: 'dark', language: 'pt-BR' }} username="Mestre_Ana" current={{ ...CURRENT, id: '0190a0b0-0000-7000-8000-000000000002' }} scope={value} sidebar="open">
        <Opener />
      </Shell>
    );
    const { rerender } = render(withScope(scope));
    await userEvent.setup().click(within(screen.getByRole('main')).getByRole('button', { name: 'abrir' }));
    const context = screen.getByRole('navigation', { name: ptBR.shell.context });
    const dialog = within(context).getByRole('dialog', { name: ptBR.shell.scope.panel }) as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    expect(dialog.contains(document.activeElement)).toBe(true);
    rerender(withScope(null));
    expect(screen.queryByRole('button', { name: 'abrir' })).toBeNull();
  });

  it('Story 3.6: under 768px the summary is not shown (the campaign name only), and its dialog stays to open', () => {
    const css = (name: string) => readFileSync(join(process.cwd(), 'src/components', name), 'utf8');
    // Story 3.8: only the summary's button goes; the dialog stays, so the offer under a silent answer opens it.
    const narrow = /@media \(max-width: 767px\) \{([\s\S]*?)\n\}/.exec(css('ScopePopover.module.css'))?.[1] ?? '';
    expect(narrow).toMatch(/\.trigger \{\s*display: none;/);
    expect(narrow).not.toMatch(/\.popover \{[^}]*display: none;/);
    expect(css('ContextBar.module.css')).toMatch(/@media \(max-width: 767px\) \{[\s\S]*?\.system,\s*\.separator \{\s*display: none;/);
    expect(css('ContextBar.module.css')).toMatch(/^\.bar \{[^}]*position: relative;/m);
    // The campaign's name stays on one line in the bar, its end cut, never wrapped inside its words: at every width since
    // the modernization pass (2026-12-10), where the bar is one line.
    expect(css('CampaignSwitcher.module.css')).toMatch(/^\.bar \.triggerName \{[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/m);
    expect(css('ContextBar.module.css')).toMatch(/^\.bar \{[^}]*flex-wrap: nowrap;/m);
    // 2026-12-07: a modal dialog on the opaque popover colour, never wider or taller than the window; only the panel's
    // body scrolls (the dialog itself hides its overflow), and the page behind does not scroll while it is open.
    const dialog = /^\.dialog \{([^}]*)\}/m.exec(css('ScopePopover.module.css'))?.[1] ?? '';
    expect(dialog).toMatch(/background-color: var\(--color-popover\);/);
    expect(dialog).toMatch(/width: min\(var\(--width-prose\), calc\(100vw - 2 \* var\(--space-4\)\)\);/);
    expect(dialog).toMatch(/max-height: calc\(100dvh - 2 \* var\(--space-6\)\);/);
    expect(dialog).toMatch(/overflow: hidden;/);
    expect(css('ScopePopover.module.css')).toMatch(/:root:has\(\.dialog\[open\]\) \{\s*overflow: hidden;/);
    const body = /^\.inDialog \.body \{([^}]*)\}/m.exec(css('ScopeControls.module.css'))?.[1] ?? '';
    expect(body).toMatch(/overflow-y: auto;/);
    expect(body).toMatch(/min-height: 0;/);
  });

  it('Story 3.9: "/" focuses the search field when no field, editable text or dialog has focus', async () => {
    const user = userEvent.setup();
    render(
      shell({
        children: (
          <>
            <button type="button">algo</button>
            <input aria-label="outro campo" />
            <div contentEditable suppressContentEditableWarning aria-label="texto editável" />
            <dialog open aria-label="diálogo">
              <button type="button">no diálogo</button>
            </dialog>
          </>
        ),
      }),
    );
    const field = screen.getByRole('searchbox', { name: ptBR.shell.search.label });
    expect(field.getAttribute('aria-keyshortcuts')).toBe('/');

    await user.keyboard('/');
    expect(document.activeElement).toBe(field);
    expect((field as HTMLInputElement).value).toBe('');

    screen.getByRole('button', { name: 'algo' }).focus();
    await user.keyboard('/');
    expect(document.activeElement).toBe(field);

    // In another field, an editable text or a dialog, "/" is typed or left alone.
    const other = screen.getByRole('textbox', { name: 'outro campo' });
    other.focus();
    await user.keyboard('/');
    expect(document.activeElement).toBe(other);
    expect((other as HTMLInputElement).value).toBe('/');
    const editable = screen.getByLabelText('texto editável');
    editable.focus();
    await user.keyboard('/');
    expect(document.activeElement).toBe(editable);
    screen.getByRole('button', { name: 'no diálogo' }).focus();
    await user.keyboard('/');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'no diálogo' }));
    // With Ctrl or Meta, it is the browser's.
    screen.getByRole('button', { name: 'algo' }).focus();
    await user.keyboard('{Control>}/{/Control}');
    expect(document.activeElement).not.toBe(field);
  });

  it('Story 3.9: Enter opens the search page with the query, Esc clears the field, and a blank query goes nowhere', async () => {
    const user = userEvent.setup();
    push.mockClear();
    render(shell());
    const field = screen.getByRole('searchbox', { name: ptBR.shell.search.label }) as HTMLInputElement;
    const form = screen.getByRole('search', { name: ptBR.shell.search.label });
    expect(form.getAttribute('action')).toBe('/search');
    expect(field.name).toBe('q');

    await user.click(field);
    await user.keyboard('Espada Vorpal');
    // Typing searches nothing.
    expect(push).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(field.value).toBe('');
    await user.keyboard('   {Enter}');
    expect(push).not.toHaveBeenCalled();

    await user.clear(field);
    await user.keyboard('  Espada & Vorpal {Enter}');
    expect(push).toHaveBeenCalledExactlyOnceWith('/search?q=Espada+%26+Vorpal');
    expect(field.value).toBe('');
    // Under 768px a search button opens the search page instead (CSS swaps them).
    expect(screen.getByRole('link', { name: ptBR.shell.search.open }).getAttribute('href')).toBe('/search');
    const css = readFileSync(join(process.cwd(), 'src/components/search/SearchField.module.css'), 'utf8');
    const narrow = /@media \(max-width: 767px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
    // Accessibility pass (2026-12-10): the button is inside the form, the page's search landmark, so the form stays and
    // everything in it but the button goes.
    expect(form.contains(screen.getByRole('link', { name: ptBR.shell.search.open }))).toBe(true);
    expect(narrow).toMatch(/\.form > :not\(\.open\) \{\s*display: none;/);
    expect(narrow).not.toMatch(/\.form \{[^}]*display: none;/);
    expect(narrow).toMatch(/\.open \{\s*display: inline-flex;/);
    expect(css).toMatch(/^\.open \{[^}]*display: none;/m);
  });

  it('Story 3.9: names the search field and the search button in English too', () => {
    render(shell({ language: 'en' }));
    expect(screen.getByRole('searchbox', { name: en.shell.search.label })).toBeTruthy();
    expect(screen.getByRole('link', { name: en.shell.search.open })).toBeTruthy();
  });

  it('renders the page in the main column, and a right panel only when there is one', () => {
    render(shell({ children: <p>conteúdo</p> }));
    expect(within(screen.getByRole('main')).getByText('conteúdo')).toBeTruthy();
    expect(screen.queryByRole('complementary')).toBeNull();
    cleanup();
    render(
      <Shell preferences={{ theme: 'light', language: 'en' }} username="u" current={CURRENT} sidebar="open" panel={<p>panel</p>}>
        <p>x</p>
      </Shell>,
    );
    expect(within(screen.getByRole('complementary')).getByText('panel')).toBeTruthy();
    act(() => undefined);
  });
});

describe('the source view in the shell\'s panel slot (Story 2.7)', () => {
  /** A page whose source view is open or not: it fills the slot from the main column through `ShellPanel`. */
  function page(open: boolean, sidebar: 'open' | 'closed' = 'open') {
    return shell({
      sidebar,
      children: (
        <>
          <button type="button">referência</button>
          {open ? (
            <ShellPanel>
              <section role="dialog" aria-label="fonte">
                <button type="button">Fechar a fonte</button>
              </section>
            </ShellPanel>
          ) : null}
        </>
      ),
    });
  }
  const frame = () => area().parentElement!;
  const column = () => screen.getByRole('main', { hidden: true }).parentElement!;

  it('at 1280px and more takes the 560px column beside the main one, and nothing is inert', () => {
    const view = render(page(false));
    expect(frame().dataset.panel).toBe('none');
    expect(screen.queryByRole('complementary')).toBeNull();

    view.rerender(page(true));

    expect(frame().dataset.panel).toBe('source');
    const panel = screen.getByRole('complementary');
    expect(within(panel).getByRole('dialog', { name: 'fonte' })).toBeTruthy();
    expect(within(screen.getByRole('main')).queryByRole('dialog')).toBeNull();
    expect(column().hasAttribute('inert')).toBe(false);
    expect(panel.hasAttribute('inert')).toBe(false);

    view.rerender(page(false));
    expect(frame().dataset.panel).toBe('none');
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('under 1280px opens over the main column, which is inert until it closes, and focus can go back to it at once', () => {
    atWidth(1000);
    const view = render(page(true, 'closed'));
    expect(frame().dataset.panel).toBe('source');
    expect(column().hasAttribute('inert')).toBe(true);
    expect(screen.getByRole('complementary').hasAttribute('inert')).toBe(false);

    view.rerender(page(false, 'closed'));
    expect(column().hasAttribute('inert')).toBe(false);
    const reference = screen.getByRole('button', { name: 'referência' });
    reference.focus();
    expect(document.activeElement).toBe(reference);

    // Widened to 1280px while open: the main column narrows instead and is no longer inert.
    view.rerender(page(true, 'closed'));
    expect(column().hasAttribute('inert')).toBe(true);
    resizeTo(1440);
    expect(column().hasAttribute('inert')).toBe(false);
  });

  it('under 1280px, on close, a parent effect already sees the main column without inert, so it can give focus back', () => {
    atWidth(1000);
    const seen: boolean[] = [];
    /** As the conversation does: on close, its effect gives focus back to the reference behind the panel. */
    function Closer({ open }: { readonly open: boolean }) {
      const reference = useRef<HTMLButtonElement>(null);
      const wasOpen = useRef(false);
      useEffect(() => {
        if (!open && wasOpen.current) {
          seen.push(reference.current!.closest('[inert]') === null);
          reference.current!.focus();
        }
        wasOpen.current = open;
      }, [open]);
      return (
        <>
          <button ref={reference} type="button">
            referência
          </button>
          {open ? (
            <ShellPanel>
              <section role="dialog" aria-label="fonte">
                <button type="button">Fechar a fonte</button>
              </section>
            </ShellPanel>
          ) : null}
        </>
      );
    }
    const view = render(shell({ sidebar: 'closed', children: <Closer open /> }));
    expect(column().hasAttribute('inert')).toBe(true);

    view.rerender(shell({ sidebar: 'closed', children: <Closer open={false} /> }));

    expect(seen).toEqual([true]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'referência' }));
  });

  it('under 768px is the same, and the sidebar opened over it leaves the main column inert for the panel once it closes', async () => {
    const user = userEvent.setup();
    atWidth(600);
    render(page(true, 'closed'));
    expect(column().hasAttribute('inert')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    expect(column().hasAttribute('inert')).toBe(true);
    expect(screen.getByRole('complementary', { hidden: true }).hasAttribute('inert')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Fechar menu' }));

    expect(column().hasAttribute('inert')).toBe(true);
    expect(screen.getByRole('complementary').hasAttribute('inert')).toBe(false);
  });

  it('sizes the slot in CSS: 560px, over the main column under 1280px, a full-screen sheet under 768px', () => {
    const css = readFileSync(join(process.cwd(), 'src/components/Shell.module.css'), 'utf8');
    expect(css).toMatch(/\.shell\[data-panel='source'\] \.panel \{\s*width: var\(--width-source-view\);/);
    // Usability pass: the panel is fixed to the window at every width (it spans its whole height whatever the page's
    // length); from 1280px the grid keeps its room beside the main column, under it the panel lies over the column.
    expect(css).toMatch(/\n\.panel \{\s*position: fixed;\s*top: 0;\s*right: 0;\s*bottom: 0;/);
    expect(css).toMatch(/@media \(min-width: 1280px\) \{[^@]*\.shell\[data-panel='source'\] \{\s*--panel-track: var\(--width-source-view\);/);
    expect(css).toMatch(/@media \(max-width: 1279px\) \{\s*\/\*[^*]*\*\/\s*\.shell\[data-panel='source'\] \.panel \{\s*max-width: 100%;/);
    // The sidebar too: fixed top to bottom, its room kept by the grid while it is open on a wide screen.
    const sidebarCss = readFileSync(join(process.cwd(), 'src/components/Sidebar.module.css'), 'utf8');
    expect(sidebarCss).toMatch(/\n\.panel \{\s*position: fixed;\s*top: 0;\s*bottom: 0;\s*left: 0;/);
    expect(css).toMatch(/\.shell:has\(> \[data-wide='open'\]\) \{\s*--sidebar-track: var\(--width-sidebar\);/);
    expect(css).toMatch(/@media \(max-width: 767px\) \{\s*\/\*[^*]*\*\/\s*\.shell\[data-panel='source'\] \.panel \{\s*left: 0;\s*width: 100%;/);
  });
  it('Story 3.12: sizes the saved items panel in CSS: 340px, over the main column under 1280px, a full-screen sheet under 768px', () => {
    const css = readFileSync(join(process.cwd(), 'src/components/Shell.module.css'), 'utf8');
    expect(css).toMatch(/@media \(min-width: 1280px\) \{\s*\.shell\[data-panel='saved'\] \{\s*--panel-track: var\(--width-panel\);/);
    expect(css).toMatch(/@media \(max-width: 1279px\) \{\s*\.shell\[data-panel='saved'\] \.panel \{\s*max-width: 100%;/);
    expect(css).toMatch(/@media \(max-width: 767px\) \{\s*\.shell\[data-panel='saved'\] \.panel \{\s*left: 0;\s*width: 100%;/);
    // The panel itself is the default slot's 340px (--width-panel); nothing inside it scrolls on its own.
    expect(css).toMatch(/\n\.panel \{[^}]*width: var\(--width-panel\);/);
    const savedCss = readFileSync(join(process.cwd(), 'src/components/saved/SavedItems.module.css'), 'utf8');
    expect(savedCss).not.toMatch(/overflow-y: (auto|scroll)/);
  });

  it('Story 3.12: the saved items button sits before the bell; Ctrl+Shift+S over the source view opens the panel in its place', async () => {
    const user = userEvent.setup();
    const here = '0190a0b0-0000-7000-8000-000000000002';
    const entry = (n: number, campaignId: string, campaignName: string) => ({
      turnId: `0190a0b0-0000-7000-8000-00000000010${n}`,
      conversationId: `0190a0b0-0000-7000-8000-00000000020${n}`,
      campaignId,
      campaignName,
      area: 'questions',
      conversationName: `Magias ${n}`,
      savedAt: '2026-11-22T12:00:00Z',
      excerpt: `Resposta ${n}.`,
    });
    const items = [entry(1, here, 'First campaign'), entry(2, '0190a0b0-0000-7000-8000-000000000040', 'A Coroa Partida')];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items, total: 2 }), { status: 200 })));
    function Opener() {
      const [open, setOpen] = useState(true);
      return open ? (
        <ShellPanel onReplaced={() => setOpen(false)}>
          <section role="dialog" aria-label="fonte">
            <button type="button">Fechar a fonte</button>
          </section>
        </ShellPanel>
      ) : null;
    }
    render(shell({ current: { ...CURRENT, id: here } as typeof CURRENT, children: <Opener /> }));
    const saved = screen.getByRole('button', { name: ptBR.saved.open });
    const bell = screen.getByRole('button', { name: ptBR.notifications.title });
    expect(saved.parentElement).toBe(bell.closest('div')!.parentElement);
    expect(saved.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(frame().dataset.panel).toBe('source');
    screen.getByRole('button', { name: 'Fechar a fonte' }).focus();

    await user.keyboard('{Control>}{Shift>}s{/Shift}{/Control}');

    expect(screen.queryByRole('dialog', { name: 'fonte' })).toBeNull();
    expect(frame().dataset.panel).toBe('saved');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: ptBR.saved.close }));
    // The shell hands the panel its current campaign: its entry is a link, named without the campaign; the other
    // campaign's is a form that switches first, its meta-line led by the campaign.
    const list = await screen.findByRole('list', { name: ptBR.saved.list });
    const [mine, theirs] = within(list).getAllByRole('listitem');
    expect(mine!.querySelector('p')!.textContent).toBe('Consultas › Magias 1');
    expect(within(mine!).getByRole('link', { name: /Magias 1/ }).getAttribute('href')).toContain('?turn=');
    expect(theirs!.querySelector('p')!.textContent).toBe('A Coroa Partida › Consultas › Magias 2');
    expect(within(theirs!).getByRole('button', { name: /Magias 2/ }).getAttribute('type')).toBe('submit');
  });

  it('keeps the source view header and footer in view while the panel itself scrolls (keys scroll from any control)', () => {
    const shellCss = readFileSync(join(process.cwd(), 'src/components/Shell.module.css'), 'utf8');
    expect(shellCss).not.toMatch(/data-panel='source'\] \.panel \{[^}]*overflow: hidden/);
    const viewCss = readFileSync(join(process.cwd(), 'src/components/SourceView.module.css'), 'utf8');
    for (const [part, edge] of [['header', 'top'], ['footer', 'bottom']] as const) {
      const rule = new RegExp(`\\.${part} \\{([^}]*)\\}`).exec(viewCss)?.[1] ?? '';
      expect(rule, part).toMatch(/position: sticky;/);
      expect(rule, part).toMatch(new RegExp(`\\b${edge}: 0;`));
      expect(rule, part).toMatch(/background-color: var\(--color-surface\);/);
    }
  });

  it('outlines a cited box on a page picture with the paper edge, 2px at any zoom', () => {
    const css = readFileSync(join(process.cwd(), 'src/components/PageView.module.css'), 'utf8');
    expect(css).toMatch(/\.passage \{\s*fill: var\(--color-passage-mark\);\s*stroke: var\(--color-passage-mark-edge\);\s*stroke-width: 2;\s*vector-effect: non-scaling-stroke;\s*\}/);
  });
});

describe('the shell hands the guided upload its campaign and system (Story 1.14)', () => {
  beforeAll(installDialogStandIn);
  const CAMPAIGN_ID = '0190a0b0-0000-7000-8000-000000000002';
  const SYSTEM_ID = '0190a0b0-0000-7000-8000-000000000001';
  const OTHER_SYSTEM_ID = '0190a0b0-0000-7000-8000-000000000030';
  // Story 3.3: every campaign in use and every system; the current campaign is chosen first.
  const BELONGING = {
    campaigns: [{ id: CAMPAIGN_ID, name: 'First campaign', system: { id: SYSTEM_ID, name: 'Untitled system' } }],
    systems: [
      { id: OTHER_SYSTEM_ID, name: 'Pathfinder' },
      { id: SYSTEM_ID, name: 'Untitled system' },
    ],
    current: CAMPAIGN_ID,
  };

  for (const [choice, ticked, expected] of [
    [/Uma campanha/, [], { campaign: CAMPAIGN_ID }],
    [/Um sistema/, [], { systems: OTHER_SYSTEM_ID }],
    [/Vários sistemas/, ['Pathfinder', 'Untitled system'], { systems: `${OTHER_SYSTEM_ID},${SYSTEM_ID}` }],
  ] as const) {
    it(`sends the place for ${String(choice)}`, async () => {
      startUpload.mockClear();
      const user = userEvent.setup();
      render(
        <Shell preferences={{ theme: 'dark', language: 'pt-BR' }} username="Mestre_Ana" current={CURRENT} sidebar="open" belonging={BELONGING}>
          <h1>Página</h1>
        </Shell>,
      );
      await user.click(screen.getByRole('button', { name: 'Conta de Mestre_Ana' }));
      await user.click(screen.getByRole('button', { name: 'Adicionar Arquivo' }));
      const modal = screen.getByRole('dialog', { hidden: true });
      const bytes = new Uint8Array(6000);
      bytes.set(new TextEncoder().encode('%PDF-1.7\n'));
      fireEvent.change(within(modal).getByTestId('upload-files'), { target: { files: [new File([bytes], 'Livro.pdf')] } });
      await within(modal).findByText(/Pronto para enviar/);
      await user.click(within(modal).getByRole('button', { name: 'Próximo' }));
      await user.click(within(modal).getByRole('button', { name: 'Próximo' }));
      await user.click(within(modal).getByRole('radio', { name: choice }));
      for (const name of ticked) {
        await user.click(within(modal).getByRole('checkbox', { name }));
      }
      await user.click(within(modal).getByRole('button', { name: 'Próximo' }));
      await user.click(within(modal).getByRole('button', { name: 'Enviar' }));
      expect(startUpload).toHaveBeenCalledOnce();
      expect(startUpload.mock.calls[0]![1].metadata).toEqual({ kind: 'rulebook', language: 'detect', ...expected });
    });
  }
});
