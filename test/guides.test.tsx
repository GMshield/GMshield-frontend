import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Modernization pass (2026-12-10): the interactive guides (their data, their texts in both languages, the layer that
 * shows a step, the menu that starts one), the line along the top while a page loads, and the submit button that turns
 * while its form is sent.
 */
const push = vi.fn();
let pathname = '/questions';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => pathname,
}));

const { GUIDES, GUIDE_IDS, GUIDE_ACTIVE_KEY, GUIDE_DONE_KEY, GUIDE_RETURNED_KEY, GUIDES_OPEN, doneFrom, placeFrom } = await import('@/components/guides/guides');
const { GuideLayer, cardPosition, findTarget } = await import('@/components/guides/GuideLayer');
const { GuideProvider, useGuides } = await import('@/components/guides/GuideProvider');
const { GuidesMenu } = await import('@/components/guides/GuidesMenu');
const { NotificationsProvider } = await import('@/components/notifications/NotificationsProvider');
const { NavigationProgress, startsNavigation } = await import('@/components/NavigationProgress');
const { PROGRESS_END, PROGRESS_START, useProgress } = await import('@/components/useProgress');
const { SubmitButton } = await import('@/components/SubmitButton');
const { clearBrowserDrafts } = await import('@/client/browser-drafts');
const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;

type StepTexts = { readonly title?: string; readonly text?: string; readonly action?: string };
type GuideTexts = { readonly name?: string; readonly summary?: string; readonly steps: Readonly<Record<string, StepTexts>> };

/** jsdom lays nothing out: an element counts as on the screen unless it is `hidden`. */
beforeEach(() => {
  HTMLElement.prototype.checkVisibility = function checkVisibility(this: HTMLElement) {
    return this.closest('[hidden]') === null;
  };
  window.history.replaceState({}, '', '/questions');
  pathname = '/questions';
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  push.mockReset();
  vi.useRealTimers();
});

describe('the guides\' data', () => {
  it('has thirteen guides, each with steps that say how they end; the one about the ontology proposals is started from its page only', () => {
    expect(GUIDE_IDS).toEqual(['system', 'campaign', 'material', 'ask', 'stories', 'creation', 'scope', 'search', 'records', 'ontology', 'characters', 'shield', 'rules']);
    expect(GUIDES.filter((guide) => guide.contextual === true).map((guide) => guide.id)).toEqual(['ontology']);
    for (const guide of GUIDES) {
      expect(guide.steps.length, guide.id).toBeGreaterThanOrEqual(3);
      expect(new Set(guide.steps.map((step) => step.id)).size, guide.id).toBe(guide.steps.length);
      for (const step of guide.steps) {
        const name = `${guide.id}.${step.id}`;
        if (step.kind === 'next') {
          expect(step.until, name).toBeUndefined();
          expect(step.leads, name).toBeUndefined();
        } else {
          // A step the GM does on the page ends by the address, and points at where it is done.
          expect(step.until, name).toBeInstanceOf(RegExp);
          expect(step.targets?.length ?? 0, name).toBeGreaterThan(0);
        }
        // Where the card's button leads is where the step ends; where the step is done is one of its own pages.
        if (step.leads !== undefined) {
          expect(step.kind, name).toBe('follow');
          expect(step.until?.test(step.leads), name).toBe(true);
        }
        if (step.to !== undefined && step.where !== undefined) {
          expect(step.where.test(step.to), name).toBe(true);
        }
        // Never another site.
        for (const path of [step.to, step.leads]) {
          expect(path === undefined || /^\/(?!\/)/.test(path), name).toBe(true);
        }
      }
      // The last step is read, not done: "Concluir" ends the guide.
      expect(guide.steps.at(-1)?.kind, guide.id).toBe('next');
    }
  });

  // Chat sidebar (2026-12-10): where a step finds what moved.
  it('points at the profile menu for the library, at the sidebar for the chat types, and never at what the sidebar lost', () => {
    const step = (guide: string, id: string) => GUIDES.find((one) => one.id === guide)!.steps.find((one) => one.id === id)!;
    // A library page: its row of the profile menu when the menu is open, else the menu's button; the card's button leads there.
    for (const [guide, id, key] of [['system', 'open', 'systems'], ['campaign', 'open', 'campaigns'], ['material', 'files', 'files'], ['records', 'open', 'systems'], ['characters', 'open', 'characters'], ['shield', 'open', 'campaigns']] as const) {
      expect(step(guide, id).targets, `${guide}.${id}`).toEqual([`[data-guide="nav-${key}"]`, '[data-guide="profile"]']);
      expect(step(guide, id).leads, `${guide}.${id}`).toBe(`/${key}`);
    }
    // A chat type: its sidebar entry, else the handle that opens the sidebar; it opens a new conversation of the type.
    for (const [guide, area] of [['ask', 'questions'], ['stories', 'stories'], ['rules', 'rules']] as const) {
      const open = step(guide, 'open');
      expect(open.targets, guide).toEqual([`[data-guide="nav-${area}"]`, '[data-guide="menu"]']);
      expect(open.leads, guide).toBe(`/${area}`);
      // Done on any conversation page of the type, never on its history.
      for (const path of [`/${area}`, `/${area}/new`, `/${area}/0190a0b0-0000-7000-8000-000000000020`, `/${area}?x=1`]) {
        expect(open.until?.test(path), path).toBe(true);
      }
      for (const path of [`/${area}/history`, `/${area}/history?page=2`, `/${area}x`, '/files']) {
        expect(open.until?.test(path), path).toBe(false);
      }
    }
    // The suggestions show on a new conversation alone.
    expect(step('ask', 'suggestions').where?.test('/questions/new')).toBe(true);
    expect(step('ask', 'suggestions').where?.test('/questions/0190a0b0-0000-7000-8000-000000000020')).toBe(false);
    expect(step('stories', 'steps').targets).toEqual(['[data-guide="suggestions"] > li', '[data-guide="suggestions"]']);
    // "Adicionar Arquivo" is on the files page and in the profile menu; the files in progress are the activity panel.
    expect(step('material', 'add').targets).toEqual(['[data-guide="add-file"]', '[data-guide="profile"]']);
    expect(step('material', 'progress').targets).toEqual(['[data-guide="tray"]']);
    expect(step('ask', 'history').targets).toEqual(['[data-guide="recent-chats"]', '[data-guide="menu"]']);
    // No step looks for a link the pages no longer have.
    expect(JSON.stringify(GUIDES.map((guide) => guide.steps.map((one) => one.targets)))).not.toMatch(/\/(questions|rules)\/new/);
  });

  it('has every text in both languages, and no text of a guide or a step that is gone', () => {
    for (const [language, messages] of [['pt-BR', ptBR], ['en', en]] as const) {
      const items = messages.guides.items as Readonly<Record<string, GuideTexts>>;
      expect(Object.keys(items).sort(), language).toEqual([...GUIDE_IDS].sort());
      for (const guide of GUIDES) {
        const texts = items[guide.id];
        expect(texts?.name, `${language} ${guide.id}`).toBeTruthy();
        expect(texts?.summary, `${language} ${guide.id}`).toBeTruthy();
        expect(Object.keys(texts?.steps ?? {}).sort(), `${language} ${guide.id}`).toEqual(guide.steps.map((step) => step.id).sort());
        for (const step of guide.steps) {
          const own = texts?.steps[step.id];
          expect(own?.title, `${language} ${guide.id}.${step.id}`).toBeTruthy();
          expect(own?.text, `${language} ${guide.id}.${step.id}`).toBeTruthy();
          // Only a step that asks for a press has the words of the button that does it.
          expect(typeof own?.action === 'string', `${language} ${guide.id}.${step.id}`).toBe(step.kind === 'follow');
        }
      }
    }
    expect(Object.keys(en.guides).sort()).toEqual(Object.keys(ptBR.guides).sort());
  });

  it('reads the place it kept, and nothing a guide of today cannot use', () => {
    expect(placeFrom(JSON.stringify({ id: 'system', step: 2 }))).toEqual({ id: 'system', step: 2 });
    expect(placeFrom(JSON.stringify({ id: 'system', step: 0, back: '/questions' }))).toEqual({ id: 'system', step: 0, back: '/questions' });
    // Another site, or anything but a path of the app, is no way back.
    for (const back of ['//evil.example', 'https://evil.example', 'javascript:alert(1)', 7, null, `/${'x'.repeat(300)}`]) {
      expect(placeFrom(JSON.stringify({ id: 'system', step: 0, back })), String(back)).toEqual({ id: 'system', step: 0 });
    }
    for (const stored of [null, '', 'x', '[]', 'null', '7', JSON.stringify({ id: 'gone', step: 0 }), JSON.stringify({ id: 'system', step: 4 }), JSON.stringify({ id: 'system', step: -1 }), JSON.stringify({ id: 'system', step: 1.5 }), JSON.stringify({ id: 'system', step: '1' })]) {
      expect(placeFrom(stored), String(stored)).toBeNull();
    }
    expect(doneFrom(JSON.stringify(['scope', 'gone', 'system', 3]))).toEqual(['system', 'scope']);
    for (const stored of [null, '', 'x', '{}', '"system"']) {
      expect(doneFrom(stored), String(stored)).toEqual([]);
    }
  });

  it('ends with the session: sign-out clears the guide under way and keeps the finished ones', () => {
    localStorage.setItem(GUIDE_ACTIVE_KEY, JSON.stringify({ id: 'system', step: 1 }));
    localStorage.setItem(GUIDE_DONE_KEY, JSON.stringify(['scope']));
    clearBrowserDrafts();
    expect(localStorage.getItem(GUIDE_ACTIVE_KEY)).toBeNull();
    expect(localStorage.getItem(GUIDE_DONE_KEY)).toBe(JSON.stringify(['scope']));
  });
});

describe('where a step\'s card goes', () => {
  const card = { width: 400, height: 300 };
  const view = { width: 1440, height: 900 };

  it('beside what the step points at: right, else under, else over, else left; never off the window', () => {
    // A sidebar entry: to its right, level with it.
    expect(cardPosition({ top: 300, left: 10, width: 250, height: 56 }, card, view)).toEqual({ top: 300, left: 274 });
    // Near the bottom: still to the right, moved up to stay in the window.
    expect(cardPosition({ top: 830, left: 10, width: 250, height: 56 }, card, view)).toEqual({ top: 588, left: 274 });
    // A button at the right end of the page header: under it, kept inside the right edge.
    expect(cardPosition({ top: 82, left: 1265, width: 137, height: 56 }, card, view)).toEqual({ top: 152, left: 1028 });
    // The composer, across the bottom: over it.
    expect(cardPosition({ top: 824, left: 450, width: 980, height: 62 }, card, view)).toEqual({ top: 510, left: 450 });
    // A panel at the right, as tall as the window: to its left.
    expect(cardPosition({ top: 0, left: 880, width: 560, height: 900 }, card, view)).toEqual({ top: 12, left: 466 });
  });

  it('nowhere beside something that fills the window: the card is then a sheet', () => {
    expect(cardPosition({ top: 100, left: 20, width: 1400, height: 780 }, card, view)).toBeNull();
    expect(cardPosition({ top: 190, left: 10, width: 370, height: 454 }, { width: 366, height: 310 }, { width: 390, height: 844 })).toBeNull();
  });

  it('points at the first of its targets that is on the screen', () => {
    document.body.innerHTML = '<nav><a data-guide="nav-systems" hidden>Sistemas</a><button data-guide="menu">Menu</button></nav>';
    expect(findTarget(['[data-guide="nav-systems"]', '[data-guide="menu"]'])?.textContent).toBe('Menu');
    document.querySelector('[data-guide="nav-systems"]')?.removeAttribute('hidden');
    expect(findTarget(['[data-guide="nav-systems"]', '[data-guide="menu"]'])?.textContent).toBe('Sistemas');
    expect(findTarget(['[data-guide="gone"]'])).toBeNull();
    expect(findTarget(undefined)).toBeNull();
    document.body.innerHTML = '';
  });
});

function Page() {
  return (
    <GuideProvider language="pt-BR">
      <nav>
        {/* The sidebar's entries, as far as a step can tell: what it points at is found by `data-guide`. */}
        <span data-guide="nav-systems">Sistemas</span>
        <span data-guide="nav-campaigns">Minhas Mesas</span>
        <button type="button" data-guide="scope">
          Escopo
        </button>
      </nav>
      <GuidesMenu language="pt-BR" />
      <GuideLayer language="pt-BR" />
    </GuideProvider>
  );
}

const card = () => screen.getByRole('dialog');
const layer = () => document.querySelector('[data-guide-layer]');

describe('a guide, step by step', () => {
  it('the menu lists the guides; one starts at its first step, in a card that takes focus and points at the control', async () => {
    const user = userEvent.setup();
    render(<Page />);
    expect(layer()).toBeNull();
    const opener = screen.getByRole('button', { name: 'Guias' });
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    await user.click(opener);
    const list = screen.getByRole('group', { name: 'Guias' });
    expect(within(list).getAllByRole('button').map((button) => button.querySelector('span span')?.textContent)).toEqual(
      GUIDES.filter((guide) => guide.contextual !== true).map((guide) => ptBR.guides.items[guide.id].name),
    );
    // The guide of one part of a page is started there, by its own help button, and not from this list.
    expect(within(list).queryByRole('button', { name: /^Propostas de ontologia/ })).toBeNull();

    await user.click(within(list).getByRole('button', { name: /^Criar um sistema/ }));
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    expect(card().getAttribute('aria-modal')).toBe('false');
    expect(within(card()).getByRole('heading', { name: 'Abra «Sistemas»' })).toBeTruthy();
    expect(card().textContent).toContain('Criar um sistema · Passo 1 de 4');
    await waitFor(() => expect(document.activeElement).toBe(card()));
    await waitFor(() => expect(layer()?.querySelector<HTMLElement>('[aria-hidden="true"]')?.dataset.shown).toBe('true'));
    expect(JSON.parse(localStorage.getItem(GUIDE_ACTIVE_KEY) ?? 'null')).toEqual({ id: 'system', step: 0 });
    // The first step has no way back; a step that asks for a press can be done from the card, or skipped.
    expect(within(card()).queryByRole('button', { name: 'Voltar' })).toBeNull();
    expect(within(card()).getByRole('button', { name: 'Pular passo' })).toBeTruthy();
  });

  it('a step that asks for a press: the card\'s button does it, and the guide goes on when the address says so', async () => {
    const user = userEvent.setup();
    localStorage.setItem(GUIDE_ACTIVE_KEY, JSON.stringify({ id: 'system', step: 0 }));
    render(<Page />);
    await user.click(await within(card()).findByRole('button', { name: 'Abrir Sistemas' }));
    expect(push).toHaveBeenCalledWith('/systems');
    // The page changed (here: by hand, as the router would).
    act(() => window.history.pushState({}, '', '/systems'));
    await waitFor(() => expect(within(card()).getByRole('heading', { name: 'Crie um sistema' })).toBeTruthy());
    expect(JSON.parse(localStorage.getItem(GUIDE_ACTIVE_KEY) ?? 'null')).toEqual({ id: 'system', step: 1 });
    // "Voltar" goes back one step, which ends at once again since its page is this one.
    expect(within(card()).getByRole('button', { name: 'Voltar' })).toBeTruthy();
  });

  it('a step of another page says so and offers the way there; one done on the page itself waits and is announced', async () => {
    const user = userEvent.setup();
    localStorage.setItem(GUIDE_ACTIVE_KEY, JSON.stringify({ id: 'system', step: 2 }));
    render(<Page />);
    expect(await within(card()).findByText(ptBR.guides.elsewhere)).toBeTruthy();
    await user.click(within(card()).getByRole('button', { name: ptBR.guides.goThere }));
    expect(push).toHaveBeenCalledWith('/systems/new');

    act(() => window.history.pushState({}, '', '/systems/new'));
    await waitFor(() => expect(within(card()).getByText(ptBR.guides.waiting)).toBeTruthy());
    // No main button: the page's own "Criar sistema" is the step. It can be skipped.
    expect(within(card()).queryByRole('button', { name: ptBR.guides.goThere })).toBeNull();
    expect(within(card()).getByRole('button', { name: 'Pular passo' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Dê um nome e salve');

    // The system was created: its page ends the step.
    act(() => window.history.pushState({}, '', '/systems/0190a0b0-0000-7000-8000-000000000030'));
    await waitFor(() => expect(within(card()).getByRole('heading', { name: 'Sistema criado' })).toBeTruthy());
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('"Concluir" finishes: the guide is marked done, and one started from another page links back to it without leaving this one', async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, '', '/systems/0190a0b0-0000-7000-8000-000000000030');
    localStorage.setItem(GUIDE_ACTIVE_KEY, JSON.stringify({ id: 'system', step: 3, back: '/questions' }));
    render(
      <NotificationsProvider language="pt-BR">
        <Page />
      </NotificationsProvider>,
    );
    await user.click(await within(card()).findByRole('button', { name: 'Concluir' }));
    expect(layer()).toBeNull();
    expect(localStorage.getItem(GUIDE_ACTIVE_KEY)).toBeNull();
    expect(JSON.parse(localStorage.getItem(GUIDE_DONE_KEY) ?? '[]')).toEqual(['system']);
    expect(push).not.toHaveBeenCalled();
    const back = screen.getByRole('link', { name: 'Continuar o guia de início' });
    expect(back.getAttribute('href')).toBe('/questions');
    expect(screen.getByText('Guia «Criar um sistema» concluído. Continue o guia de início quando quiser.')).toBeTruthy();
    expect(sessionStorage.getItem(GUIDE_RETURNED_KEY)).toBe('1');
    await user.click(screen.getByRole('button', { name: 'Guias' }));
    expect(within(screen.getByRole('button', { name: /^Criar um sistema/ })).getByText('Concluído')).toBeTruthy();
  });

  it('Esc in the card, or its close button, ends the guide; the menu takes it up again from the step it was left at', async () => {
    const user = userEvent.setup();
    localStorage.setItem(GUIDE_ACTIVE_KEY, JSON.stringify({ id: 'scope', step: 1 }));
    render(<Page />);
    expect(await within(card()).findByRole('heading', { name: 'Camadas e materiais' })).toBeTruthy();
    // Under way, it is marked in the menu, and choosing it there keeps its step.
    await user.click(screen.getByRole('button', { name: 'Guias' }));
    const row = screen.getByRole('button', { name: /^Escolher de onde vêm as respostas/ });
    expect(within(row).getByText('Em andamento')).toBeTruthy();
    await user.click(row);
    expect(within(card()).getByRole('heading', { name: 'Camadas e materiais' })).toBeTruthy();

    card().focus();
    await user.keyboard('{Escape}');
    expect(layer()).toBeNull();
    expect(localStorage.getItem(GUIDE_ACTIVE_KEY)).toBeNull();
    expect(localStorage.getItem(GUIDE_DONE_KEY)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Guias' }));
    await user.click(screen.getByRole('button', { name: /^Escolher de onde vêm as respostas/ }));
    expect(within(card()).getByRole('heading', { name: 'O escopo da campanha' })).toBeTruthy();
    await user.click(within(card()).getByRole('button', { name: 'Encerrar o guia' }));
    expect(layer()).toBeNull();
  });

  it('the ontology guide runs on the pages that list proposals, points at their parts in turn, and says where it starts again when ended', async () => {
    const user = userEvent.setup();
    const ontology = GUIDES.find((guide) => guide.id === 'ontology')!;
    const system = '/systems/0190a0b0-0000-7000-8000-000000000001';
    const pages = [`/files/0190a0b0-0000-7000-8000-000000000004`, `/files/0190a0b0-0000-7000-8000-000000000004?proposals=2`, `${system}?tab=proposals`, `${system}?page=2&tab=proposals`];
    const others = [system, `${system}?tab=records`, '/files', '/systems'];
    expect(ontology.steps.map((step) => [step.id, step.targets?.[0]])).toEqual([
      ['what', 'main [data-guide="proposals-intro"]'],
      ['row', 'main [data-guide="proposals"] > li'],
      ['why', 'main [data-guide="proposals"] > li'],
      ['actions', 'main [data-guide="proposal-actions"]'],
      ['conflict', 'main [data-guide="proposals"] > li'],
      ['all', 'main [data-guide="approve-all"]'],
      ['later', 'main [data-guide="proposals-help"]'],
    ]);
    expect(ontology.steps.map((step) => pages.every((page) => step.where!.test(page)) && !others.some((page) => step.where!.test(page)))).toEqual(
      ontology.steps.map(() => true),
    );

    localStorage.setItem(GUIDE_ACTIVE_KEY, JSON.stringify({ id: 'ontology', step: 0 }));
    render(
      <NotificationsProvider language="pt-BR">
        <Page />
      </NotificationsProvider>,
    );
    expect(await within(card()).findByRole('heading', { name: 'O que são estas propostas' })).toBeTruthy();
    await user.click(within(card()).getByRole('button', { name: 'Encerrar o guia' }));
    expect(layer()).toBeNull();
    expect(await screen.findByText('Guia encerrado. «Como funciona?» o abre de novo quando você quiser.')).toBeTruthy();
  });

  it('steps aside while a modal dialog is open over the page', async () => {
    localStorage.setItem(GUIDE_ACTIVE_KEY, JSON.stringify({ id: 'scope', step: 0 }));
    render(<Page />);
    await screen.findByRole('dialog');
    const modal = document.createElement('dialog');
    modal.setAttribute('open', '');
    // jsdom knows no `:modal`: the layer asks the dialog itself.
    Object.defineProperty(modal, 'matches', { value: (selector: string) => selector === ':modal' || HTMLElement.prototype.matches.call(modal, selector) });
    document.body.append(modal);
    await waitFor(() => expect(layer()?.hasAttribute('hidden')).toBe(true));
    modal.remove();
    await waitFor(() => expect(layer()?.hasAttribute('hidden')).toBe(false));
  });

  it('opens its list when asked from elsewhere (the account menu\'s "Guias", on a phone)', async () => {
    render(<Page />);
    act(() => {
      window.dispatchEvent(new Event(GUIDES_OPEN));
    });
    expect(screen.getByRole('button', { name: 'Guias' }).getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Criar um sistema'));
  });

  it('outside the shell there are no guides, and asking for one does nothing', () => {
    function Probe() {
      const guides = useGuides();
      return (
        <button type="button" onClick={() => guides.start('system')}>
          {guides.place === null ? 'none' : guides.place.id}
        </button>
      );
    }
    render(<Probe />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').textContent).toBe('none');
    expect(localStorage.getItem(GUIDE_ACTIVE_KEY)).toBeNull();
  });
});

describe('the line along the top while a page loads', () => {
  const link = (attributes: Record<string, string>) => {
    const anchor = document.createElement('a');
    for (const [name, value] of Object.entries(attributes)) {
      anchor.setAttribute(name, value);
    }
    return anchor;
  };
  const press = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
  const here = new URL('http://localhost:3000/questions?page=2');

  it('starts for a link to another page of the app, in this tab', () => {
    expect(startsNavigation(link({ href: '/systems' }), press, here)).toBe(true);
    expect(startsNavigation(link({ href: '/questions?page=3' }), press, here)).toBe(true);
    expect(startsNavigation(link({ href: '/questions' }), press, here)).toBe(true);
    expect(startsNavigation(link({ href: 'http://localhost:3000/files', target: '_self' }), press, here)).toBe(true);
  });

  it('does not start for this page, another site, a new tab, a download, or a press that opens elsewhere', () => {
    expect(startsNavigation(link({ href: '/questions?page=2' }), press, here)).toBe(false);
    expect(startsNavigation(link({ href: '/questions?page=2#top' }), press, here)).toBe(false);
    expect(startsNavigation(link({ href: '#content' }), press, here)).toBe(false);
    expect(startsNavigation(link({ href: '' }), press, here)).toBe(false);
    expect(startsNavigation(link({}), press, here)).toBe(false);
    expect(startsNavigation(link({ href: 'https://example.org/' }), press, here)).toBe(false);
    expect(startsNavigation(link({ href: 'mailto:someone@example.org' }), press, here)).toBe(false);
    expect(startsNavigation(link({ href: '/systems', target: '_blank' }), press, here)).toBe(false);
    expect(startsNavigation(link({ href: '/files/x/download', download: '' }), press, here)).toBe(false);
    for (const other of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
      expect(startsNavigation(link({ href: '/systems' }), { ...press, ...other }, here), JSON.stringify(other)).toBe(false);
    }
  });

  it('shows after a moment, fills when the page is there, and leaves; a page that is there at once shows nothing', () => {
    vi.useFakeTimers();
    const { container } = render(<NavigationProgress />);
    const line = container.firstElementChild as HTMLElement;
    expect(line.getAttribute('aria-hidden')).toBe('true');
    expect(line.dataset.phase).toBe('idle');

    act(() => {
      window.dispatchEvent(new Event(PROGRESS_START));
      vi.advanceTimersByTime(100);
    });
    expect(line.dataset.phase).toBe('idle');
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(line.dataset.phase).toBe('loading');
    act(() => {
      window.dispatchEvent(new Event(PROGRESS_END));
    });
    expect(line.dataset.phase).toBe('done');
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(line.dataset.phase).toBe('idle');

    // There at once: nothing flashes.
    act(() => {
      window.dispatchEvent(new Event(PROGRESS_START));
      vi.advanceTimersByTime(60);
      window.dispatchEvent(new Event(PROGRESS_END));
      vi.advanceTimersByTime(500);
    });
    expect(line.dataset.phase).toBe('idle');

    // A link: the line starts with the press and ends when the address is another one.
    const anchor = link({ href: '/systems' });
    anchor.addEventListener('click', (event) => event.preventDefault());
    document.body.append(anchor);
    act(() => {
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      vi.advanceTimersByTime(200);
    });
    // A handler of the app took the press for itself (preventDefault): no page is on its way.
    expect(line.dataset.phase).toBe('idle');
    anchor.remove();

    // One that never ends (a cancelled request) leaves on its own.
    act(() => {
      window.dispatchEvent(new Event(PROGRESS_START));
      vi.advanceTimersByTime(200);
    });
    expect(line.dataset.phase).toBe('loading');
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(line.dataset.phase).toBe('idle');
  });

  it('a page change made from code says when it began and when it is done', async () => {
    const events: string[] = [];
    const heard = (event: Event) => events.push(event.type);
    window.addEventListener(PROGRESS_START, heard);
    window.addEventListener(PROGRESS_END, heard);
    let release: () => void = () => undefined;
    function Probe() {
      const [pending, go] = useProgress();
      return (
        <button
          type="button"
          aria-busy={pending}
          onClick={() =>
            go(async () => {
              await new Promise<void>((resolve) => {
                release = resolve;
              });
            })
          }
        >
          go
        </button>
      );
    }
    render(<Probe />);
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(screen.getByRole('button').getAttribute('aria-busy')).toBe('true'));
    expect(events).toEqual([PROGRESS_START]);
    await act(async () => {
      release();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByRole('button').getAttribute('aria-busy')).toBe('false'));
    expect(events).toEqual([PROGRESS_START, PROGRESS_END]);
    window.removeEventListener(PROGRESS_START, heard);
    window.removeEventListener(PROGRESS_END, heard);
  });
});

describe('the submit button that turns while its form is sent', () => {
  it('a form sent to a Server Action: busy and not pressable until it answers', async () => {
    let answer: () => void = () => undefined;
    const action = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          answer = resolve;
        }),
    );
    render(
      <form action={action}>
        <SubmitButton variant="danger" data-mark="x">
          Excluir conta
        </SubmitButton>
      </form>,
    );
    const button = screen.getByRole('button', { name: 'Excluir conta' }) as HTMLButtonElement;
    expect([button.type, button.dataset.variant, button.dataset.mark, button.disabled]).toEqual(['submit', 'danger', 'x', false]);
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBe('true'));
    expect(button.disabled).toBe(true);
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer();
      await Promise.resolve();
    });
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBeNull());
    expect(button.disabled).toBe(false);
  });

  it('a form posted to an address ("Continuar com Google"): busy from the press, never disabled, pressed once', async () => {
    const submitted = vi.fn((event: Event) => event.preventDefault());
    render(
      <form method="post" action="/sign-in/google" ref={(form) => form?.addEventListener('submit', submitted)}>
        <SubmitButton native>Continuar com Google</SubmitButton>
      </form>,
    );
    const button = screen.getByRole('button', { name: 'Continuar com Google' }) as HTMLButtonElement;
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBe('true'));
    expect(submitted).toHaveBeenCalledTimes(1);
    // A disabled button would not be sent with its form: it only says it cannot be pressed, and ignores the press.
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(submitted).toHaveBeenCalledTimes(1);
    // Back from the page the form led to: ready again.
    act(() => {
      window.dispatchEvent(new Event('pageshow'));
    });
    expect(button.getAttribute('aria-busy')).toBeNull();
  });
});
