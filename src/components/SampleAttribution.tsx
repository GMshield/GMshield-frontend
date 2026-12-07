import type { ReactNode } from 'react';

import styles from './SampleAttribution.module.css';

/** A web address in the attribution: up to the next space (linear: no nested repetition). */
const ADDRESS = /https:\/\/\S+/g;

/**
 * The sample library's attribution (Story 10.4), its web addresses as links: each an `<a>` that opens in the same tab,
 * underlined, in the text colour (4.5:1 or better on every theme). A full stop or comma right after an address is the
 * sentence's, not the address's.
 */
export function SampleAttribution({ text }: { readonly text: string }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(ADDRESS)) {
    let href = match[0];
    while (href.endsWith('.') || href.endsWith(',')) {
      href = href.slice(0, -1);
    }
    parts.push(text.slice(at, match.index));
    parts.push(
      <a key={match.index} className={styles.link} href={href}>
        {href}
      </a>,
    );
    at = match.index + href.length;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

/**
 * The "Exemplo" mark (Story 10.4) after a system-tier source of the sample campaign, as the campaign switcher marks the
 * sample campaign: a small outlined word, then a space a reader hears.
 */
export function SampleMark({ label }: { readonly label: string }) {
  return (
    <>
      <span className={styles.mark}>{label}</span>{' '}
    </>
  );
}
