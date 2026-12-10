'use client';

import { useSyncExternalStore } from 'react';

import { DEFAULT_LANGUAGE, LANGUAGES, errorText, translator, type Language } from '@/messages';
import { REQUEST_RATE } from '@/request-rate';

import styles from './ErrorScreen.module.css';
import { NamedIcon } from './Icons';
import { PillButton } from './PillButton';
import { PillLink } from './PillLink';
import { useProgress } from './useProgress';

/** The page's language, as the server declared it on `<html lang>`; the default while the server renders. */
function pageLanguage(): Language {
  return LANGUAGES.find((language) => language === document.documentElement.lang) ?? DEFAULT_LANGUAGE;
}

/**
 * What a page shows when it could not be built (usability pass, 2026-11-21): an unexpected failure used to end in the
 * framework's own bare page, in English. This says in the interface's language that the page could not be shown and
 * what to do next ("Tentar de novo" builds it again; "Ir para o início" leaves), never a code or a stack. It is the
 * body of `error.tsx` at the root and inside the signed-in shell, where the sidebar and the bar stay in place.
 *
 * Story 9.4: with `wait`, the page was refused for the request rate. It then says how many seconds to wait and offers
 * only "Tentar de novo": any other page would be refused too.
 */
export function ErrorScreen({
  retry,
  wait = null,
  language: given,
}: {
  readonly retry: () => void;
  readonly wait?: number | null;
  /** The language, when the server knows it; else the page's. */
  readonly language?: Language;
}) {
  const declared = useSyncExternalStore(
    () => () => undefined,
    pageLanguage,
    () => DEFAULT_LANGUAGE,
  );
  const language = given ?? declared;
  const t = translator(language);
  const [retrying, run] = useProgress();
  return (
    <div className={styles.screen} role="alert">
      <span className={styles.icon}>
        <NamedIcon name="error" size={28} />
      </span>
      <h1 className={styles.title}>
        {wait === null
          ? t('errorPage.title')
          : errorText({ category: 'limit', code: REQUEST_RATE, params: { retryAfterSeconds: wait } }, language)}
      </h1>
      {wait === null ? <p className={styles.text}>{t('errorPage.lead')}</p> : null}
      <div className={styles.actions}>
        <PillButton variant="solid" pending={retrying} disabled={retrying} onClick={() => run(() => retry())}>
          {t('errorPage.retry')}
        </PillButton>
        {wait === null ? <PillLink href="/">{t('errorPage.home')}</PillLink> : null}
      </div>
    </div>
  );
}
