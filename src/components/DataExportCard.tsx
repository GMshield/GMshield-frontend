import type { ReactNode } from 'react';

import { errorText, translator, type Language } from '@/messages';
import type { Paging } from '@/paging';

import styles from './DataExportCard.module.css';
import { ExportDownload, ExportDownloaded } from './ExportDownload';
import { ExportRefresher } from './ExportRefresher';
import { ExportSubmit } from './ExportSubmit';
import { LocalTime } from './LocalTime';
import { originalHref } from './MaterialOriginalLink';
import { Notice } from './Notice';
import { Card } from './PageHeader';
import pill from './PillButton.module.css';
import { Pager } from './Pager';
import { formatSize } from './uploads/types';

/** The account's export as the card shows it (`DataExport`, contract 1.76.0). */
export type CardExport = {
  readonly id: string;
  readonly state: 'preparing' | 'ready' | 'failed';
  readonly expiresAt: string;
  readonly sizeBytes: number | null;
};

/** A material whose original the card offers: its id and name. */
export type CardOriginal = { readonly id: string; readonly name: string };

/** What the page read for the card: the export (null for none) or why it could not be read; the same for the list. */
export type DataExportCardProps = {
  readonly exported: { readonly ok: true; readonly data: CardExport | null } | { readonly ok: false; readonly problem: unknown };
  readonly originals:
    | { readonly ok: true; readonly rows: readonly CardOriginal[]; readonly paging: Paging; readonly path: string; readonly field: string }
    | { readonly ok: false; readonly problem: unknown };
  /** "Preparar exportação" and "Tentar de novo": a Server Action. */
  readonly action: () => Promise<void>;
  /** Where the export's archive is downloaded (the relay route). */
  readonly fileHref: (exportId: string) => string;
  readonly language: Language;
};

/**
 * The "Exportar dados" card of `/account` (Story 8.6 part B). With no export it offers "Preparar exportação"; while one
 * is prepared it says so and the page refreshes itself ({@link ExportRefresher}) until it is ready or has failed; ready,
 * it offers "Baixar exportação" (a plain link with `download` to the relay route; its accessible name adds "ZIP" and the
 * size) and until when it is kept; from part C a click on it turns it into the status of the download, with "O download
 * falhou? Baixar de novo", and the page refreshes itself until the export is gone (for at most 30 minutes after a
 * click), when "A exportação foi removida do servidor. Se o download não terminou, prepare outra." shows above
 * "Preparar exportação" ({@link ExportDownload}, {@link ExportDownloaded}); failed, it says so and offers "Tentar de
 * novo". Under it, the materials that have an
 * original, each with "Baixar original" (part A's route), paged on their own query field: the originals are not in the
 * archive. Every action is a form posted to a Server Action, so it works without JavaScript; only the refresh needs it.
 */
export function DataExportCard({ exported, originals, action, fileHref, language }: DataExportCardProps) {
  const t = translator(language);
  return (
    <Card heading={t('account.export.heading')} headingId="account-export">
      <p className={styles.lead}>{t('account.export.lead')}</p>
      {exported.ok ? (
        <ExportState exported={exported.data} action={action} fileHref={fileHref} language={language} />
      ) : (
        <Notice status="danger" language={language} message={errorText(exported.problem, language)} dismissible={false} />
      )}
      <section className={styles.originals} aria-labelledby="account-export-originals">
        <h3 id="account-export-originals" className={styles.subheading}>
          {t('account.export.originals')}
        </h3>
        <p className={styles.note}>{t('account.export.originalsLead')}</p>
        {!originals.ok ? (
          <Notice status="danger" language={language} message={errorText(originals.problem, language)} dismissible={false} />
        ) : originals.rows.length === 0 ? (
          <p className={styles.note}>{t('account.export.originalsEmpty')}</p>
        ) : (
          <>
            <ul className={styles.list} aria-label={t('account.export.originalsList')}>
              {originals.rows.map((material) => (
                <li key={material.id} className={styles.row}>
                  <span className={styles.name}>{material.name}</span>
                  <a
                    className={pill.pill}
                    data-variant="default"
                    data-original=""
                    href={originalHref(material.id)}
                    download
                    aria-label={t('account.export.originalLabel', { name: material.name })}
                  >
                    {t('material.original.action')}
                  </a>
                </li>
              ))}
            </ul>
            <Pager paging={originals.paging} path={originals.path} field={originals.field} language={language} compact />
          </>
        )}
      </section>
    </Card>
  );
}

function ExportState({
  exported,
  action,
  fileHref,
  language,
}: {
  readonly exported: CardExport | null;
  readonly action: () => Promise<void>;
  readonly fileHref: (exportId: string) => string;
  readonly language: Language;
}) {
  const t = translator(language);
  if (exported === null) {
    return (
      <div className={styles.ready} data-export-state="none">
        <ExportDownloaded text={t('account.export.removed')} />
        <form action={action} className={styles.actions}>
          <ExportSubmit>{t('account.export.prepare')}</ExportSubmit>
        </form>
      </div>
    );
  }
  switch (exported.state) {
    case 'preparing':
      return (
        <p className={styles.status} role="status" data-export-state="preparing">
          {t('account.export.preparing')}
          <ExportRefresher />
        </p>
      );
    case 'ready': {
      const size = formatSize(exported.sizeBytes ?? 0, language);
      return (
        <div className={styles.ready} data-export-state="ready">
          <ExportDownload
            key={exported.id}
            exportId={exported.id}
            href={fileHref(exported.id)}
            label={t('account.export.download')}
            ariaLabel={t('account.export.downloadLabel', { size })}
            downloading={t('account.export.downloading')}
            again={t('account.export.downloadAgain')}
          />
          <p className={styles.note}>
            {fill(t('account.export.until'), <LocalTime iso={exported.expiresAt} language={language} />)}
          </p>
        </div>
      );
    }
    case 'failed':
      return (
        <div className={styles.ready} data-export-state="failed">
          <p className={styles.status} role="status">
            {t('account.export.failed')}
          </p>
          <form action={action} className={styles.actions}>
            <ExportSubmit>{t('account.export.retry')}</ExportSubmit>
          </form>
        </div>
      );
  }
}

/** A sentence with one element in place of its `{time}`: the text before it, the element, the text after it. */
function fill(text: string, element: ReactNode) {
  const [before, after = ''] = text.split('{time}');
  return (
    <>
      {before}
      {element}
      {after}
    </>
  );
}
