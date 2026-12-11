'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useId, useMemo, type ReactNode } from 'react';

import styles from './AccountMenu.module.css';
import { GUIDES_OPEN } from './guides/guides';
import { NamedIcon } from './Icons';
import { LinkPending } from './LinkPending';
import { onEntry } from './shell-entries';
import { useDisclosure } from './useDisclosure';

export type AccountMenuProps = {
  /** The GM's username: its first letter marks the button. */
  readonly username: string;
  /** The button's spoken name, "Conta de mestre_ana". */
  readonly label: string;
  /** The menu's spoken name, "Conta e preferências". */
  readonly title: string;
  /** The menu's content, rendered by the server: who is signed in, the preferences, the way out. */
  readonly children: ReactNode;
};

/**
 * A row of the profile menu that leads to a page (chat sidebar, 2026-12-10): an icon, then the page's name, from the
 * left; it is marked as the current page on that page and on every page below it ("Sistemas" on a system's page), and
 * shows a spinner at its end while the page is on its way. `guide` is the name a guide's step finds it by.
 */
export function AccountMenuLink({ href, guide, children }: { readonly href: string; readonly guide?: string; readonly children: ReactNode }) {
  const pathname = usePathname();
  return (
    <Link href={href} className={styles.item} data-guide={guide} aria-current={onEntry(pathname, href) ? 'page' : undefined}>
      <span className={styles.itemName}>{children}</span>
      <LinkPending />
    </Link>
  );
}

/**
 * Closes the profile menu and puts focus on its button, for a row that opens something over the page (the guided
 * upload); nothing outside a menu.
 */
const CloseMenu = createContext<() => void>(() => undefined);

/**
 * A row of the profile menu that does something rather than lead to a page ("Adicionar Arquivo" opens the guided
 * upload): it looks as the links do, and closes the menu before it acts, so the menu is not left open behind a dialog.
 */
export function AccountMenuButton({ guide, onPress, children }: { readonly guide?: string; readonly onPress: () => void; readonly children: ReactNode }) {
  const close = useContext(CloseMenu);
  return (
    <button
      type="button"
      className={`${styles.item} ${styles.itemButton}`}
      data-guide={guide}
      aria-haspopup="dialog"
      onClick={() => {
        close();
        onPress();
      }}
    >
      <span className={styles.itemName}>{children}</span>
    </button>
  );
}

/**
 * The account menu (usability pass, 2026-11-21): a round button at the right end of the bar above the page, where an
 * account control is expected, that shows the account, the theme and the language, and "Sair" in a panel under it. It
 * replaces the menu that opened under the logo and pushed the sidebar's entries down. Esc, with focus in the button or
 * the panel, closes it and gives focus back to the button; a press outside closes it too. A choice of theme or
 * language applies at once and leaves the panel open, showing the new choice. Story 8.4: moving to another page ("Conta"
 * among them) closes it, since the shell, and so this menu, stays across pages.
 *
 * Chat sidebar (2026-12-10): it is the profile menu. It also holds the library's pages, which left the sidebar, in
 * labelled groups (the content is the shell's): "Biblioteca", "Conta", then "Sair". When the window is too short for
 * all of it, the panel scrolls.
 */
export function AccountMenu({ username, label, title, children }: AccountMenuProps) {
  const { open, setOpen, container, button } = useDisclosure();
  const pathname = usePathname();
  // Another page closes it, so its Esc and outside-press listeners go too and it is closed on coming back.
  useEffect(() => {
    setOpen(false);
  }, [pathname, setOpen]);
  // "Guias" (a row of this menu on a phone) opens the guides' list in this menu's place.
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener(GUIDES_OPEN, close);
    return () => window.removeEventListener(GUIDES_OPEN, close);
  }, [setOpen]);
  const id = useId();
  // For a row that opens a dialog: the menu closes and focus goes to its button, which the dialog gives focus back to.
  const close = useMemo(
    () => () => {
      setOpen(false);
      button.current?.focus();
    },
    [setOpen, button],
  );
  // The first letter or digit of the username, as a person's initial would be shown.
  const initial = [...username].find((character) => /[\p{L}\p{N}]/u.test(character))?.toLocaleUpperCase() ?? '';
  return (
    <div ref={container} className={styles.menu}>
      <button ref={button} type="button" className={styles.trigger} data-guide="profile" aria-label={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className={styles.avatar} aria-hidden="true">
          {initial === '' ? <NamedIcon name="characters" size={18} /> : initial}
        </span>
        <span className={styles.chevron}>
          <NamedIcon name="chevronDown" size={16} />
        </span>
      </button>
      <div id={id} role="group" aria-label={title} className={styles.panel} hidden={!open}>
        <CloseMenu value={close}>{children}</CloseMenu>
      </div>
    </div>
  );
}
