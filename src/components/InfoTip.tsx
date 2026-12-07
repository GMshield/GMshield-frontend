'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

import { NamedIcon } from './Icons';
import styles from './InfoTip.module.css';

export type InfoTipProps = {
  /** The button's spoken name, "Sobre: Conhecimento do modelo". */
  readonly label: string;
  /** What the tooltip says, in a sentence or two. */
  readonly text: string;
};

/**
 * An info button and its tooltip (the scope panel): a small round "i" whose tooltip (`role="tooltip"`, the button's
 * description through `aria-describedby`, so a screen reader hears it with the button) shows while the pointer is over
 * the button or the tooltip, and while the button has focus; a press shows it too (a touch screen has no hover), until
 * the focus leaves. Esc hides it (WCAG 1.4.13) without closing the dialog around it; Esc with the tooltip hidden goes on to the dialog. Its
 * text stays in the page while hidden, so the description is always there to read.
 */
export function InfoTip({ label, text }: InfoTipProps) {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const shown = (hovered || focused || pressed) && !dismissed;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);

  // Placed against the window, under the button (above it when there is no room), its right edge on the button's and
  // kept inside the window: it never widens or lengthens the scroll area it sits in. Set through the CSSOM, since the
  // Content-Security-Policy refuses style attributes.
  useLayoutEffect(() => {
    if (!shown) {
      return undefined;
    }
    const place = () => {
      const button = buttonRef.current;
      const tip = tipRef.current;
      if (button === null || tip === null) {
        return;
      }
      const margin = 8;
      const anchor = button.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      const top = anchor.bottom + box.height <= window.innerHeight - margin ? anchor.bottom : Math.max(margin, anchor.top - box.height);
      const left = Math.min(Math.max(margin, anchor.right - box.width), window.innerWidth - margin - box.width);
      tip.style.top = `${Math.round(top)}px`;
      tip.style.left = `${Math.round(left)}px`;
    };
    place();
    // The dialog's body scrolling under it moves the button: the tooltip follows.
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [shown]);

  // Esc hides it wherever focus is (shown by the pointer alone, focus may be elsewhere).
  useEffect(() => {
    if (!shown || focused) {
      return undefined;
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setDismissed(true);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [shown, focused]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape' && shown) {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
    }
  }

  return (
    <span
      className={styles.info}
      onMouseEnter={() => {
        setHovered(true);
        setDismissed(false);
      }}
      onMouseLeave={() => {
        setHovered(false);
        setPressed(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={styles.button}
        aria-label={label}
        aria-describedby={id}
        data-shown={shown ? 'true' : undefined}
        onFocus={() => {
          setFocused(true);
          setDismissed(false);
        }}
        onBlur={() => {
          setFocused(false);
          setPressed(false);
        }}
        onClick={() => {
          setPressed(true);
          setDismissed(false);
        }}
        onKeyDown={onKeyDown}
      >
        <NamedIcon name="info" size={18} />
      </button>
      <span ref={tipRef} id={id} role="tooltip" className={styles.tip} hidden={!shown}>
        {text}
      </span>
    </span>
  );
}
