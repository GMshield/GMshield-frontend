'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { sidebarCookieLine, type SidebarState } from '@/sidebar-cookie';

import { ChevronLeftIcon, ChevronRightIcon, MenuIcon, NamedIcon } from './Icons';
import { LinkPending } from './LinkPending';
import { Logo, LogoMark } from './Logo';
import {
  BEHIND_SIDEBAR,
  CHAT_ENTRIES,
  CONVERSATION_STARTED,
  NO_RECENT_CHATS,
  RECENT_CHATS,
  chatEntryOf,
  onEntry,
  setInertBy,
  type ChatEntryKey,
  type ConversationStarted,
  type CreationEntryKey,
  type RecentChats,
} from './shell-entries';
import styles from './Sidebar.module.css';

/** At this width and above the sidebar sits beside the main column, and its state is remembered. */
export const WIDE_QUERY = '(min-width: 1280px)';

export type SidebarLabels = {
  readonly name: string;
  /** The logo's spoken name: it leads to the conversation, the home screen. */
  readonly home: string;
  readonly openMenu: string;
  readonly closeMenu: string;
  /** The spoken name of the list of chat types, "Tipos de conversa". */
  readonly navigation: string;
  readonly entries: Readonly<Record<ChatEntryKey, string>>;
  /** The heading over the creation assistants, "Criação". */
  readonly creation: string;
  /** Each creation assistant's name under that heading ("Regras", "Histórias"); its full name stays its spoken one. */
  readonly shortEntries: Readonly<Record<CreationEntryKey, string>>;
  /** "Nova conversa": a new conversation of the chosen chat type. */
  readonly newChat: string;
  /** The heading over the chosen type's latest conversations, "Recentes". */
  readonly recent: string;
  /** In their place when the type has none in the current campaign. */
  readonly noRecent: string;
  /** In their place when there is no campaign to hold a conversation. */
  readonly noCampaign: string;
  /** The link to all of them, "Ver todas ({count})". */
  readonly allChats: string;
};


export type SidebarProps = {
  /** Every text, in the interface's language (the server translates; no message file reaches the browser). */
  readonly labels: SidebarLabels;
  /** Each chat type's latest conversations in the current campaign, read by the signed-in layout. */
  readonly recents?: Readonly<Partial<Record<ChatEntryKey, RecentChats>>>;
  /** Whether the account has a current campaign: without one no conversation can be listed or started. */
  readonly hasCampaign?: boolean;
  /** The wide-screen state from `__Host-gmshield-sidebar`, read by the server, so the first render is right. */
  readonly initialState: SidebarState;
};

/** No list was read (a page rendered on its own): every chat type is empty. */
const NO_RECENTS: Readonly<Partial<Record<ChatEntryKey, RecentChats>>> = {};

function isWide(): boolean {
  return typeof window.matchMedia !== 'function' || window.matchMedia(WIDE_QUERY).matches;
}

/**
 * The signed-in sidebar (Story 1.11). From 1280px it sits beside the main column; its collapse control or
 * Ctrl+B / ⌘B closes it to a handle "Abrir menu" and the logo mark, and the state is kept in a cookie. Under
 * 1280px it always starts closed: the handle opens it over the main column (768 to 1279px) or as a full-screen
 * sheet (under 768px), and it closes again after an entry is chosen. Which layout applies is CSS's decision;
 * this component only keeps the two states.
 *
 * Usability pass (2026-11-21): the logo is a link to the conversation, the home screen. The account, the theme, the
 * language and "Sair" moved to the account menu at the right end of the bar above the page (`AccountMenu`): opened
 * under the logo, they pushed the entries down and hid among the navigation.
 *
 * Chat sidebar (2026-12-10, Dalton: "too many unrelated elements, particularly mixing chat-related features with
 * settings"): the sidebar holds the conversations alone, as a chat application's does. From the top: "Nova conversa",
 * the chat types (Consultas, then under the heading "Criação" the creation assistants by their short names: Regras,
 * Histórias, Personagens, Monstros, Encontros), then "Recentes", the chosen type's latest conversations in the current
 * campaign, each a link to it, and "Ver todas" when there are more. An assistant's link is spoken by its full name
 * ("Criação de Monstros"), which holds the short one it shows. A type is chosen by
 * opening it (its entry leads to a new conversation of the type, with its suggestions) and stays chosen on pages that
 * are not a conversation's, so its history is one press away from anywhere. A conversation started on the page is
 * listed at once (`CONVERSATION_STARTED`), before the server next renders the list. The library's pages, the upload and
 * the files in progress left for the profile menu, the files' pages and the activity panel; the campaign switcher
 * stays in the bar above the page.
 */
export function Sidebar({ labels, recents = NO_RECENTS, hasCampaign = true, initialState }: SidebarProps) {
  const pathname = usePathname();
  const recentLabelId = useId();
  const creationLabelId = useId();
  // The chat type chosen: the one of the page, else the last one a page was of (Consultas at first).
  const here = chatEntryOf(pathname);
  const [chosen, setChosen] = useState<ChatEntryKey>(here ?? 'questions');
  if (here !== null && here !== chosen) {
    setChosen(here);
  }
  const area = here ?? chosen;
  // Conversations started on this page since the server last rendered the lists: a new render replaces them.
  const [started, setStarted] = useState<{ readonly of: typeof recents; readonly list: readonly ConversationStarted[] }>({ of: recents, list: [] });
  const fresh = started.of === recents ? started.list : [];
  const [wideState, setWideState] = useState<SidebarState>(initialState);
  // Under 1280px: the path the sidebar was opened on. Navigating elsewhere closes it, with no effect to run.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const narrowOpen = openedOn !== null && openedOn === pathname;
  const handle = useRef<HTMLButtonElement>(null);
  const collapse = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<'handle' | 'collapse' | null>(null);

  const toggle = useCallback(() => {
    if (isWide()) {
      const next: SidebarState = wideState === 'open' ? 'closed' : 'open';
      document.cookie = sidebarCookieLine(next);
      focusNext.current = next === 'open' ? 'collapse' : 'handle';
      setWideState(next);
    } else {
      focusNext.current = narrowOpen ? 'handle' : 'collapse';
      setOpenedOn(narrowOpen ? null : pathname);
    }
  }, [wideState, narrowOpen, pathname]);

  // The control that was used disappears: focus moves to the one that takes its place.
  useEffect(() => {
    const target = focusNext.current === 'handle' ? handle.current : focusNext.current === 'collapse' ? collapse.current : null;
    focusNext.current = null;
    target?.focus();
  }, [wideState, narrowOpen]);

  // Under 1280px the open sidebar covers the page: what is behind it leaves the Tab order and the pointer
  // until it closes. The shell renders those parts on the server, so they are found by their attribute.
  useEffect(() => {
    const behind = document.querySelectorAll(`[${BEHIND_SIDEBAR}]`);
    for (const element of behind) {
      setInertBy(element, 'sidebar', narrowOpen);
    }
    return () => {
      for (const element of behind) {
        setInertBy(element, 'sidebar', false);
      }
    };
  }, [narrowOpen]);

  // Widened to 1280px or more while open over the page: that state ends (the wide state takes over).
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const wide = window.matchMedia(WIDE_QUERY);
    const onChange = () => {
      if (wide.matches) {
        setOpenedOn(null);
      }
    };
    wide.addEventListener('change', onChange);
    return () => wide.removeEventListener('change', onChange);
  }, []);

  // A conversation's first question was asked on the page: it leads its type's list until the server lists it.
  useEffect(() => {
    function onStarted(event: Event) {
      const detail = (event as CustomEvent<ConversationStarted>).detail;
      if (detail === undefined || detail === null || typeof detail.id !== 'string') {
        return;
      }
      setStarted((before) => {
        const list = before.of === recents ? before.list : [];
        return { of: recents, list: [detail, ...list.filter((one) => one.id !== detail.id)] };
      });
    }
    window.addEventListener(CONVERSATION_STARTED, onStarted);
    return () => window.removeEventListener(CONVERSATION_STARTED, onStarted);
  }, [recents]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        toggle();
      } else if (event.key === 'Escape' && narrowOpen && !event.defaultPrevented) {
        focusNext.current = 'handle';
        setOpenedOn(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggle, narrowOpen]);

  const read = recents[area] ?? NO_RECENT_CHATS;
  const added = fresh.filter((one) => one.area === area && !read.items.some((item) => item.id === one.id));
  const shown = [...added, ...read.items].slice(0, RECENT_CHATS);
  const total = read.total + added.length;
  // The short name where the type has one: "Recentes · Monstros" stays on one line.
  const entryName = area === 'questions' ? labels.entries[area] : labels.shortEntries[area];

  // A chat type's row: the creation assistants show their short name and are spoken by their full one.
  const entryRow = (entry: (typeof CHAT_ENTRIES)[number]) => {
    const { key, href } = entry;
    const short = 'creation' in entry ? labels.shortEntries[entry.key] : null;
    return (
      <li key={key}>
        <Link
          href={href}
          className={styles.entry}
          data-guide={`nav-${key}`}
          aria-label={short === null ? undefined : labels.entries[key]}
          // On a page that is not a conversation's none is the current page, and the chosen one is told as chosen.
          aria-current={onEntry(pathname, href) ? 'page' : undefined}
          data-chosen={key === area ? '' : undefined}
          onClick={() => setOpenedOn(null)}
        >
          <NamedIcon name={key} />
          <span className={styles.entryName}>{short ?? labels.entries[key]}</span>
          {/* A spinner at the row's end while the entry's page is on its way. */}
          <LinkPending />
        </Link>
      </li>
    );
  };

  return (
    <div className={styles.area} data-wide={wideState} data-narrow={narrowOpen ? 'open' : 'closed'}>
      <div className={styles.panel} id="sidebar" data-testid="sidebar">
        {/* Landmarks (accessibility pass, 2026-12-10): the logo is the page's banner, the chat types a navigation and the
            latest conversations a named region, so nothing of the sidebar is outside a landmark. */}
        <header className={styles.header}>
          <Link href="/questions" className={styles.home} aria-label={labels.home} onClick={() => setOpenedOn(null)}>
            <Logo name={labels.name} />
          </Link>
          <button
            ref={collapse}
            type="button"
            className={styles.collapse}
            aria-label={labels.closeMenu}
            aria-controls="sidebar"
            aria-expanded="true"
            onClick={toggle}
          >
            <ChevronLeftIcon />
          </button>
        </header>
        <nav aria-label={labels.navigation} className={styles.nav}>
          {/* The one filled control of the sidebar: a new conversation of the chosen type. */}
          <Link href={`/${area}/new`} className={styles.newChat} data-guide="new-chat" onClick={() => setOpenedOn(null)}>
            <NamedIcon name="plus" size={20} />
            <span className={styles.entryName}>{labels.newChat}</span>
            <LinkPending />
          </Link>
          <div className={styles.types}>
            <ul className={styles.entries}>{CHAT_ENTRIES.filter((entry) => !('creation' in entry)).map(entryRow)}</ul>
            <h2 id={creationLabelId} className={styles.groupLabel}>
              {labels.creation}
            </h2>
            <ul className={styles.entries} aria-labelledby={creationLabelId}>
              {CHAT_ENTRIES.filter((entry) => 'creation' in entry).map(entryRow)}
            </ul>
          </div>
        </nav>
        <section className={styles.recent} aria-labelledby={recentLabelId} data-guide="recent-chats">
          <h2 id={recentLabelId} className={styles.recentLabel}>
            {labels.recent}{' '}
            <span className={styles.recentOf}>· {entryName}</span>
          </h2>
          {shown.length === 0 ? (
            <p className={styles.recentNone}>{hasCampaign ? labels.noRecent : labels.noCampaign}</p>
          ) : (
            <ul className={styles.chats}>
              {shown.map((chat) => {
                const href = `/${area}/${encodeURIComponent(chat.id)}`;
                return (
                  <li key={chat.id}>
                    <Link
                      href={href}
                      className={styles.chat}
                      aria-current={onEntry(pathname, href) ? 'page' : undefined}
                      title={chat.name}
                      onClick={() => setOpenedOn(null)}
                    >
                      <span className={styles.chatName}>{chat.name}</span>
                      <LinkPending />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {total > shown.length ? (
            <Link href={`/${area}/history`} className={styles.allChats} onClick={() => setOpenedOn(null)}>
              {labels.allChats.replace('{count}', String(total))}
              <LinkPending />
            </Link>
          ) : null}
        </section>
      </div>
      <LogoMark className={styles.mark} />
      <button
        ref={handle}
        type="button"
        className={styles.handle}
        data-guide="menu"
        aria-label={labels.openMenu}
        aria-controls="sidebar"
        aria-expanded="false"
        onClick={toggle}
      >
        {/* A chevron on the tab at the left edge; under 768px the handle is a menu button at the top left. */}
        <span className={styles.handleChevron}>
          <ChevronRightIcon />
        </span>
        <span className={styles.handleMenu}>
          <MenuIcon />
        </span>
      </button>
    </div>
  );
}
