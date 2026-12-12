import { GUIDE_ACTIVE_KEY } from '@/client/browser-drafts';
import type { MessagePath } from '@/messages';

/**
 * The interactive guides (modernization pass, 2026-12-10): each one walks the GM through a task on the real screens,
 * one step at a time, pointing at the control to use. They replace guidance that did the task in place of the GM (the
 * first-run page's own name forms) with guidance that shows where the task is done, so it can be repeated without help.
 *
 * A guide is data: its steps, in order. A step names what it points at (`targets`, the first one on the screen wins;
 * none is a card in the middle of the window), the page it belongs to (`where`, tested against the path and query), how
 * to get there (`to`), where its press leads (`leads`), and how it ends:
 *
 * - `next`: the GM reads and presses "Próximo".
 * - `follow`: the step asks for one press on what it points at (a link, a tab, a button). The card's main button does
 *   the same thing, so the step can be done from the card with the keyboard; it ends once the address matches `until`.
 * - `wait`: the GM does something on the page itself (fills and saves a form); it ends once the address matches
 *   `until`, and "Pular este passo" moves on without it.
 *
 * Its texts are in the message files under `guides.items.<guide>`: `name`, `summary`, and for each step
 * `steps.<step>.title`, `steps.<step>.text` and, for a `follow` step, `steps.<step>.action` (the main button's words).
 */
export type GuideStep = {
  readonly id: string;
  readonly kind: 'next' | 'follow' | 'wait';
  /** CSS selectors of what the step points at; the first one that is on the screen is marked. */
  readonly targets?: readonly string[];
  /** The pages the step belongs to; elsewhere its card offers the way there (`to`). */
  readonly where?: RegExp;
  /** Where the step is done: on another page (`where` does not match), the card's button goes there. */
  readonly to?: string;
  /**
   * Where a `follow` step's press leads, for the card's main button; without it the button presses what the step points
   * at (a row of a list, a tab), whose own address is not known here.
   */
  readonly leads?: string;
  /** A `follow` or `wait` step ends when the address (path and query) matches. */
  readonly until?: RegExp;
};

export type GuideId =
  | 'system'
  | 'campaign'
  | 'material'
  | 'ask'
  | 'stories'
  | 'creation'
  | 'scope'
  | 'search'
  | 'records'
  | 'ontology'
  | 'characters'
  | 'shield'
  | 'rules';

export type Guide = {
  readonly id: GuideId;
  /**
   * A guide about one part of a page, started by that part's own help button ("Como funciona?" above the ontology
   * proposals) and not listed in the guides menu: started anywhere else it would have nothing to point at.
   */
  readonly contextual?: true;
  readonly steps: readonly GuideStep[];
};

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const exactly = (path: string) => new RegExp(`^${path}(\\?.*)?$`);
/** A chat type's entry in the sidebar; while the sidebar is closed, the handle that opens it. */
const NAV = (key: string): readonly string[] => [`[data-guide="nav-${key}"]`, '[data-guide="menu"]'];
/**
 * A library page's row in the profile menu (chat sidebar, 2026-12-10); while the menu is closed, the button that opens
 * it. The step's own button leads to the page either way (`leads`).
 */
const LIBRARY = (key: string): readonly string[] => [`[data-guide="nav-${key}"]`, '[data-guide="profile"]'];
/** A chat type's conversation pages: its new conversation (`/questions`, `/questions/new`) and each conversation, not its history. */
const CHAT = (area: string) => new RegExp(`^/${area}(/(?!history(\\?|$))[^?]*)?(\\?.*)?$`);
/** The same pages while the conversation is still new: there the suggestions show. */
const NEW_CHAT = (area: string) => new RegExp(`^/${area}(/new)?(\\?.*)?$`);
/** A list's first row, which is what a step about "the list" points at: the whole list would fill the window. */
const FIRST_ROW: readonly string[] = ['main [data-guide="list"] > li', 'main [data-guide="list"]'];
const SYSTEM_PAGE = new RegExp(`^/systems/${ID}(\\?.*)?$`);
const CAMPAIGN_PAGE = new RegExp(`^/campaigns/${ID}(\\?.*)?$`);
/** The pages that list pending ontology proposals: a material's page and a system's "Ontologia" tab. */
const PROPOSAL_PAGES = new RegExp(`^/(files/${ID}(\\?.*)?|systems/${ID}\\?(.*&)?tab=proposals(&.*)?)$`);
const PROPOSAL_ROW: readonly string[] = ['main [data-guide="proposals"] > li', 'main [data-guide="proposals"]'];

export const GUIDES: readonly Guide[] = [
  {
    id: 'system',
    steps: [
      { id: 'open', kind: 'follow', targets: LIBRARY('systems'), leads: '/systems', until: exactly('/systems') },
      { id: 'new', kind: 'follow', targets: ['main a[href="/systems/new"]'], where: exactly('/systems'), to: '/systems', leads: '/systems/new', until: exactly('/systems/new') },
      { id: 'save', kind: 'wait', targets: ['main form'], where: exactly('/systems/new'), to: '/systems/new', until: SYSTEM_PAGE },
      { id: 'done', kind: 'next', targets: ['[data-guide="tabs"]'] },
    ],
  },
  {
    id: 'campaign',
    steps: [
      { id: 'open', kind: 'follow', targets: LIBRARY('campaigns'), leads: '/campaigns', until: exactly('/campaigns') },
      { id: 'new', kind: 'follow', targets: ['main a[href="/campaigns/new"]'], where: exactly('/campaigns'), to: '/campaigns', leads: '/campaigns/new', until: exactly('/campaigns/new') },
      { id: 'save', kind: 'wait', targets: ['main form'], where: exactly('/campaigns/new'), to: '/campaigns/new', until: CAMPAIGN_PAGE },
      { id: 'switcher', kind: 'next', targets: ['[data-guide="campaign"]'] },
    ],
  },
  {
    id: 'material',
    steps: [
      // "Adicionar Arquivo" is the files page's main action and a row of the profile menu.
      { id: 'add', kind: 'next', targets: ['[data-guide="add-file"]', '[data-guide="profile"]'] },
      // The activity panel shows only while a file is on its way: without one the card stands in the middle.
      { id: 'progress', kind: 'next', targets: ['[data-guide="tray"]'] },
      { id: 'bell', kind: 'next', targets: ['[data-guide="bell"]'] },
      { id: 'files', kind: 'follow', targets: LIBRARY('files'), leads: '/files', until: exactly('/files') },
      { id: 'review', kind: 'next', targets: FIRST_ROW, where: exactly('/files'), to: '/files' },
    ],
  },
  {
    id: 'ask',
    steps: [
      // The chat type's entry opens a new conversation of the type; on one already, the step is done.
      { id: 'open', kind: 'follow', targets: NAV('questions'), leads: '/questions', until: CHAT('questions') },
      { id: 'suggestions', kind: 'next', targets: ['[data-guide="suggestions"]'], where: NEW_CHAT('questions'), to: '/questions' },
      { id: 'compose', kind: 'next', targets: ['[data-guide="composer"]'], where: CHAT('questions'), to: '/questions' },
      { id: 'sources', kind: 'next', targets: ['[data-guide="references"]'] },
      { id: 'save', kind: 'next', targets: ['[data-guide="saved"]'] },
      { id: 'history', kind: 'next', targets: ['[data-guide="recent-chats"]', '[data-guide="menu"]'] },
    ],
  },
  {
    id: 'stories',
    steps: [
      { id: 'open', kind: 'follow', targets: NAV('stories'), leads: '/stories', until: CHAT('stories') },
      // The first step's card: the six of them would fill the window, with no room left for the guide's own card.
      { id: 'steps', kind: 'next', targets: ['[data-guide="suggestions"] > li', '[data-guide="suggestions"]'], where: NEW_CHAT('stories'), to: '/stories' },
      { id: 'compose', kind: 'next', targets: ['[data-guide="composer"]'], where: CHAT('stories'), to: '/stories' },
    ],
  },
  {
    // The assistants for characters, monsters and encounters work alike: the guide walks the first and names the others.
    id: 'creation',
    steps: [
      { id: 'open', kind: 'follow', targets: NAV('character-creation'), leads: '/character-creation', until: CHAT('character-creation') },
      { id: 'suggestions', kind: 'next', targets: ['[data-guide="suggestions"]'], where: NEW_CHAT('character-creation'), to: '/character-creation' },
      { id: 'compose', kind: 'next', targets: ['[data-guide="composer"]'], where: CHAT('character-creation'), to: '/character-creation' },
      { id: 'others', kind: 'next', targets: NAV('monsters') },
    ],
  },
  {
    id: 'scope',
    steps: [
      { id: 'summary', kind: 'next', targets: ['[data-guide="scope"]', '[data-guide="campaign"]'] },
      { id: 'tiers', kind: 'next', targets: ['[data-guide="scope"]', '[data-guide="campaign"]'] },
      { id: 'page', kind: 'next', targets: LIBRARY('campaigns') },
    ],
  },
  {
    id: 'search',
    steps: [
      { id: 'field', kind: 'next', targets: ['[data-guide="search"]', '[data-guide="search-open"]'] },
      { id: 'results', kind: 'follow', targets: ['[data-guide="search"]', '[data-guide="search-open"]'], leads: '/search', until: exactly('/search') },
      { id: 'filters', kind: 'next', targets: ['main form'], where: exactly('/search'), to: '/search' },
    ],
  },
  {
    id: 'records',
    steps: [
      { id: 'open', kind: 'follow', targets: LIBRARY('systems'), leads: '/systems', until: exactly('/systems') },
      // No `leads`: the card's button presses the first system of the list, as the GM would.
      { id: 'system', kind: 'follow', targets: ['main [data-guide="list"] a'], where: exactly('/systems'), to: '/systems', until: SYSTEM_PAGE },
      { id: 'types', kind: 'follow', targets: ['[data-guide="tab-records"]'], where: SYSTEM_PAGE, until: /[?&]tab=records/ },
      { id: 'record', kind: 'next', targets: FIRST_ROW, where: /[?&]tab=records/ },
      { id: 'ontology', kind: 'follow', targets: ['[data-guide="tab-proposals"]'], where: SYSTEM_PAGE, until: /[?&]tab=proposals/ },
      // "Como funciona?" stands above the list while something is pending; without it the step points at the tab's first section.
      { id: 'proposals', kind: 'next', targets: ['main [data-guide="proposals-help"]', ...PROPOSAL_ROW] },
    ],
  },
  {
    // Clarity pass (2026-12-12): what the proposals are, for a GM who meets them when a file has just been read.
    id: 'ontology',
    contextual: true,
    steps: [
      { id: 'what', kind: 'next', targets: ['main [data-guide="proposals-intro"]'], where: PROPOSAL_PAGES },
      { id: 'row', kind: 'next', targets: PROPOSAL_ROW, where: PROPOSAL_PAGES },
      { id: 'why', kind: 'next', targets: PROPOSAL_ROW, where: PROPOSAL_PAGES },
      { id: 'actions', kind: 'next', targets: ['main [data-guide="proposal-actions"]', ...PROPOSAL_ROW], where: PROPOSAL_PAGES },
      { id: 'conflict', kind: 'next', targets: PROPOSAL_ROW, where: PROPOSAL_PAGES },
      { id: 'all', kind: 'next', targets: ['main [data-guide="approve-all"]'], where: PROPOSAL_PAGES },
      { id: 'later', kind: 'next', targets: ['main [data-guide="proposals-help"]'], where: PROPOSAL_PAGES },
    ],
  },
  {
    id: 'characters',
    steps: [
      { id: 'open', kind: 'follow', targets: LIBRARY('characters'), leads: '/characters', until: exactly('/characters') },
      { id: 'new', kind: 'next', targets: ['main [data-guide="page-actions"]'], where: exactly('/characters'), to: '/characters' },
      { id: 'artifacts', kind: 'next', targets: LIBRARY('campaigns') },
      { id: 'drafts', kind: 'next', targets: NAV('character-creation') },
    ],
  },
  {
    id: 'shield',
    steps: [
      { id: 'open', kind: 'follow', targets: LIBRARY('campaigns'), leads: '/campaigns', until: exactly('/campaigns') },
      { id: 'campaign', kind: 'follow', targets: ['main [data-guide="list"] a'], where: exactly('/campaigns'), to: '/campaigns', until: CAMPAIGN_PAGE },
      { id: 'tab', kind: 'follow', targets: ['[data-guide="tab-shields"]'], where: CAMPAIGN_PAGE, until: /[?&]tab=shields/ },
      { id: 'create', kind: 'next', targets: ['main [data-guide="page-actions"]', ...FIRST_ROW], where: /[?&]tab=shields/ },
      { id: 'dice', kind: 'next' },
    ],
  },
  {
    id: 'rules',
    steps: [
      { id: 'open', kind: 'follow', targets: NAV('rules'), leads: '/rules', until: CHAT('rules') },
      { id: 'compose', kind: 'next', targets: ['[data-guide="composer"]'], where: CHAT('rules'), to: '/rules' },
      { id: 'checks', kind: 'next' },
    ],
  },
];

export const GUIDE_IDS: readonly GuideId[] = GUIDES.map((guide) => guide.id);

export function guideOf(id: string | null | undefined): Guide | null {
  return GUIDES.find((guide) => guide.id === id) ?? null;
}

/** The message paths of a guide and of one of its steps. The message files hold them all (test/guides.test.tsx). */
export const guideName = (id: GuideId) => `guides.items.${id}.name` as MessagePath;
export const guideSummary = (id: GuideId) => `guides.items.${id}.summary` as MessagePath;
export const stepTitle = (id: GuideId, step: string) => `guides.items.${id}.steps.${step}.title` as MessagePath;
export const stepText = (id: GuideId, step: string) => `guides.items.${id}.steps.${step}.text` as MessagePath;
export const stepAction = (id: GuideId, step: string) => `guides.items.${id}.steps.${step}.action` as MessagePath;

/**
 * Where the guides keep their place in this browser: the guide and step under way (so a reload or a new tab goes on
 * from the same step) and the guides already finished (a check in the guides menu). Removed at sign-out with the
 * drafts (`src/client/browser-drafts.ts`).
 */
export const GUIDE_PREFIX = 'gmshield:guide:';
// Defined with the keys a sign-out clears (`clearBrowserDrafts`), which this one is among.
export { GUIDE_ACTIVE_KEY };
export const GUIDE_DONE_KEY = `${GUIDE_PREFIX}done`;
/**
 * In `sessionStorage`, for one page change: a finished guide is going back to the page that started it, which then
 * moves focus to what comes next there (the first-run page's next step) instead of leaving it nowhere.
 */
export const GUIDE_RETURNED_KEY = `${GUIDE_PREFIX}returned`;

/** The event that opens the guides' list from outside its own button (the account menu's "Guias" row, on a phone). */
export const GUIDES_OPEN = 'gmshield:guides-open';

/** `back`: the page of the app a guide returns to when it is finished (the first-run page that started it). */
export type GuidePlace = { readonly id: GuideId; readonly step: number; readonly back?: string };

/** A path inside the app: one leading slash, so never another site. */
function insidePath(value: unknown): string | undefined {
  return typeof value === 'string' && /^\/(?!\/)/.test(value) && value.length <= 200 ? value : undefined;
}

/** The place stored under {@link GUIDE_ACTIVE_KEY}, or null when it holds nothing a guide of today can use. */
export function placeFrom(stored: string | null): GuidePlace | null {
  if (stored === null) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const { id, step, back } = value as { id?: unknown; step?: unknown; back?: unknown };
    const guide = guideOf(typeof id === 'string' ? id : null);
    if (guide === null || typeof step !== 'number' || !Number.isInteger(step) || step < 0 || step >= guide.steps.length) {
      return null;
    }
    const inside = insidePath(back);
    return inside === undefined ? { id: guide.id, step } : { id: guide.id, step, back: inside };
  } catch {
    return null;
  }
}

/** The finished guides stored under {@link GUIDE_DONE_KEY}: ids of today's guides only. */
export function doneFrom(stored: string | null): readonly GuideId[] {
  if (stored === null) {
    return [];
  }
  try {
    const value: unknown = JSON.parse(stored);
    return Array.isArray(value) ? GUIDE_IDS.filter((id) => value.includes(id)) : [];
  } catch {
    return [];
  }
}
