import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const { RateGate } = await import('@/components/RateGate');
const { ErrorScreen } = await import('@/components/ErrorScreen');
const { default: RootError } = await import('@/app/error');
const { default: SignedInError } = await import('@/app/(signed-in)/error');
const { useUnsavedCheck, CHECK_POLL_MS } = await import('@/components/artifacts/useUnsavedCheck');
type CheckCalls = import('@/client/unsavedCheck').CheckCalls<string, { id: string; state: 'pending' | 'done' | 'failed' }>;

const problem = { status: 429, category: 'limit', code: 'limit.request_rate', params: { limit: 'request_rate', retryAfterSeconds: 4 } };

afterEach(() => {
  cleanup();
  router.refresh.mockClear();
  vi.useRealTimers();
});

describe('RateGate (Story 9.4)', () => {
  it('with nothing shown before, says the seconds and tries again only on the button', () => {
    vi.useFakeTimers();
    render(<RateGate refused={{ seconds: 4, at: 1 }} language="pt-BR" />);
    expect(screen.getByRole('heading').textContent).toBe('Muitas requisições. Tente de novo em 4 segundos.');
    expect(screen.queryByRole('link')).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(router.refresh).not.toHaveBeenCalled();
    act(() => screen.getByRole('button', { name: 'Tentar de novo' }).click());
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it('keeps a shell already shown and asks for it again after the wait, as often as it is refused', () => {
    vi.useFakeTimers();
    const { rerender } = render(<RateGate refused={null} language="en"><input aria-label="typed" /></RateGate>);
    const field = screen.getByLabelText<HTMLInputElement>('typed');
    field.value = 'text';
    rerender(<RateGate refused={{ seconds: 4, at: 1 }} language="en" />);
    expect(screen.getByLabelText('typed')).toBe(field);
    vi.advanceTimersByTime(3_999);
    expect(router.refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    rerender(<RateGate refused={{ seconds: 4, at: 2 }} language="en" />);
    vi.advanceTimersByTime(4_000);
    expect(router.refresh).toHaveBeenCalledTimes(2);
    rerender(<RateGate refused={null} language="en"><p>new</p></RateGate>);
    expect(screen.getByText('new')).toBeTruthy();
  });
});

describe('the error screen (Story 9.4)', () => {
  it.each([['root', RootError], ['signed-in', SignedInError]])('the %s error.tsx says the wait of its digest, with no home link', (_name, PageError) => {
    const retry = vi.fn();
    render(<PageError error={{ digest: 'gmshield-rate-6' }} retry={retry} />);
    expect(screen.getByRole('heading').textContent).toBe('Muitas requisições. Tente de novo em 6 segundos.');
    expect(screen.queryByRole('link')).toBeNull();
    act(() => screen.getByRole('button', { name: 'Tentar de novo' }).click());
    expect(retry).toHaveBeenCalledOnce();
  });

  it('without a wait, is the one of any failure', () => {
    render(<ErrorScreen retry={() => undefined} language="pt-BR" />);
    expect(screen.queryByText(/Muitas requisições/)).toBeNull();
    expect(screen.getByRole('link')).toBeTruthy();
  });
});

describe('a check of content not saved yet (Story 9.4)', () => {
  function Check({ calls }: { readonly calls: CheckCalls }) {
    const check = useUnsavedCheck<string, { id: string; state: 'pending' | 'done' | 'failed' }>('campaign', calls);
    return (
      <button type="button" onClick={() => void check.start('typed')}>
        {check.view?.kind ?? 'none'}
      </button>
    );
  }

  it('refused, waits as told and goes on, both to start and to read', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const start = vi.fn<CheckCalls['start']>().mockResolvedValueOnce({ ok: false, status: 429, problem }).mockResolvedValue({ ok: true, id: 'c' });
    const read = vi.fn<CheckCalls['read']>().mockResolvedValueOnce({ ok: false, status: 429, problem }).mockResolvedValue({ ok: true, check: { id: 'c', state: 'done' } });
    render(<Check calls={{ start, read }} />);
    const button = screen.getByRole('button');
    act(() => button.click());
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(start).toHaveBeenCalledTimes(1);
    expect(button.textContent).toBe('pending');
    await act(() => vi.advanceTimersByTimeAsync(1_000 + CHECK_POLL_MS + 100));
    expect(start).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(4_000 + CHECK_POLL_MS + 100));
    await waitFor(() => expect(button.textContent).toBe('done'));
  });
});
