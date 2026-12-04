import type { Metadata } from 'next';

import { correctRecordAction, deleteRecordAction } from '@/app/(signed-in)/records/actions';
import { correctionTexts, deletionTexts, typeOptions } from '@/app/(signed-in)/records/correction';
import { systemRecordTypes } from '@/app/(signed-in)/systems/rows';
import { notFoundFor } from '@/app/not-found';
import { Notice } from '@/components/Notice';
import { PageHeader, PageSubtitle } from '@/components/PageHeader';
import { RecordCorrection } from '@/components/RecordCorrection';
import { RecordFields } from '@/components/RecordFields';
import { RecordReferences } from '@/components/RecordReferences';
import { RecordRelated } from '@/components/RecordRelated';
import { searchHref } from '@/components/search/search-address';
import { searchAddressOf, type SearchParams } from '@/components/search/search-params';
import { errorText, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { recordTypeName, typeLabel } from '@/record-types';
import { currentCampaign, getCampaignRecord } from '@/server/library';
import { currentSessionToken } from '@/server/session-cookies';

/** The page's title: the search's, until the record's name is known (a record's name is never in the address). */
export async function generateMetadata(): Promise<Metadata> {
  const { language } = await currentPreferences();
  return { title: translator(language)('search.title') };
}

type Props = {
  readonly params: Promise<{ readonly recordId: string }>;
  readonly searchParams?: Promise<SearchParams>;
};

/**
 * A record result's page (Story 4.3 part B): `/search/records/{id}?q=…&s=…&tier=…&material=…&type=…&page=…`, the record
 * as the current campaign shows it, read from `GET /api/v1/campaigns/{id}/records/{recordId}` (only a record of an
 * accepted version in the campaign's current scope, any tier). Its name is the title, its record type the subtitle,
 * then its fields (`RecordFields`, as part A's page draws them) and its source references, each of which opens the
 * source view at its page on the ground of the campaign's current scope, the record's passages there marked. The way
 * back is the search it was opened from, with its address (query, stored search, filters and page), labelled with the
 * search's title. A record outside the scope (switched off, not accepted, another account's, unknown or malformed), or
 * no current campaign, shows the single "Não encontrado." page; another failure is a notice. Story 4.5: "Corrigir" opens
 * the record's correction there too ({@link RecordCorrection}), its type among the campaign's system's record types.
 * Story 4.5 part B: "Excluir" beside it asks for confirmation, deletes the record as the campaign shows it and goes back
 * to the search it was opened from with the toast "Registro excluído.". Story 5.5 part B: "Relacionados", before
 * "Fontes", lists the current campaign's artifacts related to the record, each a link to its page; it shows only when
 * there is one. Story 10.4: in the sample campaign the record is the sample library's: read-only (no "Corrigir", no
 * "Excluir"), the SRD's attribution in the source view of its references.
 */
export default async function SearchRecordPage({ params, searchParams }: Props) {
  const [{ recordId }, query, { language }, token] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<SearchParams>({}),
    currentPreferences(),
    currentSessionToken(),
  ]);
  const t = translator(language);
  const back = { href: searchHref(searchAddressOf(query)), label: t('search.title') };
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const campaign = await currentCampaign(token ?? '');
  if (!campaign.ok) {
    notFoundFor(campaign.problem);
    return <Notice status="danger" language={language} message={errorText(campaign.problem, language)} dismissible={false} />;
  }
  const [record, types] = await Promise.all([
    getCampaignRecord(token ?? '', campaign.data.id, recordId),
    systemRecordTypes(token ?? '', campaign.data.system.id),
  ]);
  if (!record.ok) {
    notFoundFor(record.problem);
    return (
      <>
        <PageHeader title={t('search.title')} back={back} />
        <Notice status="danger" language={language} message={errorText(record.problem, language)} dismissible={false} />
      </>
    );
  }
  const { name, recordType, fields, references, version } = record.data;
  // Story 10.4: a record of the sample campaign is the sample library's, read-only, its sources the SRD's.
  const sample = campaign.data.sample === true;
  // Absent from a backend before contract 1.51.0: none then.
  const related = (record.data.related ?? []).map((row) => ({
    artifactId: row.artifactId,
    href: `/campaigns/${encodeURIComponent(campaign.data.id)}/artifacts/${encodeURIComponent(row.artifactId)}`,
    name: row.name,
    typeLabel: typeLabel(row.recordType, types, t),
  }));
  return (
    <>
      <PageHeader title={name} back={back}>
        <PageSubtitle>{recordTypeName(recordType, t)}</PageSubtitle>
      </PageHeader>
      {sample ? (
        <RecordFields fields={fields} t={t} />
      ) : (
        <RecordCorrection
          ground={{ kind: 'campaign', campaignId: campaign.data.id }}
          recordId={record.data.id}
          version={version}
          values={{ name, recordType: recordType.key, fields }}
          types={typeOptions(types, recordType, t)}
          texts={correctionTexts(t)}
          action={correctRecordAction}
          deletion={{ texts: deletionTexts(t), language, action: deleteRecordAction, after: { back: back.href } }}
        >
          <RecordFields fields={fields} t={t} />
        </RecordCorrection>
      )}
      <RecordRelated rows={related} heading={t('search.record.related')} label={t('search.record.relatedList')} />
      <RecordReferences
        ground={{ kind: 'scope', campaignId: campaign.data.id }}
        references={references}
        language={language}
        attribution={sample ? t('sample.attribution') : undefined}
      />
    </>
  );
}
