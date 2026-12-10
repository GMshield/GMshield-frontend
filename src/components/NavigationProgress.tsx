'use client';

import { useEffect, useState } from 'react';

import styles from './NavigationProgress.module.css';
import { PROGRESS_END, PROGRESS_START } from './useProgress';

/** How long a navigation may run before the line shows: a page that is there at once never flashes it. */
const SHOW_AFTER_MS = 120;
/** A navigation that never ends (a download, a cancelled request): the line leaves on its own. */
const GIVE_UP_AFTER_MS = 20_000;
/** How long the full line stays before it fades. */
const DONE_FOR_MS = 240;
/** How often the address is read while a page is on its way. */
const WATCH_EVERY_MS = 50;

type Phase = 'idle' | 'loading' | 'done';

/**
 * Whether following `anchor` leaves this page for another one of the app: the same origin, another path or query, in
 * this tab, with no download. A press with a modifier key or another mouse button opens elsewhere and loads nothing
 * here.
 */
export function startsNavigation(anchor: HTMLAnchorElement, event: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'>, here: Location | URL): boolean {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false;
  }
  if (anchor.hasAttribute('download') || (anchor.target !== '' && anchor.target !== '_self')) {
    return false;
  }
  const href = anchor.getAttribute('href');
  if (href === null || href === '' || href.startsWith('#')) {
    return false;
  }
  let target: URL;
  try {
    target = new URL(href, here.href);
  } catch {
    return false;
  }
  if (target.origin !== here.origin) {
    return false;
  }
  return target.pathname !== here.pathname || target.search !== here.search;
}

/**
 * The line along the top of the window while a page is on its way (modernization pass, 2026-12-10): every link the GM
 * follows answers at once, wherever it is on the screen, as browsers and most web applications do. It starts when a
 * link to another page of the app is pressed, grows while the page loads, and fills and fades when the address has
 * changed. It is decoration for the eye (`aria-hidden`): the page's new title
 * is what assistive technology announces, as before. Under reduced motion it shows without moving.
 */
export function NavigationProgress() {
  const [phase, setPhase] = useState<Phase>('idle');

  useEffect(() => {
    let show: ReturnType<typeof setTimeout> | undefined;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    let done: ReturnType<typeof setTimeout> | undefined;
    let watch: ReturnType<typeof setInterval> | undefined;
    function clear() {
      clearTimeout(show);
      clearTimeout(giveUp);
      clearTimeout(done);
      clearInterval(watch);
    }
    function finish() {
      clear();
      setPhase((current) => (current === 'loading' ? 'done' : 'idle'));
      done = setTimeout(() => setPhase('idle'), DONE_FOR_MS);
    }
    /** `from`: the address when the navigation began; the page is here once the address is another one. */
    function start(from: string) {
      clear();
      show = setTimeout(() => setPhase('loading'), SHOW_AFTER_MS);
      giveUp = setTimeout(() => {
        clear();
        setPhase('idle');
      }, GIVE_UP_AFTER_MS);
      // The router changes the address when the new page is committed: no router hook is needed to know it.
      watch = setInterval(() => {
        if (window.location.href !== from) {
          finish();
        }
      }, WATCH_EVERY_MS);
    }
    function onClick(event: MouseEvent) {
      const anchor = event.target instanceof Element ? event.target.closest('a') : null;
      if (anchor !== null && startsNavigation(anchor, event, window.location)) {
        start(window.location.href);
      }
    }
    /** A page change made from code (`useProgress`): it says itself when it began and when it is done. */
    function onStart() {
      clear();
      show = setTimeout(() => setPhase('loading'), SHOW_AFTER_MS);
      giveUp = setTimeout(() => {
        clear();
        setPhase('idle');
      }, GIVE_UP_AFTER_MS);
    }
    // After the app's own handlers: one that called preventDefault (a link that opens a panel) starts nothing.
    document.addEventListener('click', onClick);
    window.addEventListener(PROGRESS_START, onStart);
    window.addEventListener(PROGRESS_END, finish);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener(PROGRESS_START, onStart);
      window.removeEventListener(PROGRESS_END, finish);
      clear();
    };
  }, []);

  return <div className={styles.line} data-phase={phase} aria-hidden="true" />;
}
