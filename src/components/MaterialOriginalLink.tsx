import { translator, type Language } from '@/messages';

import styles from './PillButton.module.css';
import { formatSize } from './uploads/types';

/** The cleaned original a material serves (`Material.original`, contract 1.75.0). */
export type MaterialOriginal = {
  readonly format: 'pdf' | 'txt' | 'markdown';
  readonly sizeBytes: number;
};

/** The address of a material's original on this site: the relay route, which streams the backend's file. */
export function originalHref(materialId: string): string {
  return `/api/v1/materials/${encodeURIComponent(materialId)}/original`;
}

/**
 * "Baixar original" in a material's page header (Story 8.6 part A), beside "Excluir": a plain link to the relay route
 * with `download`, so the browser saves the stream to disk under the name the backend gives it, and a keyboard reaches
 * it as any link. It looks like the default pill; its accessible name adds the format and the size
 * ("Baixar original (PDF, 134,2 MB)"). The page shows it only when the material has an original.
 */
export function MaterialOriginalLink({
  materialId,
  original,
  language,
}: {
  readonly materialId: string;
  readonly original: MaterialOriginal;
  readonly language: Language;
}) {
  const t = translator(language);
  const label = t('material.original.label', {
    format: t(`material.original.format.${original.format}`),
    size: formatSize(original.sizeBytes, language),
  });
  return (
    <a className={styles.pill} data-variant="default" data-original="" href={originalHref(materialId)} download aria-label={label}>
      {t('material.original.action')}
    </a>
  );
}
