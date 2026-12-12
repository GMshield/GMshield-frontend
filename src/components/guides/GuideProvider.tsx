'use client';

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';

import { translator, type Language } from '@/messages';

import { useNotifications } from '../notifications/NotificationsProvider';

import { GUIDE_ACTIVE_KEY, GUIDE_DONE_KEY, doneFrom, guideName, guideOf, placeFrom, type Guide, type GuideId, type GuidePlace } from './guides';

type Guides = {
  /** The guide under way and the step it is at, or null. */
  readonly place: GuidePlace | null;
  readonly guide: Guide | null;
  /** The guides finished in this browser. */
  readonly done: readonly GuideId[];
  /**
   * Starts a guide at its first step, or goes on from the step it was left at. `back`: the page to return to when it is
   * finished.
   */
  readonly start: (id: GuideId, from?: 'first' | 'kept', back?: string) => void;
  /** The next step; after the last one the guide is finished (and `true` is answered). */
  readonly next: () => boolean;
  readonly back: () => void;
  /** Ends the guide where it is; it can be started again from the guides menu. */
  readonly stop: () => void;
};

const NONE: Guides = { place: null, guide: null, done: [], start: () => undefined, next: () => false, back: () => undefined, stop: () => undefined };

const GuidesContext = createContext<Guides>(NONE);

/** The guides of the page; outside a provider (a component rendered alone) there is none and nothing fails. */
export function useGuides(): Guides {
  return useContext(GuidesContext);
}

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** What is kept for a browser that keeps nothing (private mode, storage refused): the guide runs for this page's life. */
const fallback = new Map<string, string>();
const listeners = new Set<() => void>();

function write(key: string, value: string | null): void {
  fallback.delete(key);
  try {
    const storage = globalThis.localStorage as Storage | undefined;
    if (storage === undefined) {
      throw new Error('no storage');
    }
    if (value === null) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, value);
    }
  } catch {
    // Nothing is kept by this browser: this page's memory holds it instead.
    if (value !== null) {
      fallback.set(key, value);
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

/** A change here, or in another tab of this browser (the `storage` event): the guide goes on from the same step there. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** A key's text as kept now; the server, and the browser's first render, read nothing. */
function useKept(key: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => read(key) ?? fallback.get(key) ?? null,
    () => null,
  );
}

/**
 * The state of the interactive guides (modernization pass, 2026-12-10), around the shell: which guide is under way, at
 * which step, and which are finished. It is kept in this browser (`localStorage`), so a reload, a Server Action's
 * redirect and a second tab go on from the same step. Ending and finishing a guide each say so in a toast (and so to a
 * screen reader), since the card that showed the steps is gone; starting one shows its first card, which takes focus.
 */
export function GuideProvider({ language, children }: { readonly language: Language; readonly children: ReactNode }) {
  // What this browser kept, read as a store: the server's HTML and the browser's first render agree (nothing under way).
  const keptPlace = useKept(GUIDE_ACTIVE_KEY);
  const keptDone = useKept(GUIDE_DONE_KEY);
  const place = useMemo(() => placeFrom(keptPlace), [keptPlace]);
  const done = useMemo(() => doneFrom(keptDone), [keptDone]);
  const { notify } = useNotifications();
  const t = useMemo(() => translator(language), [language]);

  const move = useCallback((to: GuidePlace | null) => {
    write(GUIDE_ACTIVE_KEY, to === null ? null : JSON.stringify(to));
  }, []);

  const start = useCallback(
    (id: GuideId, from: 'first' | 'kept' = 'first', back?: string) => {
      const kept = from === 'kept' ? placeFrom(read(GUIDE_ACTIVE_KEY)) : null;
      // No toast: the step's card shows at once and takes focus, which says the guide began.
      move(kept?.id === id ? kept : { id, step: 0, ...(back === undefined ? {} : { back }) });
    },
    [move],
  );

  const next = useCallback(() => {
    if (place === null) {
      return false;
    }
    const guide = guideOf(place.id);
    if (guide === null) {
      move(null);
      return false;
    }
    if (place.step + 1 < guide.steps.length) {
      move({ ...place, step: place.step + 1 });
      return false;
    }
    const finished = done.includes(place.id) ? done : [...done, place.id];
    write(GUIDE_DONE_KEY, JSON.stringify(finished));
    move(null);
    const name = t(guideName(place.id));
    // A guide started from another page (the first-run page) does not go back to it by itself: the toast, kept in the
    // bell's list, says the guidance can go on and links to it, and the GM stays where the guide ended.
    notify(
      place.back === undefined
        ? { status: 'success', message: t('guides.finished', { guide: name }) }
        : { status: 'success', message: t('guides.finishedStep', { guide: name }), link: { href: place.back, label: t('guides.continueFirstRun') } },
    );
    return true;
  }, [place, done, move, notify, t]);

  const back = useCallback(() => {
    if (place !== null && place.step > 0) {
      move({ ...place, step: place.step - 1 });
    }
  }, [place, move]);

  const stop = useCallback(() => {
    if (place === null) {
      return;
    }
    move(null);
    // A guide the menu does not list is taken up again where it was started.
    notify({ status: 'info', message: t(guideOf(place.id)?.contextual === true ? 'guides.stoppedHere' : 'guides.stopped'), transient: true });
  }, [place, move, notify, t]);

  const value = useMemo<Guides>(
    () => ({ place, guide: guideOf(place?.id), done, start, next, back, stop }),
    [place, done, start, next, back, stop],
  );
  return <GuidesContext.Provider value={value}>{children}</GuidesContext.Provider>;
}
