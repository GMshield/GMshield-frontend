import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let pathname = '/questions';
let search: string | null = null;
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useSearchParams: () => (search === null ? null : new URLSearchParams(search)),
}));

const { SpendingNotice } = await import('@/components/SpendingNotice');

const UNTIL = '2027-01-01T00:00:00Z';
const PT = 'AtençãoO teto de gasto com IA deste mês foi atingido: todas as contas usam o modelo leve até 31 de dez., 21:00 (horário de Brasília), ou até o teto aumentar.';
const EN = "WarningThis month's AI spending ceiling was reached: every account uses the lightweight model until Dec 31, 21:00 (Brasília time), or until the ceiling is raised.";
const none = { until: null };
const reached = { until: UNTIL };

const fetched = vi.fn<typeof fetch>();
const answering = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const text = () => screen.queryByRole('status')?.textContent ?? null;
const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});
async function setVisibility(state: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await settle();
}

beforeEach(() => {
  pathname = '/questions';
  search = null;
  fetched.mockReset();
  vi.stubGlobal('fetch', fetched);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the spending notice (Story 9.10)', () => {
  it('says the ceiling was reached, the model and the end, in both languages, and nothing while it is not', async () => {
    const { rerender, container } = render(<SpendingNotice spending={reached} language="pt-BR" />);
    expect(text()).toBe(PT);
    rerender(<SpendingNotice spending={reached} language="en" />);
    expect(text()).toBe(EN);
    rerender(<SpendingNotice spending={none} language="en" />);
    expect(container.innerHTML).toBe('');
    rerender(<SpendingNotice spending={{ until: 'not a moment' }} language="en" />);
    expect(container.innerHTML).toBe('');
    await settle();
    // What the layout read is not read again on a load.
    expect(fetched).not.toHaveBeenCalled();
  });

  it('appears and goes on a change of page', async () => {
    const { rerender } = render(<SpendingNotice spending={none} language="pt-BR" />);
    fetched.mockImplementation(() => answering({ ceilingReachedUntil: UNTIL }));
    pathname = '/files';
    rerender(<SpendingNotice spending={none} language="pt-BR" />);
    await settle();
    expect(text()).toBe(PT);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched.mock.calls[0]![0]).toBe('/api/v1/spending');

    fetched.mockImplementation(() => answering({ ceilingReachedUntil: null }));
    pathname = '/rules';
    rerender(<SpendingNotice spending={none} language="pt-BR" />);
    await settle();
    expect(text()).toBeNull();
  });

  it('a change of the query alone is a change of page', async () => {
    search = 'tab=materials';
    const { rerender } = render(<SpendingNotice spending={none} language="pt-BR" />);
    fetched.mockImplementation(() => answering({ ceilingReachedUntil: UNTIL }));
    search = 'tab=materials&page=2';
    rerender(<SpendingNotice spending={none} language="pt-BR" />);
    await settle();
    expect(text()).toBe(PT);
    expect(fetched).toHaveBeenCalledTimes(1);
    // The same address again reads nothing.
    rerender(<SpendingNotice spending={none} language="pt-BR" />);
    await settle();
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('reads again when the tab becomes visible, and not when it is hidden', async () => {
    render(<SpendingNotice spending={none} language="pt-BR" />);
    fetched.mockImplementation(() => answering({ ceilingReachedUntil: UNTIL }));
    await setVisibility('hidden');
    expect(fetched).not.toHaveBeenCalled();
    await setVisibility('visible');
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(text()).toBe(PT);
  });

  it('a new reading of the layout replaces what was read, also one equal to the first', async () => {
    const { rerender } = render(<SpendingNotice spending={none} language="pt-BR" />);
    fetched.mockImplementation(() => answering({ ceilingReachedUntil: UNTIL }));
    pathname = '/administration/limits';
    rerender(<SpendingNotice spending={none} language="pt-BR" />);
    await settle();
    expect(text()).toBe(PT);
    // The save in "Limites" raised the ceiling: the layout reads null again.
    rerender(<SpendingNotice spending={{ until: null }} language="pt-BR" />);
    expect(text()).toBeNull();
    rerender(<SpendingNotice spending={{ until: UNTIL }} language="pt-BR" />);
    expect(text()).toBe(PT);
    // The layout's readings start no reading of their own.
    await settle();
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(text()).toBe(PT);
  });

  it('an older reading still on its way never replaces a newer one', async () => {
    const answers: ((response: Response) => void)[] = [];
    fetched.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const { rerender } = render(<SpendingNotice spending={reached} language="pt-BR" />);
    pathname = '/files';
    rerender(<SpendingNotice spending={reached} language="pt-BR" />);
    pathname = '/rules';
    rerender(<SpendingNotice spending={reached} language="pt-BR" />);
    expect(answers).toHaveLength(2);
    answers[1]!(new Response(JSON.stringify({ ceilingReachedUntil: null })));
    await settle();
    answers[0]!(new Response(JSON.stringify({ ceilingReachedUntil: UNTIL })));
    await settle();
    expect(text()).toBeNull();

    pathname = '/files';
    rerender(<SpendingNotice spending={reached} language="pt-BR" />);
    rerender(<SpendingNotice spending={{ until: null }} language="pt-BR" />);
    answers[2]!(new Response(JSON.stringify({ ceilingReachedUntil: UNTIL })));
    await settle();
    expect(text()).toBeNull();
  });

  it('a failed reading shows no notice', async () => {
    for (const failure of [() => Promise.reject(new TypeError('offline')), () => answering({ code: 'x' }, 500), () => answering(null), () => Promise.resolve(new Response('not json'))]) {
      pathname = '/questions';
      const { rerender } = render(<SpendingNotice spending={reached} language="pt-BR" />);
      expect(text()).toBe(PT);
      fetched.mockImplementation(failure);
      pathname = '/files';
      rerender(<SpendingNotice spending={reached} language="pt-BR" />);
      await settle();
      expect(text()).toBeNull();
      cleanup();
    }
  });

  it('closed, it stays closed on other pages and comes back on the next full load', async () => {
    const { rerender } = render(<SpendingNotice spending={reached} language="pt-BR" />);
    await userEvent.click(screen.getByRole('button', { name: 'Dispensar aviso' }));
    expect(text()).toBeNull();
    fetched.mockImplementation(() => answering({ ceilingReachedUntil: UNTIL }));
    pathname = '/files';
    rerender(<SpendingNotice spending={reached} language="pt-BR" />);
    await settle();
    rerender(<SpendingNotice spending={{ until: UNTIL }} language="pt-BR" />);
    expect(text()).toBeNull();
    // Also after a failed reading took it away and a later one brings it again.
    fetched.mockImplementation(() => answering({ code: 'x' }, 500));
    pathname = '/rules';
    rerender(<SpendingNotice spending={reached} language="pt-BR" />);
    await settle();
    fetched.mockImplementation(() => answering({ ceilingReachedUntil: UNTIL }));
    pathname = '/systems';
    rerender(<SpendingNotice spending={reached} language="pt-BR" />);
    await settle();
    expect(text()).toBeNull();
    cleanup();
    render(<SpendingNotice spending={reached} language="pt-BR" />);
    expect(text()).toBe(PT);
  });
});
