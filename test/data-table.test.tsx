import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const router = { refresh: vi.fn(), replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const { DEFAULT_VIEW, DEFAULT_VIEWS, VIEW_COOKIE, viewCookieLine, viewsValue } = await import('@/view-cookie');
const { DataTable } = await import('@/components/DataTable');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const table = (page: number) => (
  <DataTable
    label="Contas"
    columns={[
      { key: 'name', label: 'Conta' },
      { key: 'count', label: 'Perguntas', numeric: true },
    ]}
    rows={[{ id: 'a', cells: ['ana', '3'] }]}
    pages={{ paging: { page, pages: 3, total: 30, from: 1, to: 10 }, path: '/x', query: { tier: 'ordinary' } }}
    viewKey="accounts"
    language="pt-BR"
  />
);

describe('DataTable (Story 9.5)', () => {
  it('names its rows and columns, and marks the numbers', () => {
    render(table(1));
    expect(screen.getByRole('table', { name: 'Contas' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'ana' })).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Conta', 'Perguntas']);
    expect(screen.getByRole('cell', { name: '3' }).dataset.numeric).toBe('true');
  });

  it('offers the spacing and the rows a page, not the layout, and starts again from the first page', () => {
    render(table(2));
    fireEvent.click(screen.getByRole('button', { name: 'Exibição' }));
    expect(screen.queryByText('Grade')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: '20' }));
    expect(router.replace).toHaveBeenCalledWith('/x?tier=ordinary');
    cleanup();
    render(table(1));
    fireEvent.click(screen.getByRole('radio', { name: '50', hidden: true }));
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it('a change of spacing asks nothing', () => {
    render(table(1));
    fireEvent.click(screen.getByRole('radio', { name: 'Compacto', hidden: true }));
    expect(screen.getByRole('table').dataset.density).toBe('compact');
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('keeps the choice in the view cookie, and the other lists as they were', () => {
    const before = { ...DEFAULT_VIEWS, files: { ...DEFAULT_VIEW, layout: 'grid' as const, size: 50 as const } };
    const write = vi.spyOn(document, 'cookie', 'set');
    const read = vi.spyOn(document, 'cookie', 'get').mockReturnValue(`${VIEW_COOKIE}=${viewsValue(before)}`);
    try {
      render(table(1));
      fireEvent.click(screen.getByRole('radio', { name: 'Compacto', hidden: true }));
      expect(write).toHaveBeenCalledExactlyOnceWith(viewCookieLine({ ...before, accounts: { ...DEFAULT_VIEW, density: 'compact' } }));
    } finally {
      write.mockRestore();
      read.mockRestore();
    }
  });
});
