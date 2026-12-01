import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The card's download status refreshes the page while the export is still there: every router.refresh is counted.
const refresh = vi.fn();
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh, push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));

const { DataExportCard } = await import('@/components/DataExportCard');
const { DOWNLOADED_KEY, FILL_DELAY_MS, REFRESH_WINDOW_MS, parseClick } = await import('@/components/ExportDownload');
const { REFRESH_MS } = await import('@/components/useRefreshWhileMoving');

type Language = 'pt-BR' | 'en';
type Export = { id: string; state: 'preparing' | 'ready' | 'failed'; expiresAt: string; sizeBytes: number | null };

const EXPORT_ID = '0190a0b0-0000-7000-8000-0000000000e1';
const OTHER_ID = '0190a0b0-0000-7000-8000-0000000000ff';
const READY: Export = { id: EXPORT_ID, state: 'ready', expiresAt: '2026-12-02T12:00:00Z', sizeBytes: 1_234_567 };
const FILE = `/api/v1/account/exports/${EXPORT_ID}/file`;
const LINK = 'Baixar exportação (ZIP, 1,2 MB)';
const PT = {
  downloading: 'Baixando a exportação… ela é removida do servidor quando o download termina.',
  again: 'O download falhou? Baixar de novo',
  removed: 'A exportação foi removida do servidor. Se o download não terminou, prepare outra.',
};

/** The card as the Account page renders it: the export (null for none) and no original to list. */
function card(exported: Export | null, language: Language = 'pt-BR') {
  const paging = { page: 1, pages: 1, total: 0, from: 0, to: 0 };
  return (
    <DataExportCard
      exported={{ ok: true, data: exported }}
      originals={{ ok: true, rows: [], paging, path: '/account', field: 'originals' }}
      action={async () => undefined}
      fileHref={(id) => `/api/v1/account/exports/${id}/file`}
      language={language}
    />
  );
}

/** A click on a link that the browser would follow: the test keeps jsdom from navigating, after React has seen it. */
function click(link: HTMLElement): void {
  const stop = (event: Event) => event.preventDefault();
  globalThis.addEventListener('click', stop);
  try {
    fireEvent.click(link);
  } finally {
    globalThis.removeEventListener('click', stop);
  }
  advance(0);
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** The text of the card's "removida" status, when it is in the page. */
function removedLine(container: HTMLElement): string | null | undefined {
  return container.querySelector('[data-export-downloaded]')?.textContent;
}

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
  sessionStorage.clear();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the "Exportar dados" card after a download (Story 8.6 part C)', () => {
  it('a click replaces the link with the status, keeps a retry link, remembers the export and refreshes', () => {
    const { container } = render(card(READY));
    const status = container.querySelector('[data-export-download]')!;
    // The status is in the page before the click, empty, so a screen reader reads it when it fills.
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toBe('');
    const link = screen.getByRole('link', { name: LINK });
    link.focus();

    click(link);

    expect(screen.queryByRole('link', { name: LINK })).toBeNull();
    expect(status.textContent).toBe(PT.downloading);
    const again = screen.getByRole('link', { name: PT.again });
    expect(again.getAttribute('href')).toBe(FILE);
    expect(again.hasAttribute('download')).toBe(true);
    // The link the reader pressed went: the focus is on the one that replaced it.
    expect(document.activeElement).toBe(again);
    expect(parseClick(sessionStorage.getItem(DOWNLOADED_KEY))?.id).toBe(EXPORT_ID);

    expect(refresh).not.toHaveBeenCalled();
    advance(REFRESH_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
    advance(REFRESH_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('stops refreshing 30 minutes after the click; a reload does not restart it; the retry link does', () => {
    render(card(READY));
    click(screen.getByRole('link', { name: LINK }));
    advance(REFRESH_WINDOW_MS);
    const during = refresh.mock.calls.length;
    expect(during).toBeGreaterThan(300);
    advance(10 * REFRESH_MS);
    expect(refresh).toHaveBeenCalledTimes(during);
    // The status and the retry link stay.
    expect(screen.getByRole('status').textContent).toBe(PT.downloading);

    // A reload past the window (the clock of the remembered click moved back by the window): still the status, and
    // no refresh.
    cleanup();
    refresh.mockClear();
    const kept = parseClick(sessionStorage.getItem(DOWNLOADED_KEY))!;
    sessionStorage.setItem(DOWNLOADED_KEY, JSON.stringify({ id: kept.id, at: Date.now() - REFRESH_WINDOW_MS }));
    render(card(READY));
    expect(screen.getByRole('status').textContent).toBe(PT.downloading);
    advance(0);
    advance(10 * REFRESH_MS);
    expect(refresh).not.toHaveBeenCalled();

    // A retry starts a new window.
    click(screen.getByRole('link', { name: PT.again }));
    advance(REFRESH_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('a cut download: while the export is still ready, the status and the retry link stay, after a reload too', () => {
    const { rerender } = render(card(READY));
    click(screen.getByRole('link', { name: LINK }));
    // The refreshed page still finds the export ready.
    rerender(card(READY));
    expect(screen.getByRole('status').textContent).toBe(PT.downloading);
    expect(screen.getByRole('link', { name: PT.again })).toBeTruthy();
    click(screen.getByRole('link', { name: PT.again }));
    expect(screen.getByRole('status').textContent).toBe(PT.downloading);

    // A reload: the tab remembers the click.
    cleanup();
    render(card(READY));
    expect(screen.getByRole('status').textContent).toBe(PT.downloading);
    expect(screen.queryByRole('link', { name: LINK })).toBeNull();
  });

  it('another export than the clicked one starts plain and does not refresh', () => {
    const { rerender } = render(card(READY));
    click(screen.getByRole('link', { name: LINK }));
    rerender(card({ ...READY, id: OTHER_ID }));
    expect(screen.getByRole('link', { name: LINK })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
    refresh.mockClear();
    advance(2 * REFRESH_MS);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('once the export is gone: the "removida" line above "Preparar exportação", empty first, then filled, once', () => {
    const { rerender, container } = render(card(READY));
    click(screen.getByRole('link', { name: LINK }));

    // The refreshed page finds no export (delivered or expired).
    rerender(card(null));
    // The live region is in the page empty first, then filled.
    expect(removedLine(container)).toBe('');
    advance(FILL_DELAY_MS);
    const line = screen.getByRole('status');
    expect(line.textContent).toBe(PT.removed);
    const prepare = screen.getByRole('button', { name: 'Preparar exportação' });
    expect(line.compareDocumentPosition(prepare) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Taken: the tab forgets the click, and the page stops refreshing.
    expect(sessionStorage.getItem(DOWNLOADED_KEY)).toBeNull();
    refresh.mockClear();
    advance(3 * REFRESH_MS);
    expect(refresh).not.toHaveBeenCalled();
    rerender(card(null));
    expect(removedLine(container)).toBe(PT.removed);

    // A reload of the page: the plain state.
    cleanup();
    const reloaded = render(card(null));
    advance(FILL_DELAY_MS);
    expect(removedLine(reloaded.container)).toBe('');
    expect(screen.getByRole('button', { name: 'Preparar exportação' })).toBeTruthy();
  });

  it('with no click in this tab: the plain state, no "removida" line and no refresh', () => {
    const { container } = render(card(null));
    advance(FILL_DELAY_MS);
    expect(removedLine(container)).toBe('');
    expect(screen.queryByText(PT.removed)).toBeNull();
    expect(screen.getByRole('button', { name: 'Preparar exportação' })).toBeTruthy();

    // Another export remembered than the one shown: its link stays.
    cleanup();
    sessionStorage.setItem(DOWNLOADED_KEY, JSON.stringify({ id: OTHER_ID, at: Date.now() }));
    render(card(READY));
    expect(screen.getByRole('link', { name: LINK })).toBeTruthy();
    advance(2 * REFRESH_MS);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('when the browser keeps no storage: the status after the click, then the plain state', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    const { rerender, container } = render(card(READY));
    click(screen.getByRole('link', { name: LINK }));
    expect(screen.getByRole('status').textContent).toBe(PT.downloading);

    rerender(card(null));
    advance(FILL_DELAY_MS);
    expect(removedLine(container)).toBe('');
    expect(screen.getByRole('button', { name: 'Preparar exportação' })).toBeTruthy();
  });

  it('in English', () => {
    const { rerender, container } = render(card(READY, 'en'));
    click(screen.getByRole('link', { name: 'Download export (ZIP, 1.2 MB)' }));
    expect(screen.getByRole('status').textContent).toBe(
      'Downloading the export… it is removed from the server when the download finishes.',
    );
    expect(screen.getByRole('link', { name: 'Did the download fail? Download again' })).toBeTruthy();
    rerender(card(null, 'en'));
    advance(FILL_DELAY_MS);
    expect(removedLine(container)).toBe(
      'The export was removed from the server. If the download did not finish, prepare another one.',
    );
    expect(screen.getByRole('button', { name: 'Prepare export' })).toBeTruthy();
  });
});
