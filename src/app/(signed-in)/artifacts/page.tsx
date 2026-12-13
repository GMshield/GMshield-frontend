import type { Metadata } from 'next';

import { ArtifactDeleteAction } from '@/components/ArtifactDeleteAction';
import { ArtifactExportDialog } from '@/components/artifacts/ArtifactExportDialog';
import { ArtifactList } from '@/components/artifacts/ArtifactList';
import type { ListRow } from '@/components/ItemList';
import { Notice } from '@/components/Notice';
import { EmptyState, PageHeader, PageSubtitle } from '@/components/PageHeader';
import { PillLink } from '@/components/PillLink';
import { errorText, problemFields, translator } from '@/messages';
import { pageParam } from '@/paging';
import { currentPreferences, currentViews } from '@/preferences';
import { isRecordTypeKey, typeLabel } from '@/record-types';
import { artifactsPage, type ArtifactSummary } from '@/server/artifacts';
import { currentCampaign } from '@/server/library';
import { currentSessionToken } from '@/server/session-cookies';

import { deleteArtifactAction } from '../campaigns/[id]/artifacts/actions';
import { FROM_ARTIFACTS } from '../campaigns/[id]/artifacts/texts';
import { artifactRow } from '../campaigns/rows';
import { sectionMetadata } from '../section-metadata';
import { systemRecordTypes } from '../systems/rows';

/** The page's title, after its entry in the profile menu. */
export function generateMetadata(): Promise<Metadata> {
  return sectionMetadata('artifacts');
}

/**
 * "Artefatos" of the profile menu (2026-12-13): everything the GM created or saved from a conversation in the current
 * campaign, newest first, with the type chips and the pages of the campaign's own tab ({@link ArtifactList}). Each row
 * opens the artifact's page, and has "Editar" (the same page, open on its editor: `edit=1`) and "Excluir" (the artifact
 * page's confirmation), so nothing has to be opened to be managed. An artifact shared in from another campaign only
 * opens: it is read-only here. "Novo artefato" (the one solid pill) opens the form and "Exportar" offers the rows
 * shown. Every link carries `from=artifacts`, so the way back, a save and a delete lead back here. With no current
 * campaign one sentence says one is needed; a list that cannot be loaded says why.
 */
export default async function ArtifactsPage({
  searchParams,
}: {
  readonly searchParams?: Promise<Readonly<Record<string, string | string[] | undefined>>>;
} = {}) {
  const [query, { language }, views, token] = await Promise.all([
    searchParams ?? Promise.resolve<Readonly<Record<string, string | string[] | undefined>>>({}),
    currentPreferences(),
    currentViews(),
    currentSessionToken(),
  ]);
  const t = translator(language);
  const title = t('shell.entries.artifacts');
  const refused = (problem: unknown) => (
    <Notice status="danger" language={language} message={errorText(problem, language)} dismissible={false} />
  );
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const campaign = await currentCampaign(token ?? '');
  if (!campaign.ok) {
    return (
      <>
        <PageHeader title={title} />
        {problemFields(campaign.problem).code === 'request.not_found' ? (
          <EmptyState icon="artifacts" text={t('artifacts.library.noCampaign')}>
            <PillLink href="/campaigns">{t('artifacts.library.campaigns')}</PillLink>
          </EmptyState>
        ) : (
          refused(campaign.problem)
        )}
      </>
    );
  }
  const campaignId = campaign.data.id;
  const here = `/campaigns/${encodeURIComponent(campaignId)}`;
  const type = typeof query.type === 'string' && isRecordTypeKey(query.type) ? query.type : null;
  const [artifacts, recordTypes] = await Promise.all([
    artifactsPage(token ?? '', campaignId, type, pageParam(query.page), views.artifacts.size),
    // They name the rows' types and the chips (an approved type by the name its system gives it).
    systemRecordTypes(token ?? '', campaign.data.system.id),
  ]);
  const create = (
    <PillLink href={`${here}/artifacts/new?${type === null ? '' : `type=${encodeURIComponent(type)}&`}from=${FROM_ARTIFACTS}`} solid>
      {t('artifacts.new')}
    </PillLink>
  );
  const listed = artifacts.ok ? artifacts.data.list : null;
  const row = (artifact: ArtifactSummary): ListRow => {
    const shown = artifactRow(artifact, here, recordTypes, t, FROM_ARTIFACTS);
    if (artifact.sharedFrom) {
      return shown;
    }
    return {
      ...shown,
      actions: (
        <>
          <PillLink href={`${shown.href}&edit=1`} label={t('artifacts.library.editNamed', { name: artifact.name })} prefetch={false}>
            {t('artifacts.library.edit')}
          </PillLink>
          <ArtifactDeleteAction
            campaignId={campaignId}
            artifactId={artifact.id}
            name={artifact.name}
            from={FROM_ARTIFACTS}
            language={language}
            action={deleteArtifactAction}
            list={{ type, page: listed?.paging.page ?? 1 }}
          />
        </>
      ),
    };
  };
  const rows = listed === null ? [] : listed.rows.map(row);
  const none = listed !== null && listed.paging.total === 0 && type === null;
  return (
    <>
      <PageHeader
        title={title}
        actions={
          listed === null || none ? undefined : (
            <>
              {create}
              {rows.length === 0 ? null : (
                <ArtifactExportDialog
                  campaignId={campaignId}
                  rows={rows.map(({ id, label, detail }) => ({ id, label, detail }))}
                  language={language}
                />
              )}
            </>
          )
        }
      >
        <PageSubtitle>{t('artifacts.library.campaign', { name: campaign.data.name })}</PageSubtitle>
        <PageSubtitle>{t('artifacts.library.intro')}</PageSubtitle>
      </PageHeader>
      {!artifacts.ok ? (
        refused(artifacts.problem)
      ) : none ? (
        <EmptyState icon="artifacts" text={t('artifacts.empty')}>
          {create}
        </EmptyState>
      ) : (
        <ArtifactList
          rows={rows}
          paging={artifacts.data.list.paging}
          path="/artifacts"
          type={type}
          inUse={artifacts.data.types}
          typeName={(key) => typeLabel(key, recordTypes, t)}
          view={views.artifacts}
          language={language}
          t={t}
        />
      )}
    </>
  );
}
