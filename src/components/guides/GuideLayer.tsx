'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import { translator, type Language } from '@/messages';

import { CloseIcon } from '../Icons';
import { PillButton } from '../PillButton';

import { useGuides } from './GuideProvider';
import styles from './Guides.module.css';
import { GUIDE_RETURNED_KEY, guideName, stepAction, stepText, stepTitle, type GuideStep } from './guides';

/** The room between what a step points at and its mark, and between the mark and the card. */
const MARK_PAD = 6;
const GAP = 14;
const EDGE = 12;
/** Under this width the card is a sheet at the bottom (or the top) of the window, as the app's other sheets are. */
const PHONE_MAX = 767;
/** How long a step looks for what it points at before its card says the item is not on the screen. */
const MISSING_AFTER_MS = 1500;
/** The custom property that holds the room a sheet at the bottom takes from the page (`globals.css` reads it). */
const SHEET_ROOM = '--guide-sheet-room';

function isShown(element: Element): boolean {
  if (typeof (element as HTMLElement).checkVisibility === 'function') {
    return (element as HTMLElement).checkVisibility({ visibilityProperty: true });
  }
  return element.getClientRects().length > 0;
}

/** The first element on the screen that one of the step's selectors names. */
export function findTarget(selectors: readonly string[] | undefined, root: ParentNode = document): HTMLElement | null {
  for (const selector of selectors ?? []) {
    for (const element of root.querySelectorAll<HTMLElement>(selector)) {
      if (isShown(element)) {
        return element;
      }
    }
  }
  return null;
}

type Box = { readonly top: number; readonly left: number; readonly width: number; readonly height: number };

/**
 * Where the card goes beside what the step points at: to its right when there is room (a sidebar entry), else under
 * it, else over it, else to its left; never off the window. `null` when nothing fits beside it: the card then sits at
 * the bottom of the window, in the middle.
 */
export function cardPosition(target: Box, card: { readonly width: number; readonly height: number }, view: { readonly width: number; readonly height: number }): { readonly top: number; readonly left: number } | null {
  const clampTop = (top: number) => Math.max(EDGE, Math.min(top, view.height - card.height - EDGE));
  const clampLeft = (left: number) => Math.max(EDGE, Math.min(left, view.width - card.width - EDGE));
  const right = target.left + target.width + GAP;
  if (right + card.width + EDGE <= view.width) {
    return { top: clampTop(target.top), left: right };
  }
  const under = target.top + target.height + GAP;
  if (under + card.height + EDGE <= view.height) {
    return { top: under, left: clampLeft(target.left) };
  }
  const over = target.top - GAP - card.height;
  if (over >= EDGE) {
    return { top: over, left: clampLeft(target.left) };
  }
  const left = target.left - GAP - card.width;
  if (left >= EDGE) {
    return { top: clampTop(target.top), left };
  }
  return null;
}

/**
 * The step of the guide under way, drawn over the page (modernization pass, 2026-12-10): a mark around the control the
 * step points at, the rest of the page dimmed but still usable, and a card beside it with the step's title, its text
 * and its buttons. Nothing is blocked: the GM does the step on the real control (or from the card's main button, which
 * does the same thing, so the keyboard needs no pointer), and the guide moves on when the address shows it was done.
 *
 * - A `next` step waits for "Próximo"; a `follow` step for the press it asks for; a `wait` step for the GM to finish
 *   on the page (a form saved), with "Pular este passo" beside it.
 * - A step whose page is another one says so and offers the way there. A step whose item is not on the screen (a list
 *   with no row yet) keeps its text and says the item is not there.
 * - While a dialog is open over the page (the guided upload, the scope, a confirmation) the guide steps aside, and
 *   comes back when it closes.
 * - Focus moves to the card when a step shows, so a screen reader reads it (it is a labelled, non-modal dialog); a
 *   `wait` step leaves focus on the page and is announced instead. Esc with focus in the card ends the guide.
 * - Under 768px the card is a sheet at the bottom of the window, or at the top when the step points at the bottom.
 * - Reduced motion: the mark does not pulse, and nothing slides.
 */
export function GuideLayer({ language }: { readonly language: Language }) {
  const { place } = useGuides();
  // With no guide under way nothing is drawn and no router is asked for (a page rendered on its own has none).
  return place === null ? null : <Layer language={language} />;
}

/** The path and query of the page shown now. */
function addressNow(): string {
  return typeof window === 'undefined' ? '' : `${window.location.pathname}${window.location.search}`;
}

const subscribeNothing = () => () => undefined;

function Layer({ language }: { readonly language: Language }) {
  const { place, guide, next, back, stop } = useGuides();
  // Read each frame (below): a tab changes the query alone, which no path hook reports.
  const [address, setAddress] = useState(addressNow);
  const router = useRouter();
  const t = useMemo(() => translator(language), [language]);
  const step: GuideStep | null = guide === null || place === null ? null : (guide.steps[place.step] ?? null);
  const card = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLElement | null>(null);
  // In the browser only: the layer is drawn into `document.body`.
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);
  // The step whose item was not found in time, and whether a dialog is open over the page.
  const [missingFor, setMissingFor] = useState<string | null>(null);
  const [aside, setAside] = useState(false);
  const titleId = useId();
  const textId = useId();
  const stepKey = place === null ? '' : `${place.id}:${place.step}`;
  const missing = missingFor === stepKey;
  const elsewhere = step?.where !== undefined && !step.where.test(address);

  // A step that ends by the address: it ends as soon as the address says so, also when it already did.
  useEffect(() => {
    if (step !== null && step.kind !== 'next' && step.until?.test(address) === true) {
      next();
    }
  }, [step, address, next]);

  // Each frame while a step shows: find what it points at, and put the mark on it and the card beside it.
  useEffect(() => {
    if (step === null) {
      return undefined;
    }
    target.current = null;
    let frame = 0;
    let last = '';
    let scrolled = false;
    const since = performance.now();
    const tick = () => {
      frame = requestAnimationFrame(tick);
      setAddress(addressNow());
      const modal = document.querySelector('dialog[open]');
      const steppedAside = modal !== null && modal.matches(':modal');
      setAside(steppedAside);
      const found = elsewhere || steppedAside ? null : findTarget(step.targets);
      target.current = found;
      const cardElement = card.current;
      const markElement = mark.current;
      if (cardElement === null || markElement === null) {
        return;
      }
      if (found === null) {
        if (step.targets !== undefined && !elsewhere && !steppedAside && performance.now() - since > MISSING_AFTER_MS) {
          setMissingFor(stepKey);
        }
        if (last !== 'none') {
          last = 'none';
          markElement.dataset.shown = 'false';
          cardElement.dataset.placed = 'middle';
          cardElement.dataset.compact = 'false';
          document.documentElement.style.removeProperty(SHEET_ROOM);
          cardElement.style.removeProperty('top');
          cardElement.style.removeProperty('left');
        }
        return;
      }
      setMissingFor(null);
      const rect = found.getBoundingClientRect();
      if (!scrolled) {
        scrolled = true;
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
          found.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
        }
      }
      const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
      const phone = view.width <= PHONE_MAX;
      // A step done on the page itself, on a phone: the card keeps to its title and buttons, and leaves the page the room.
      cardElement.dataset.compact = phone && step.kind === 'wait' ? 'true' : 'false';
      const key = [rect.top, rect.left, rect.width, rect.height, view.width, view.height, cardElement.offsetWidth, cardElement.offsetHeight].map(Math.round).join(',');
      if (key === last) {
        return;
      }
      last = key;
      markElement.dataset.shown = 'true';
      markElement.style.top = `${Math.round(rect.top - MARK_PAD)}px`;
      markElement.style.left = `${Math.round(rect.left - MARK_PAD)}px`;
      markElement.style.width = `${Math.round(rect.width + 2 * MARK_PAD)}px`;
      markElement.style.height = `${Math.round(rect.height + 2 * MARK_PAD)}px`;
      const beside = phone ? null : cardPosition(rect, { width: cardElement.offsetWidth, height: cardElement.offsetHeight }, view);
      if (beside === null) {
        // A sheet: at the bottom, or at the top when what the step points at is in the lower half of the window.
        const placed = rect.top + rect.height / 2 > view.height / 2 ? 'top' : 'bottom';
        cardElement.dataset.placed = placed;
        cardElement.style.removeProperty('top');
        cardElement.style.removeProperty('left');
        // A sheet at the bottom lies over the end of the page: the page gets that much more to scroll, so what is under
        // the sheet (a form's button) can be brought above it, and a field that takes focus is scrolled clear of it.
        if (placed === 'bottom') {
          document.documentElement.style.setProperty(SHEET_ROOM, `${cardElement.offsetHeight + 2 * EDGE}px`);
        } else {
          document.documentElement.style.removeProperty(SHEET_ROOM);
        }
      } else {
        document.documentElement.style.removeProperty(SHEET_ROOM);
        cardElement.dataset.placed = 'beside';
        cardElement.style.top = `${Math.round(beside.top)}px`;
        cardElement.style.left = `${Math.round(beside.left)}px`;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      document.documentElement.style.removeProperty(SHEET_ROOM);
    };
  }, [step, stepKey, elsewhere, mounted]);

  // A step that shows takes focus to its card (a `wait` step leaves it on the page, and is announced instead).
  useEffect(() => {
    if (step === null || aside || !mounted) {
      return;
    }
    if (step.kind !== 'wait' || elsewhere) {
      card.current?.focus({ preventScroll: true });
    }
  }, [step, stepKey, aside, elsewhere, mounted]);

  if (!mounted || step === null || guide === null || place === null) {
    return null;
  }

  const total = guide.steps.length;
  const last = place.step === total - 1;
  const name = t(guideName(guide.id));
  const title = t(stepTitle(guide.id, step.id));
  const text = t(stepText(guide.id, step.id));

  function follow() {
    if (step?.leads !== undefined) {
      router.push(step.leads);
      return;
    }
    target.current?.click();
  }

  let primary: { readonly label: string; readonly press: () => void };
  if (elsewhere && step.to !== undefined) {
    const to = step.to;
    primary = { label: t('guides.goThere'), press: () => router.push(to) };
  } else if (step.kind === 'follow' && !elsewhere) {
    primary = { label: t(stepAction(guide.id, step.id)), press: follow };
  } else {
    const home = place.back;
    primary = {
      label: last ? t('guides.finish') : t('guides.next'),
      // Finished, a guide started from another page (the first-run page) stays where it ended: the toast links back
      // (GuideProvider). The mark makes that page, when the GM opens it, put focus on the step that comes next.
      press: () => {
        if (next() && home !== undefined) {
          try {
            sessionStorage.setItem(GUIDE_RETURNED_KEY, '1');
          } catch {
            // A browser that keeps nothing: the page opens with focus where the browser leaves it.
          }
        }
      },
    };
  }
  // A `wait` step on its own page has no main button: the page's own button is the step.
  const waiting = step.kind === 'wait' && !elsewhere;

  return createPortal(
    <div className={styles.layer} data-guide-layer="" hidden={aside}>
      <div ref={mark} className={styles.mark} data-shown="false" aria-hidden="true" />
      <div
        ref={card}
        className={styles.card}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={textId}
        tabIndex={-1}
        data-placed="middle"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            stop();
          }
        }}
      >
        <div className={styles.cardHeader}>
          <p className={styles.count}>
            <span className={styles.guideName}>{name}</span>
            <span aria-hidden="true"> · </span>
            {t('guides.stepCount', { step: place.step + 1, total })}
          </p>
          <button type="button" className={styles.close} aria-label={t('guides.close')} onClick={stop}>
            <CloseIcon />
          </button>
        </div>
        <ol className={styles.marks} aria-hidden="true">
          {guide.steps.map((one, index) => (
            <li key={one.id} className={styles.stepMark} data-state={index <= place.step ? 'done' : 'ahead'} />
          ))}
        </ol>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        <div id={textId} className={styles.body}>
          <p className={styles.text}>{text}</p>
          {elsewhere ? <p className={styles.note}>{t('guides.elsewhere')}</p> : null}
          {!elsewhere && missing ? <p className={styles.note}>{t('guides.missing')}</p> : null}
          {!elsewhere && !missing && step.kind === 'follow' ? <p className={styles.note}>{t('guides.orPress')}</p> : null}
          {waiting ? <p className={styles.note}>{t('guides.waiting')}</p> : null}
        </div>
        <div className={styles.actions}>
          {place.step === 0 ? null : <PillButton onClick={back}>{t('guides.back')}</PillButton>}
          {waiting || (step.kind === 'follow' && !last) ? (
            <PillButton variant="quiet" onClick={() => void next()}>
              {t('guides.skipStep')}
            </PillButton>
          ) : null}
          {waiting ? null : (
            <PillButton variant="solid" className={styles.primary} onClick={primary.press}>
              {primary.label}
            </PillButton>
          )}
        </div>
      </div>
      {/* A step done on the page itself keeps focus there: it is announced instead. */}
      <p className={styles.announce} role="status">
        {waiting ? t('guides.announce', { title, text }) : ''}
      </p>
    </div>,
    document.body,
  );
}
