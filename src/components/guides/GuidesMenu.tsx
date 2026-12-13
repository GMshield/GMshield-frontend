'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useId, useMemo } from 'react';

import { translator, type Language } from '@/messages';

import { NamedIcon } from '../Icons';
import { useDisclosure } from '../useDisclosure';

import { useGuides } from './GuideProvider';
import styles from './Guides.module.css';
import { GUIDES, GUIDES_OPEN, guideName, guideSummary } from './guides';

/**
 * The guides menu in the bar (modernization pass, 2026-12-10): a question-mark button, where help is expected, that
 * lists the interactive guides. A press on one starts it (or goes on from the step it was left at) and closes the
 * menu; a finished guide is marked and can be taken again. A guide about one part of a page (`contextual`) is not
 * listed: its own help button starts it there. It follows the bell's and the account menu's pattern: Esc
 * closes it and gives focus back to the button, and so does a press outside.
 */
export function GuidesMenu({ language }: { readonly language: Language }) {
  const { open, setOpen, container, button } = useDisclosure();
  const { place, done, start } = useGuides();
  const t = useMemo(() => translator(language), [language]);
  const pathname = usePathname();
  const id = useId();
  const titleId = useId();
  useEffect(() => {
    setOpen(false);
  }, [pathname, setOpen]);
  // Asked for from the account menu (a phone, where this menu's own button is not shown): the list opens, and focus
  // goes to its first guide, since the row that asked is in a menu that closes.
  useEffect(() => {
    const onAsked = () => {
      setOpen(true);
      requestAnimationFrame(() => container.current?.querySelector<HTMLElement>('ul button')?.focus());
    };
    window.addEventListener(GUIDES_OPEN, onAsked);
    return () => window.removeEventListener(GUIDES_OPEN, onAsked);
  }, [setOpen, container]);
  return (
    <div ref={container} className={styles.menu}>
      <button
        ref={button}
        type="button"
        className={styles.trigger}
        data-guide="guides"
        aria-label={t('guides.open')}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <NamedIcon name="help" size={22} />
      </button>
      <div id={id} role="group" aria-labelledby={titleId} className={styles.panel} hidden={!open}>
        <h2 id={titleId} className={styles.panelTitle}>
          {t('guides.title')}
        </h2>
        <p className={styles.panelLead}>{t('guides.lead')}</p>
        <ul className={styles.list}>
          {GUIDES.filter((guide) => guide.contextual !== true).map((guide) => {
            const active = place?.id === guide.id;
            const finished = done.includes(guide.id);
            let state: 'active' | 'done' | 'new' = 'new';
            if (active) {
              state = 'active';
            } else if (finished) {
              state = 'done';
            }
            return (
              <li key={guide.id}>
                <button
                  type="button"
                  className={styles.guide}
                  data-state={state}
                  onClick={() => {
                    setOpen(false);
                    start(guide.id, active ? 'kept' : 'first');
                  }}
                >
                  <span className={styles.guideWords}>
                    <span className={styles.guideTitle}>{t(guideName(guide.id))}</span>
                    <span className={styles.guideSummary}>{t(guideSummary(guide.id))}</span>
                  </span>
                  {state === 'new' ? null : (
                    <span className={styles.guideState} data-state={state}>
                      {state === 'done' ? <NamedIcon name="check" size={14} /> : null}
                      {state === 'done' ? t('guides.doneMark') : t('guides.activeMark')}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
