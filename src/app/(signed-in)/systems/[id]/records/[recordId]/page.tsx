import { correctRecordAction, deleteRecordAction } from '@/app/(signed-in)/records/actions';
import { correctionTexts, deletionTexts, typeOptions } from '@/app/(signed-in)/records/correction';
import { systemRecordTypes } from '@/app/(signed-in)/systems/rows';
import { notFoundFor } from '@/app/not-found';
import { Notice } from '@/components/Notice';
import { PageHeader } from '@/components/PageHeader';
import { RecordCorrection } from '@/components/RecordCorrection';
import { RecordFields } from '@/components/RecordFields';
import { RecordReferences } from '@/components/RecordReferences';
import { errorText, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { recordTypeName } from '@/record-types';
import { getRecord, getSampleRecord, getSampleSystem } from '@/server/library';
import { currentSessionToken } from '@/server/session-cookies';

import { SampleNotes, sampleTypeName } from '../../sample';

/**
 * A record's page (Story 4.3), as its system shows it: its name as the title, under its record type, which is the way
 * back to that type's list; then its fields as a two-column list (the field's name in label type, its value in body
 * type, as a campaign's overview reads), in stored order and closed by a rule; then its source references, each of
 * which opens the source view at that page of the record's version ({@link RecordReferences}). A record without
 * fields shows no empty list and no rule. Story 4.5: "Corrigir" under the fields opens the record's correction in their
 * place ({@link RecordCorrection}): its name, its type among the system's record types (core and approved) and its
 * fields, saved on the version read. Story 4.5 part B: "Excluir" beside it asks for confirmation, deletes the record and
 * goes to its record type's list with the toast "Registro excluído.". A record the system
 * does not show (another owner's, of a version that is not accepted or is superseded, of another system, unknown or
 * malformed) shows the single "Não encontrado." page; another failure is a notice.
 *
 * Story 10.4: a record the system does not hold may be the sample library's, read on the account's sample system: it
 * shows read-only (no "Corrigir", no "Excluir"), with the read-only note and the SRD's attribution under its title, and
 * its references open on the sample campaign's scope with the attribution in the source view.
 */
export default async function RecordPage({ params }: { readonly params: Promise<{ readonly id: string; readonly recordId: string }> }) {
  const [{ id, recordId }, { language }, token] = await Promise.all([params, currentPreferences(), currentSessionToken()]);
  const t = translator(language);
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const [record, types] = await Promise.all([getRecord(token ?? '', id, recordId), systemRecordTypes(token ?? '', id)]);
  if (!record.ok) {
    const sample = await getSampleRecord(token ?? '', id, recordId);
    if (sample.ok) {
      const system = await getSampleSystem(token ?? '', id);
      const campaignId = system.ok ? system.data.campaignId : null;
      return (
        <>
          <PageHeader
            title={sample.data.name}
            back={{
              href: `/systems/${encodeURIComponent(id)}/sample-records/${encodeURIComponent(sample.data.recordType.key)}`,
              label: sampleTypeName(sample.data.recordType, t),
            }}
          >
            <SampleNotes t={t} />
          </PageHeader>
          <RecordFields fields={sample.data.fields} t={t} />
          {campaignId ? (
            <RecordReferences
              ground={{ kind: 'scope', campaignId }}
              references={sample.data.references}
              language={language}
              attribution={t('sample.attribution')}
            />
          ) : null}
        </>
      );
    }
    notFoundFor(record.problem);
    return <Notice status="danger" language={language} message={errorText(record.problem, language)} dismissible={false} />;
  }
  const { name, recordType, fields, references, version } = record.data;
  const systemId = encodeURIComponent(id);
  return (
    <>
      <PageHeader title={name} back={{ href: `/systems/${systemId}/record-types/${encodeURIComponent(recordType.id)}`, label: recordTypeName(recordType, t) }} />
      <RecordCorrection
        ground={{ kind: 'system', systemId: id }}
        recordId={record.data.id}
        version={version}
        values={{ name, recordType: recordType.key, fields }}
        types={typeOptions(types, recordType, t)}
        texts={correctionTexts(t)}
        action={correctRecordAction}
        deletion={{ texts: deletionTexts(t), language, action: deleteRecordAction, after: { recordTypeId: recordType.id } }}
      >
        <RecordFields fields={fields} t={t} />
      </RecordCorrection>
      <RecordReferences ground={{ kind: 'record', systemId: id, recordId: record.data.id }} references={references} language={language} />
    </>
  );
}
