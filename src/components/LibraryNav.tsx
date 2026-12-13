'use client';

import { usePathname } from 'next/navigation';

import { Tabs } from './PageHeader';
import { LIBRARY_ENTRIES, type LibraryEntryKey } from './shell-entries';

export type LibraryNavProps = {
  /** The navigation's spoken name, "Páginas da biblioteca". */
  readonly label: string;
  /** Each library page's name, in the interface's language. */
  readonly entries: Readonly<Record<LibraryEntryKey, string>>;
};

/**
 * The library's pages, side by side (chat sidebar, 2026-12-10): at the top of each of the five library lists (the
 * tables, the systems, the characters, the artifacts, the files), a row of tabs on a rule that lead to all five, the current one marked
 * (tabs, as a page's sections are, so they are not taken for the filter chips of the list under the title). The library
 * left the sidebar for the profile menu, so from one of its lists the others are one press away without opening the
 * menu again. On any other page (a system's own page, a form, a conversation) it shows nothing: those pages have their
 * way back to their list.
 */
export function LibraryNav({ label, entries }: LibraryNavProps) {
  const pathname = usePathname();
  if (!LIBRARY_ENTRIES.some(({ href }) => href === pathname)) {
    return null;
  }
  return (
    <Tabs
      label={label}
      guided={false}
      tabs={LIBRARY_ENTRIES.map(({ key, href }) => ({ key, href, label: entries[key], current: href === pathname }))}
    />
  );
}
