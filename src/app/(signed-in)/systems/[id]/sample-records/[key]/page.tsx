import { notFoundFor } from '@/app/not-found';
import { ItemList } from '@/components/ItemList';
import { Notice } from '@/components/Notice';
import { EmptyState, PageHeader } from '@/components/PageHeader';
import { errorText, translator } from '@/messages';
import { pageParam } from '@/paging';
import { currentPreferences, currentViews } from '@/preferences';
import { getSystem, listSampleRecords, type SampleRecordType } from '@/server/library';
import { listPage } from '@/server/list-page';
import { currentSessionToken } from '@/server/session-cookies';

import { SampleNotes, sampleRecordRow, sampleTypeName } from '../../sample';

/**
 * A record type's records in the sample library (Story 10.4), opened from a row of the sample system's records tab:
 * the type's name as the title, the sample system's name as the way back, the read-only note and the SRD's attribution,
 * then the records alphabetical by name, a page at a time (`?page=`), each opening its read-only page. A system that is
 * not the account's sample system, or a key the library has no type for, shows the single "Não encontrado." page;
 * another failure is a notice.
 */
export default async function SampleRecordsPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string; readonly key: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const [{ id, key }, query, { language }, views, token] = await Promise.all([
    params,
    searchParams,
    currentPreferences(),
    currentViews(),
    currentSessionToken(),
  ]);
  const t = translator(language);
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const system = await getSystem(token ?? '', id);
  if (!system.ok) {
    notFoundFor(system.problem);
    return <Notice status="danger" language={language} message={errorText(system.problem, language)} dismissible={false} />;
  }
  const systemId = system.data.id;
  // The record type comes with its records: kept from the page's answer for the title.
  const seen: { type: SampleRecordType | null } = { type: null };
  const records = await listPage(
    async (ask) => {
      const result = await listSampleRecords(token ?? '', systemId, key, ask);
      if (result.ok) {
        seen.type = result.data.recordType;
      }
      return result;
    },
    pageParam(query.page),
    views.records.size,
  );
  if (!records.ok) {
    notFoundFor(records.problem);
    return <Notice status="danger" language={language} message={errorText(records.problem, language)} dismissible={false} />;
  }
  const here = `/systems/${encodeURIComponent(systemId)}/sample-records/${encodeURIComponent(key)}`;
  const shown = seen.type;
  return (
    <>
      <PageHeader
        title={shown === null ? key : sampleTypeName(shown, t)}
        back={{ href: `/systems/${encodeURIComponent(systemId)}?tab=records`, label: system.data.name }}
      >
        <SampleNotes t={t} />
      </PageHeader>
      {records.data.paging.total === 0 ? (
        <EmptyState icon="rules" text={t('sample.noRecords')} />
      ) : (
        <ItemList
          label={t('sample.recordList')}
          rows={records.data.rows.map((record) => sampleRecordRow(record, t, systemId))}
          pages={{ paging: records.data.paging, path: here }}
          icon="rules"
          viewKey="records"
          view={views.records}
          language={language}
        />
      )}
    </>
  );
}
