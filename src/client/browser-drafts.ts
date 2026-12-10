/**
 * What the conversation keeps in this browser's `localStorage` that a GM wrote and did not send or save, and its removal
 * when nobody is signed in here (F19 of the security report): the sign-out forms ({@link clearBrowserDrafts} before they
 * submit) and the sign-in screen (once it shows). The pending rolls (`gmshield:rolls:*`, Story 6.4 part B) are not among
 * these: they leave only through the GM.
 */

/**
 * Where the unsent question of a campaign is kept in this browser (Story 2.4); from Story 3.10 one per conversation:
 * `<campaign>:<conversation>`, or `<campaign>:new:<area>` before a new conversation has its id.
 */
export const DRAFT_PREFIX = 'gmshield:draft:';

/**
 * Where the composer's mode (Story 5.3 part A: "Perguntar" or "Criar rascunho") is kept in this browser, beside the
 * unsent text: the same key after this prefix as the draft's.
 */
export const MODE_PREFIX = 'gmshield:mode:';

/**
 * Story 5.4 part A: where a draft's save card keeps what the GM changed and did not save yet (its name, type and
 * content), in this browser, per turn: this prefix, then the turn's id. Cleared once the draft is saved or declined.
 */
export const SAVE_PREFIX = 'gmshield:save:';

/**
 * Modernization pass (2026-12-10): the interactive guide under way and its step. It ends with the session, so the next
 * account to sign in on this browser does not land in the middle of someone else's guide. The list of finished guides
 * (`gmshield:guide:done`) says nothing about an account's data and is kept.
 */
export const GUIDE_ACTIVE_KEY = 'gmshield:guide:active';

/** The prefixes {@link clearBrowserDrafts} removes, and only these. */
export const BROWSER_DRAFT_PREFIXES: readonly string[] = Object.freeze([DRAFT_PREFIX, MODE_PREFIX, SAVE_PREFIX, GUIDE_ACTIVE_KEY]);

/**
 * F19: removes from `localStorage` every key that starts with one of {@link BROWSER_DRAFT_PREFIXES}, and nothing else.
 * It never throws: storage that cannot be read, or a key that changes or fails to go while it runs, is left as it is.
 */
export function clearBrowserDrafts(): void {
  let storage: Storage | undefined;
  const keys: string[] = [];
  try {
    // Undefined where there is no browser storage at all (a server render, an old browser).
    storage = globalThis.localStorage as Storage | undefined;
    if (!storage) {
      return;
    }
    // The keys first, then the removals: removing while counting would skip keys.
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key !== null && BROWSER_DRAFT_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        keys.push(key);
      }
    }
  } catch {
    // A browser that keeps nothing, or refuses to be read: nothing to remove.
    return;
  }
  for (const key of keys) {
    try {
      storage.removeItem(key);
    } catch {
      // One key that will not go does not keep the others.
    }
  }
}
