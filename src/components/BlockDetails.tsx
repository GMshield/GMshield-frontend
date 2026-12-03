import { translator, type Language, type Translate } from '@/messages';

import styles from './BlockDetails.module.css';
import { LocalTime } from './LocalTime';

/** An automatic block as the list of accounts carries it (Story 9.8). */
export type AutomaticBlock = {
  readonly kind: string;
  readonly count: number;
  readonly events: readonly { readonly at: string; readonly limit: string | null }[];
  readonly startedAt: string;
  readonly endsAt: string;
};

const KINDS = ['limit', 'upload', 'rate'] as const;
const LIMITS = ['file_size', 'storage', 'pages', 'questions'] as const;
const MINUTE = 60_000;

/** Why an account was blocked, in words; a kind without words still gives its count. */
export function reasonText(kind: unknown, count: unknown, t: Translate): string {
  const known = KINDS.find((value) => value === kind) ?? 'other';
  return t(`administration.accounts.block.reasons.${known}`, { count: Number(count) });
}

/** The limit that refused something, in words; null for one without words. */
export function limitText(limit: unknown, t: Translate): string | null {
  const known = LIMITS.find((value) => value === limit);
  return known === undefined ? null : t(`administration.accounts.block.limits.${known}`);
}

/** How long is left, in whole minutes, the last one rounded up; null when nothing is. */
function leftText(endsAt: string, now: number, t: Translate): string | null {
  const minutes = Math.ceil((new Date(endsAt).getTime() - now) / MINUTE);
  return minutes > 0 ? t('administration.accounts.block.left', { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : null;
}

/** What "Ver bloqueio" shows under the reason: when it began and ends, how long is left, and the last events. */
export function BlockDetails({ block, now, language }: { readonly block: AutomaticBlock; readonly now: number; readonly language: Language }) {
  const t = translator(language);
  return (
    <>
      <dl className={styles.facts}>
        <dt>{t('administration.accounts.block.started')}</dt>
        <dd>
          <LocalTime iso={block.startedAt} language={language} year />
        </dd>
        <dt>{t('administration.accounts.block.ends')}</dt>
        <dd>
          <LocalTime iso={block.endsAt} language={language} year />
        </dd>
        <dt>{t('administration.accounts.block.timeLeft')}</dt>
        <dd>{leftText(block.endsAt, now, t) ?? t('administration.accounts.block.over')}</dd>
      </dl>
      <h3 className={styles.heading}>{t('administration.accounts.block.events')}</h3>
      <ol className={styles.events}>
        {block.events.map((event, index) => {
          const limit = limitText(event.limit, t);
          return (
            <li key={`${event.at} ${index}`}>
              <LocalTime iso={event.at} language={language} year />
              {limit === null ? null : ` · ${limit}`}
            </li>
          );
        })}
      </ol>
    </>
  );
}
