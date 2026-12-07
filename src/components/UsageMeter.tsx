import { isSuspended, levelOf, limitCount, limitSize, resetText, type LimitUse } from '@/limits';
import { translator, type Language } from '@/messages';

import styles from './UsageMeter.module.css';

export type UsageMeterProps = {
  readonly limit: 'storage' | 'pages' | 'questions';
  readonly use: LimitUse;
  readonly language: Language;
};

/**
 * The use of one limit (Story 9.3): its label, "used of limit", a 4px bar and when it resets (Brasília time). From 80%
 * the bar is in the warning colour and from 100% in the danger colour, and a word says so, never the colour alone.
 */
export function UsageMeter({ limit, use, language }: UsageMeterProps) {
  const t = translator(language);
  const level = levelOf(use);
  const say = limit === 'storage' ? limitSize : limitCount;
  const amount = t(`usage.amounts.${limit}`, { used: say(use.used, language), value: say(use.value, language) });
  const suspended = isSuspended(use);
  const reset = suspended ? null : resetText(use.resetsAt, language);
  return (
    <div className={styles.meter} data-limit={limit} data-level={level}>
      <p className={styles.head}>
        <span className={styles.label}>{t(`usage.labels.${limit}`)}</span>
        <span className={styles.amount}>
          {amount}
          {level === 'normal' ? null : <strong className={styles.word}>{suspended ? t('usage.suspendedWord') : t(`usage.levels.${level}`)}</strong>}
        </span>
      </p>
      <progress
        className={styles.bar}
        value={Math.min(use.used, use.value)}
        max={Math.max(use.value, 1)}
        aria-label={t(`usage.labels.${limit}`)}
      />
      {reset === null ? null : <p className={styles.reset}>{t('usage.resets', { reset })}</p>}
    </div>
  );
}
