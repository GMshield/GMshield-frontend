'use client';

import { useEffect, useRef } from 'react';

/** The custom property that carries the height of the page's composer dock; unset on a page without one. */
export const DOCK_ROOM = '--dock-room';

/**
 * Tells the page how much of the window's bottom a conversation's composer dock takes (chat sidebar, 2026-12-10), as
 * `--dock-room` on the document's root, for what floats at the bottom of the window: the files in progress stand above
 * the composer, never over its field or its send button. It follows the dock as it grows (a longer question, a notice
 * above the field) and is unset when the conversation leaves the page. Set through the CSSOM: the Content Security
 * Policy allows no `style` attribute.
 */
export function useDockRoom<T extends HTMLElement>() {
  const dock = useRef<T>(null);
  useEffect(() => {
    const element = dock.current;
    if (element === null) {
      return undefined;
    }
    const root = document.documentElement;
    const measure = () => root.style.setProperty(DOCK_ROOM, `${Math.ceil(element.getBoundingClientRect().height)}px`);
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(DOCK_ROOM);
    };
  }, []);
  return dock;
}
