/**
 * The shell's entries, each with its page (chat sidebar, 2026-12-10). The sidebar holds the chat types alone, in their
 * order: Consultas, then the creation assistants under one heading, "Criação": Regras, Histórias, Personagens (a
 * character, a class, an ability, a skill), Monstros and Encontros. An entry's key is its conversation area, its page,
 * its message (`shell.entries.<key>`), its icon and its guide mark (`nav-<key>`); the characters' assistant is
 * `character-creation`, since `characters` is the library's page of the campaign's characters. The library (the tables,
 * the systems, the characters, the artifacts, the files) is a group of the profile menu at the right end of the bar, and "Adicionar
 * Arquivo", which opens the guided upload rather than a page (Story 1.14), is the main action of the files' pages. In
 * a module of its own: the server (the shell, the pages) and the client parts both read it, and a value exported from a
 * client module would reach the server only as a reference.
 */
export const CHAT_ENTRIES = [
  { key: 'questions', href: '/questions' },
  { key: 'rules', href: '/rules', creation: true },
  { key: 'stories', href: '/stories', creation: true },
  { key: 'character-creation', href: '/character-creation', creation: true },
  { key: 'monsters', href: '/monsters', creation: true },
  { key: 'encounters', href: '/encounters', creation: true },
] as const;

export const LIBRARY_ENTRIES = [
  { key: 'campaigns', href: '/campaigns' },
  { key: 'systems', href: '/systems' },
  { key: 'characters', href: '/characters' },
  { key: 'artifacts', href: '/artifacts' },
  { key: 'files', href: '/files' },
] as const;

export const ADD_FILE = { key: 'addFile' } as const;

/** A chat type of the sidebar: a conversation area. */
export type ChatEntryKey = (typeof CHAT_ENTRIES)[number]['key'];

/** A creation assistant: a chat type listed under "Criação", by its short name there. */
export type CreationEntryKey = Extract<(typeof CHAT_ENTRIES)[number], { readonly creation: true }>['key'];

/** A page of the library, in the profile menu. */
export type LibraryEntryKey = (typeof LIBRARY_ENTRIES)[number]['key'];

/** An entry with a page of its own. */
export type PageEntryKey = ChatEntryKey | LibraryEntryKey;

export type EntryKey = PageEntryKey | typeof ADD_FILE.key;

/** Whether `pathname` is the entry's page or one below it ("Sistemas" on `/systems/new` and `/systems/<id>`). */
export function onEntry(pathname: string | null, href: string): boolean {
  return pathname === href || (pathname ?? '').startsWith(`${href}/`);
}

/** The chat type `pathname` belongs to; null on a page that is not a conversation's. */
export function chatEntryOf(pathname: string | null): ChatEntryKey | null {
  return CHAT_ENTRIES.find(({ href }) => onEntry(pathname, href))?.key ?? null;
}

/** A conversation as the sidebar lists it. */
export type RecentChat = { readonly id: string; readonly name: string };

/** A chat type's latest conversations in the current campaign, the most recently asked first, and how many it has. */
export type RecentChats = { readonly items: readonly RecentChat[]; readonly total: number };

/** No conversation: a chat type whose list could not be read, or an account without a campaign. */
export const NO_RECENT_CHATS: RecentChats = { items: [], total: 0 };

/**
 * How many conversations the sidebar lists under "Recentes"; the rest are on the type's history page. Five: with six
 * chat types above them, the sidebar still fits a 768px window without scrolling.
 */
export const RECENT_CHATS = 5;

/** Told on `window` when a new conversation's first question is asked: the sidebar lists it at once (`ConversationStarted`). */
export const CONVERSATION_STARTED = 'gmshield:conversation-started';

/** What {@link CONVERSATION_STARTED} carries: the new conversation, named after its first question as the backend names it. */
export type ConversationStarted = { readonly id: string; readonly area: ChatEntryKey; readonly name: string };

/**
 * Marks the shell's parts behind the sidebar (the context bar and main column, a right panel): the sidebar makes
 * them inert while it is open over them, under 1280px.
 */
export const BEHIND_SIDEBAR = 'data-behind-sidebar';

/**
 * Story 2.7: marks the shell's part behind the source view (the context bar and main column): the source view makes it
 * inert while it is open over it, under 1280px.
 */
export const BEHIND_PANEL = 'data-behind-panel';

/** Who has made an element inert, so that one leaving never undoes another (the sidebar, the source view). */
const INERT_BY = 'data-inert-by';

/** Makes `element` inert for `by`, or no longer for `by`; it stays inert while anyone else still holds it. */
export function setInertBy(element: Element, by: string, inert: boolean): void {
  const holders = new Set((element.getAttribute(INERT_BY) ?? '').split(' ').filter((holder) => holder !== ''));
  if (inert) {
    holders.add(by);
  } else {
    holders.delete(by);
  }
  if (holders.size === 0) {
    element.removeAttribute(INERT_BY);
    element.removeAttribute('inert');
  } else {
    element.setAttribute(INERT_BY, [...holders].sort((a, b) => a.localeCompare(b)).join(' '));
    element.setAttribute('inert', '');
  }
}
