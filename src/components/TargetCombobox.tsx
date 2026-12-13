'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type Ref } from 'react';

import styles from './TargetCombobox.module.css';

export type TargetOption = { readonly id: string; readonly label: string };

/** A text as the search compares it: without accents and without regard to case ("Ágil" is "agil"). */
export function searchForm(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

/**
 * The options a typed text finds, without regard to case or accents: those whose name starts with it first, then those
 * that hold it elsewhere, each group in the list's own order. An empty text finds them all.
 */
export function matchingOptions(options: readonly TargetOption[], text: string): readonly TargetOption[] {
  const typed = searchForm(text);
  if (typed === '') {
    return options;
  }
  const starts: TargetOption[] = [];
  const holds: TargetOption[] = [];
  for (const option of options) {
    const at = searchForm(option.label).indexOf(typed);
    if (at === 0) {
      starts.push(option);
    } else if (at > 0) {
      holds.push(option);
    }
  }
  return [...starts, ...holds];
}

export type TargetComboboxProps = {
  /** The field's id: its label names it with `htmlFor`. */
  readonly id: string;
  /** The form field that carries the chosen option's id; empty until one is chosen. */
  readonly name: string;
  readonly options: readonly TargetOption[];
  /** Said when the typed text finds nothing ("Nada encontrado"). */
  readonly nothing: string;
  readonly ref?: Ref<HTMLInputElement>;
  /** Told the chosen option's id, and null once the text no longer names a chosen option. */
  readonly onChoice: (id: string | null) => void;
  /** Esc with the list closed: the field's form is given up. */
  readonly onCancel?: () => void;
};

/**
 * A field that searches a list as the GM types (the merge choice of an ontology proposal, 2026-12-12), in place of a
 * select that only jumped to a first letter: typing narrows the options without regard to case or accents, names that
 * start with the text first. It follows the WAI-ARIA combobox pattern with a list popup: the field is the combobox
 * and keeps the focus, the arrows move through the options (`aria-activedescendant`), Enter or a press chooses, Esc
 * closes the list and, once it is closed, gives the form up. Only a chosen option counts: its id goes in the hidden
 * field `name`, and text that names no option leaves it empty, so the form's button can stay unavailable. Typing again
 * after a choice withdraws it.
 */
export function TargetCombobox({ id, name, options, nothing, ref, onChoice, onCancel }: TargetComboboxProps) {
  const listId = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [chosen, setChosen] = useState<TargetOption | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // After a choice the list shows every option again, the chosen one marked, rather than only itself.
  const found = useMemo(() => matchingOptions(options, chosen === null ? text : ''), [options, text, chosen]);
  const current = open ? found[Math.min(active, found.length - 1)] : undefined;
  const optionId = (option: TargetOption) => `${listId}-${option.id}`;

  useEffect(() => {
    if (current !== undefined) {
      // Kept in view while the arrows move; a browser without it (a test's) keeps the list where it is.
      const element = list.current?.querySelector<HTMLElement>('[data-active="true"]');
      element?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [current]);

  const choose = (option: TargetOption) => {
    setChosen(option);
    setText(option.label);
    setOpen(false);
    onChoice(option.id);
  };
  const move = (by: number) => {
    if (!open) {
      setOpen(true);
      setActive(chosen === null ? 0 : Math.max(found.indexOf(chosen), 0));
    } else if (found.length > 0) {
      setActive((Math.min(active, found.length - 1) + by + found.length) % found.length);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        move(-1);
        break;
      case 'Enter':
        // With the list open Enter chooses and never sends the form; with it closed and a choice made, it sends it.
        if (open) {
          event.preventDefault();
          if (current !== undefined) {
            choose(current);
          }
        } else if (chosen === null) {
          event.preventDefault();
          setOpen(true);
        }
        break;
      case 'Escape':
        event.preventDefault();
        if (open) {
          setOpen(false);
        } else {
          onCancel?.();
        }
        break;
      default:
    }
  };
  return (
    <div className={styles.box}>
      <input type="hidden" name={name} value={chosen?.id ?? ''} />
      <input
        ref={ref}
        id={id}
        className={styles.input}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={current === undefined ? undefined : optionId(current)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setActive(0);
          if (chosen !== null) {
            setChosen(null);
            onChoice(null);
          }
        }}
        onFocus={() => setOpen(chosen === null)}
        onClick={() => setOpen(true)}
        onBlur={(event) => {
          // A press on an option keeps the focus here (its mousedown is prevented); anything else closes the list.
          if (!list.current?.contains(event.relatedTarget)) {
            setOpen(false);
          }
        }}
        onKeyDown={onKeyDown}
      />
      <div ref={list} id={listId} role="listbox" className={styles.list} hidden={!open || found.length === 0}>
        {found.map((option) => (
          <button
            key={option.id}
            id={optionId(option)}
            type="button"
            role="option"
            tabIndex={-1}
            className={styles.option}
            aria-selected={option === chosen}
            data-active={option === current ? 'true' : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(option)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {/* Always there, so that what it comes to say is announced. */}
      <p role="status" className={styles.nothing}>
        {open && found.length === 0 ? nothing : null}
      </p>
    </div>
  );
}
