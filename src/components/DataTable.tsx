'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import { translator, type Language } from '@/messages';
import { pageHref } from '@/paging';
import { DEFAULT_VIEW, viewCookieLine, viewsIn, type ListView, type ViewList } from '@/view-cookie';

import styles from './DataTable.module.css';
import type { ListPaging } from './ItemList';
import { Pager } from './Pager';
import { ViewMenu } from './ViewMenu';
import { useProgress } from './useProgress';

/** A column: its heading, and whether it holds numbers (right-aligned, so they can be compared). */
export type TableColumn = { readonly key: string; readonly label: string; readonly numeric?: boolean };

/** A row: one cell per column, in the columns' order. The first one names the row. */
export type TableRow = { readonly id: string; readonly cells: readonly ReactNode[] };

export type DataTableProps = {
  /** The table's accessible name. */
  readonly label: string;
  readonly columns: readonly TableColumn[];
  /** The rows of the page shown, read by the server. */
  readonly rows: readonly TableRow[];
  /** Where those rows stand in the whole list. */
  readonly pages: ListPaging;
  /** Which list this is, for the rows a page holds and the spacing, kept in the view cookie. */
  readonly viewKey: ViewList;
  readonly view?: ListView;
  readonly language: Language;
  /** What sits at the left of the toolbar, such as the filters. */
  readonly toolbar?: ReactNode;
};

/**
 * A paged table, one column per value (Story 9.5). It has the toolbar, the pager and the "Exibição" menu of `ItemList`,
 * without the layout. When it is wider than the page it scrolls sideways inside its own frame; the page itself never
 * does.
 */
export function DataTable({ label, columns, rows, pages, viewKey, view: initialView = DEFAULT_VIEW, language, toolbar }: DataTableProps) {
  const router = useRouter();
  const [, go] = useProgress();
  const t = translator(language);
  const [view, setView] = useState(initialView);
  const { paging, path, query, field } = pages;
  const change = (next: ListView) => {
    setView(next);
    // The other lists keep what the cookie already holds for them.
    document.cookie = viewCookieLine({ ...viewsIn(document.cookie), [viewKey]: next });
    if (next.size !== view.size) {
      // Another number of rows a page: the server cuts the pages again, from the first one.
      // Run as one tracked change: the line along the top shows until the new pages are there.
      go(() => {
        if (paging.page > 1) {
          router.replace(pageHref(path, query ?? {}, 1, field));
        } else {
          router.refresh();
        }
      });
    }
  };
  return (
    <>
      <div className={styles.toolbar}>
        <div className={styles.toolbarStart}>{toolbar}</div>
        <div className={styles.toolbarEnd}>
          <Pager paging={paging} path={path} query={query} field={field} language={language} label={t('paging.labelTop')} compact />
          <ViewMenu view={view} language={language} layouts={false} sizes onChange={change} />
        </div>
      </div>
      <div className={styles.frame}>
        <table className={styles.table} aria-label={label} data-density={view.density}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col" className={styles.heading} data-numeric={column.numeric ? 'true' : undefined}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={styles.row}>
                {columns.map((column, index) =>
                  index === 0 ? (
                    <th key={column.key} scope="row" className={styles.name}>
                      {row.cells[index]}
                    </th>
                  ) : (
                    <td key={column.key} className={styles.cell} data-numeric={column.numeric ? 'true' : undefined}>
                      {row.cells[index]}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager paging={paging} path={path} query={query} field={field} language={language} />
    </>
  );
}
