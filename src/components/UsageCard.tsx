import { limitSize, type LimitUse } from '@/limits';
import { translator, type Language } from '@/messages';

import { Card } from './PageHeader';
import styles from './UsageCard.module.css';
import { UsageMeter } from './UsageMeter';

export type UsageCardProps = {
  /** The account's use as the backend answers it, or null when it could not be read. */
  readonly usage: {
    readonly unlimited: boolean;
    readonly fileBytes: number;
    readonly storage: LimitUse;
    readonly pages: LimitUse;
    readonly questions: LimitUse;
  } | null;
  readonly language: Language;
};

/**
 * The Account page's "Uso e limites" (Story 9.3): the largest file, then a meter for each limit that fills up. An
 * allowlisted account reads "Sem limites" instead; a use that could not be read says so, and the page still works.
 */
export function UsageCard({ usage, language }: UsageCardProps) {
  const t = translator(language);
  return (
    <Card heading={t('usage.heading')} headingId="account-usage">
      {usage === null ? (
        <p className={styles.text}>{t('usage.unavailable')}</p>
      ) : usage.unlimited ? (
        <p className={styles.text}>{t('usage.unlimited')}</p>
      ) : (
        <div className={styles.meters}>
          <p className={styles.file}>
            <span className={styles.label}>{t('usage.labels.fileSize')}</span>
            <span>{t('usage.upTo', { value: limitSize(usage.fileBytes, language) })}</span>
          </p>
          <UsageMeter limit="storage" use={usage.storage} language={language} />
          <UsageMeter limit="pages" use={usage.pages} language={language} />
          <UsageMeter limit="questions" use={usage.questions} language={language} />
          <p className={styles.zone}>{t('usage.zone')}</p>
        </div>
      )}
    </Card>
  );
}
