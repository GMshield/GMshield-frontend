'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';

import styles from './DataExportCard.module.css';
import pill from './PillButton.module.css';
import { useRefreshWhileMoving } from './useRefreshWhileMoving';

/** Where this tab remembers the export whose download it started, and when (Story 8.6 part C). */
export const DOWNLOADED_KEY = 'gmshield.export.downloaded';
/** How long after a click the page keeps refreshing while the export is still there (a cut download keeps it). */
export const REFRESH_WINDOW_MS = 30 * 60 * 1000;
/** How long an empty status waits before its text, so a screen reader has it in the page before it fills. */
export const FILL_DELAY_MS = 50;

/** A click this tab remembers: the export's id and when the download started (ms since the epoch). */
type Click = { readonly id: string; readonly at: number };

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The raw remembered click (a stable string for `useSyncExternalStore`); null for none or when nothing is kept. */
function rememberedText(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(DOWNLOADED_KEY) ?? null;
  } catch {
    return null;
  }
}

/** A remembered click as stored, or null when it is not one. */
export function parseClick(text: string | null): Click | null {
  if (text === null) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const { id, at } = value as Record<string, unknown>;
    return typeof id === 'string' && typeof at === 'number' ? { id, at } : null;
  } catch {
    return null;
  }
}

/**
 * Remembers, for this tab, that the download of the export `id` started at `at`. Nothing breaks when nothing is kept.
 */
function rememberClick(id: string, at: number): void {
  try {
    globalThis.sessionStorage?.setItem(DOWNLOADED_KEY, JSON.stringify({ id, at }));
  } catch {
    // A browser that keeps nothing: the card shows its plain state once the export is gone.
  }
  listeners.forEach((listener) => listener());
}

/** Reads and forgets the remembered click, so the line after it shows once. Null for none. */
function takeClick(): Click | null {
  const click = parseClick(rememberedText());
  if (click !== null) {
    try {
      globalThis.sessionStorage?.removeItem(DOWNLOADED_KEY);
    } catch {
      // Nothing kept, nothing to remove.
    }
  }
  return click;
}

const noneOnServer = () => null;

export type ExportDownloadProps = {
  readonly exportId: string;
  /** The relay route of the archive. */
  readonly href: string;
  /** "Baixar exportação". */
  readonly label: string;
  /** Its accessible name, with "ZIP" and the size. */
  readonly ariaLabel: string;
  /** "Baixando a exportação… ela é removida do servidor quando o download termina." */
  readonly downloading: string;
  /** "O download falhou? Baixar de novo". */
  readonly again: string;
};

/**
 * "Baixar exportação" on the "Exportar dados" card (Story 8.6 part C). A click starts the download (a plain link with
 * `download`, so it works without JavaScript too) and then, in its place, the card says the download is under way, in
 * a status the screen reader reads; the page refreshes itself ({@link useRefreshWhileMoving}) until the export is gone,
 * when the card shows {@link ExportDownloaded}, for at most {@link REFRESH_WINDOW_MS} after the click (a cut download
 * leaves the export there until it expires). A small "O download falhou? Baixar de novo" stays meanwhile, and its
 * click starts the window again. The tab remembers the click in `sessionStorage`, so a reload while the export is still
 * there shows the same; when storage is unavailable the click lives as long as the component. The card keys it by the
 * export's id, so another export starts plain.
 */
export function ExportDownload({ exportId, href, label, ariaLabel, downloading, again }: ExportDownloadProps) {
  const remembered = parseClick(useSyncExternalStore(subscribe, rememberedText, noneOnServer));
  const [clickedAt, setClickedAt] = useState<number | null>(null);
  const [stoppedFor, setStoppedFor] = useState<number | null>(null);
  const [focusAgain, setFocusAgain] = useState(false);
  const againRef = useRef<HTMLAnchorElement>(null);
  const since = clickedAt ?? (remembered?.id === exportId ? remembered.at : null);
  const started = since !== null;
  useRefreshWhileMoving(started && stoppedFor !== since);

  useEffect(() => {
    if (since === null) {
      return undefined;
    }
    const left = Math.max(0, since + REFRESH_WINDOW_MS - Date.now());
    const timer = globalThis.setTimeout(() => setStoppedFor(since), left);
    return () => globalThis.clearTimeout(timer);
  }, [since]);

  useEffect(() => {
    if (focusAgain) {
      // The link the reader pressed is gone: the focus goes to the one that replaced it.
      againRef.current?.focus();
    }
  }, [focusAgain]);

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    const fromLink = !started && event.currentTarget === document.activeElement;
    // After the browser has followed the link: the link changes only once the download is on its way.
    globalThis.setTimeout(() => {
      const at = Date.now();
      rememberClick(exportId, at);
      setClickedAt(at);
      if (fromLink) {
        setFocusAgain(true);
      }
    }, 0);
  }

  return (
    <>
      <p className={started ? styles.status : styles.statusIdle} role="status" data-export-download="">
        {started ? downloading : ''}
      </p>
      {started ? (
        <a ref={againRef} className={styles.again} href={href} download onClick={onClick} data-export-again="">
          {again}
        </a>
      ) : (
        <a className={pill.pill} data-variant="default" href={href} download aria-label={ariaLabel} onClick={onClick}>
          {label}
        </a>
      )}
    </>
  );
}

/**
 * The line "A exportação foi removida do servidor. Se o download não terminou, prepare outra." above "Preparar
 * exportação" (Story 8.6 part C): shown when the card finds no export after a download this tab started (delivered or
 * expired), once: the click is read and forgotten in an effect after the first render. The status is in the page
 * empty first and filled a moment later, so a screen reader reads it; it stays empty with no click and when the
 * browser keeps nothing.
 */
export function ExportDownloaded({ text }: { readonly text: string }) {
  const taken = useRef<Click | null | undefined>(undefined);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (taken.current === undefined) {
      taken.current = takeClick();
    }
    if (taken.current === null) {
      return undefined;
    }
    const timer = globalThis.setTimeout(() => setShown(true), FILL_DELAY_MS);
    return () => globalThis.clearTimeout(timer);
  }, []);

  return (
    <p className={shown ? styles.status : styles.statusIdle} role="status" data-export-downloaded="">
      {shown ? text : ''}
    </p>
  );
}
