import { EmptyState, PageHeader, PageSubtitle, Tabs } from '@/components/PageHeader';
import { ItemList, type ListRow } from '@/components/ItemList';
import { Notice } from '@/components/Notice';
import { SampleAttribution } from '@/components/SampleAttribution';
import { errorText, translator, type Language, type Translate } from '@/messages';
import { pageParam, pagingOf } from '@/paging';
import type { currentViews } from '@/preferences';
import { recordTypeName } from '@/record-types';
import type { GameSystem, SampleRecordSummary, SampleRecordType } from '@/server/library';
import { getSampleSystem } from '@/server/library';

import styles from '../systems.module.css';

const SAMPLE_TABS = ['materials', 'records'] as const;
type SampleTab = (typeof SAMPLE_TABS)[number];

/** A sample record type as {@link recordTypeName} reads a type: a core one by its key, another by its name. */
export function sampleTypeName(type: SampleRecordType, t: Translate): string {
  return recordTypeName({ name: type.name, core: type.core ? type.key : null }, t);
}

/** A sample record type's row: its name and record count; it opens the type's sample records. */
export function sampleRecordTypeRow(type: SampleRecordType, t: Translate, systemId: string): ListRow {
  return {
    id: type.key,
    label: sampleTypeName(type, t),
    detail: type.records === 1 ? t('systems.page.recordsOne') : t('systems.page.recordsOther', { count: type.records }),
    href: `/systems/${encodeURIComponent(systemId)}/sample-records/${encodeURIComponent(type.key)}`,
    state: null,
  };
}

/** A sample record's row: its name, with the material it was read from and its first page; it opens the record. */
export function sampleRecordRow(record: SampleRecordSummary, t: Translate, systemId: string): ListRow {
  return {
    id: record.id,
    label: record.name,
    detail: t('systems.records.from', { material: record.materialName, page: record.page }),
    href: `/systems/${encodeURIComponent(systemId)}/records/${encodeURIComponent(record.id)}`,
    state: null,
  };
}

/**
 * The sample library's record types that are not core (Story 10.4), named as they are stored, for a sample campaign's
 * conversation and search, whose system's own record types hold none of them; none when they cannot be read.
 */
export async function sampleNamedTypes(token: string, systemId: string): Promise<{ key: string; name: string }[]> {
  const system = await getSampleSystem(token, systemId);
  return system.ok ? system.data.recordTypes.filter((type) => !type.core).map((type) => ({ key: type.key, name: type.name })) : [];
}

/** The read-only note and the SRD's attribution, under a sample page's header. */
export function SampleNotes({ t }: { readonly t: Translate }) {
  return (
    <>
      <p className={styles.sampleNote}>{t('sample.readOnly')}</p>
      <p className={styles.sampleNote}>
        <strong>{t('sample.attributionLabel')}:</strong> <SampleAttribution text={t('sample.attribution')} />
      </p>
    </>
  );
}

/**
 * The account's sample system's page (Story 10.4): its name and edition, the read-only note and the SRD's attribution
 * under the header, with no "Editar", "Excluir", "Nova campanha" or ontology; then two tabs (`?tab=`), the sample
 * library's ready materials (the default; a row opens nothing, the material being the sample library's) and its record
 * types, each opening the type's records. A list is paged here, the backend sending it whole; an empty one says so in
 * one sentence; a refusal is a notice.
 */
export async function sampleSystemPage({
  system,
  token,
  language,
  views,
  query,
}: {
  readonly system: GameSystem;
  readonly token: string;
  readonly language: Language;
  readonly views: Awaited<ReturnType<typeof currentViews>>;
  readonly query: Readonly<Record<string, string | string[] | undefined>>;
}) {
  const t = translator(language);
  const tab: SampleTab = SAMPLE_TABS.find((key) => key === query.tab) ?? 'materials';
  const here = `/systems/${encodeURIComponent(system.id)}`;
  const sample = await getSampleSystem(token, system.id);
  let body;
  if (!sample.ok) {
    body = <Notice status="danger" language={language} message={errorText(sample.problem, language)} dismissible={false} />;
  } else {
    const view = tab === 'materials' ? views.files : views.recordTypes;
    const all: readonly ListRow[] =
      tab === 'materials'
        ? sample.data.materials.map((material) => ({ id: material.id, label: material.name, detail: null, href: null, state: null }))
        : sample.data.recordTypes.map((type) => sampleRecordTypeRow(type, t, system.id));
    const pages = Math.max(1, Math.ceil(all.length / view.size));
    const start = (Math.min(pageParam(query.page), pages) - 1) * view.size;
    const rows = all.slice(start, start + view.size);
    body =
      all.length === 0 ? (
        <EmptyState icon={tab === 'materials' ? 'file' : 'rules'} text={t(tab === 'materials' ? 'sample.noMaterials' : 'sample.noRecords')} />
      ) : (
        <ItemList
          key={tab}
          label={t(tab === 'materials' ? 'sample.materialList' : 'sample.recordTypeList')}
          rows={rows}
          pages={{ paging: pagingOf(all.length, start, rows.length, view.size), path: here, query: { tab } }}
          icon={tab === 'materials' ? 'file' : 'rules'}
          viewKey={tab === 'materials' ? 'files' : 'recordTypes'}
          view={view}
          language={language}
        />
      );
  }
  return (
    <>
      <PageHeader title={system.name} back={{ href: '/systems', label: t('shell.entries.systems') }}>
        {system.edition ? <PageSubtitle>{t('systems.edition', { edition: system.edition })}</PageSubtitle> : null}
        <SampleNotes t={t} />
      </PageHeader>
      <Tabs
        label={t('sample.sections')}
        tabs={SAMPLE_TABS.map((key) => ({ key, href: `${here}?tab=${key}`, label: t(`sample.${key}`), current: key === tab }))}
      />
      {body}
    </>
  );
}
