import Link from 'next/link';

import { notFoundFor } from '@/app/not-found';
import { MaterialActions } from '@/components/MaterialActions';
import { MaterialDeleteAction } from '@/components/MaterialDeleteAction';
import { MaterialOriginalLink } from '@/components/MaterialOriginalLink';
import { MaterialPlace } from '@/components/MaterialPlace';
import { MaterialRefresher } from '@/components/MaterialRefresher';
import { PageHeader, PageSubtitle } from '@/components/PageHeader';
import { PageView, pictureUrl } from '@/components/PageView';
import { Notice } from '@/components/Notice';
import { ProposalList } from '@/components/ProposalList';
import { ProposalsHeader } from '@/components/ProposalsHeader';
import { OUTLINE_FIELD, QualityReport, UNREADABLE_FIELD } from '@/components/QualityReport';
import { StatePill } from '@/components/StatePill';
import { SupersededVersions } from '@/components/SupersededVersions';
import { placeOfBelonging, progressOf } from '@/components/uploads/types';
import { isSuspended, limitCount, resetText, type LimitUse } from '@/limits';
import { errorText, failureText, messagesFor, translator } from '@/messages';
import { pageParam } from '@/paging';
import { isCoreKey, type NamedRecordType } from '@/record-types';
import { currentPreferences } from '@/preferences';
import { accountUsage } from '@/server/accounts';
import { listAllCampaigns, listAllSystems, listMaterialProposals, type RecordType } from '@/server/library';
import { listPage } from '@/server/list-page';
import { getMaterial, getPage, getReport, materialDeletion } from '@/server/materials';
import { currentSessionToken } from '@/server/session-cookies';

import { systemLabel } from '../../campaigns/rows';
import { approveAllProposalsAction, decideProposalAction } from '../../proposal-actions';
import { approveAllTexts, mergeTargets, proposalItem, proposalListTexts, systemRecordTypes, type MergeTargets } from '../../systems/rows';
import { belongingText } from '../rows';

import { changePlaceAction, deleteMaterialAction, materialAction, removeVersionAction } from './actions';
import styles from './page.module.css';

/**
 * A material's page (Story 1.14), minimal for now: its name and the state of its newest version. Another owner's id,
 * an unknown one or a malformed one shows the single "Não encontrado." page. Since Story 1.15 the pill shows the pages
 * done of the total while processing, a failed material says why under it, and the page refreshes itself every 5 s
 * while its state is moving and the tab is visible. Since Story 1.17 the pill names what is being read ("lendo texto ·
 * 40 de 364 páginas", "lendo por OCR · 12 de 80 páginas"), and while processing or needing review the page lists the
 * pages read directly, read by OCR and still waiting, and the unreadable ones when there are any. Since Story 1.19 a
 * material that needs review or is ready links to its first page ("Ver páginas"). Since Story 1.20 a material that
 * needs review shows its quality report (the counts as numerals, the outline, the warnings and the unreadable pages)
 * and the actions the backend allows (Aceitar, Reprocessar páginas com falha, Descartar); a ready one shows the report
 * read-only; a failed one says why, then offers Tentar de novo and Descartar. The pages read directly, by OCR and still
 * waiting are listed while processing only.
 *
 * Story 3.3: "Onde pertence" says where the material belongs, in a sentence, and "Alterar" opens a form to change it
 * ({@link MaterialPlace}): one of the campaigns in use, one system or several systems, read here with the material.
 * Once saved, the page shows the new place and "Vale a partir da próxima pergunta.".
 *
 * Usability pass (2026-11-21): the page has the shared header (the way back to "Meus Arquivos", the name, the state
 * under it), then the actions the backend allows, then two columns: the facts on the left (where it belongs, the page
 * counts, the quality report) and, once the material needs review or is ready and has pages, a preview of its first
 * page on the right with "Ver páginas" under it. A failed material says why in a notice under the header.
 *
 * Third round: the report's outline and unreadable pages are paged (`?outline=`, `?unreadable=`), so a long book no
 * longer makes this page many screens long; the first page's preview is no taller than the window leaves room for.
 *
 * Story 3.4: the page shows the material's current version (the newest one not discarded). A ready material offers
 * "Substituir" (the guided upload, for a new version) and "Reprocessar" ({@link MaterialActions}); while a new version is
 * on its way, a line under the state says that the previous version (its pages) keeps serving until the GM accepts it.
 *
 * Story 3.4 part B: "Excluir" in the header ({@link MaterialDeleteAction}) deletes the material after a confirmation
 * that names its versions and pages (read here with the material), then Meus Arquivos opens with the toast. A material
 * with superseded versions lists them in "Versões anteriores" ({@link SupersededVersions}), each with "Remover".
 *
 * Story 4.4: after the quality report, "Propostas de ontologia" lists the record types and terms the material proposed
 * that wait for the GM ({@link ProposalList}, paged on `?proposals=`), with the same decisions as the system's
 * "Ontologia" tab; on a material in several systems each names the system it was proposed to, since each system decides
 * on its own. Nothing shows while none is pending. While some are, a notice under the page's actions says how many the
 * file proposed and links to them, and their heading has "Como funciona?" beside it with a line that says what they are
 * ({@link ProposalsHeader}). "Aprovar todas", above them, approves every pending proposal of the
 * material as proposed after a confirmation; one whose name is taken stays, with the model's suggestion in its row.
 *
 * Story 8.6 part A: "Baixar original" sits in the header before "Excluir" ({@link MaterialOriginalLink}), a plain link to
 * the relay route that streams the cleaned original, shown only when the material has one (`original` is not null).
 */
/** The query field that carries the page of the material's proposals (Story 4.4). */
const PROPOSALS_FIELD = 'proposals';
/** How many proposals a page of the material's holds. */
const PROPOSALS_SIZE = 10;

/** The failure of a version whose pages do not fit the account's month (Story 9.3). */
const PAGE_LIMIT = 'ingestion.page_limit';

/** Which text a material refused for its pages gets: no page is processed now (Story 9.9), it fits in no month, it fits now, or it waits for the reset. */
function pageLimitText(pages: number, { value, used }: LimitUse): 'suspended' | 'never' | 'fits' | 'over' {
  if (isSuspended({ value })) {
    return 'suspended';
  }
  if (pages > value) {
    return 'never';
  }
  return used + pages <= value ? 'fits' : 'over';
}

export default async function MaterialPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams?: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const [{ id }, query, { language }, token] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<Readonly<Record<string, string | string[] | undefined>>>({}),
    currentPreferences(),
    currentSessionToken(),
  ]);
  const t = translator(language);
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const [material, campaigns, systems, deletion] = await Promise.all([
    getMaterial(token ?? '', id),
    listAllCampaigns(token ?? ''),
    listAllSystems(token ?? ''),
    materialDeletion(token ?? '', id),
  ]);
  if (!material.ok) {
    notFoundFor(material.problem);
    return <Notice status="danger" language={language} message={errorText(material.problem, language)} />;
  }
  // Story 10.4: the sample library's system and campaign hold no upload, so neither is offered as a place.
  const places = {
    campaigns: campaigns.ok
      ? campaigns.data.filter((item) => !item.sample).map((item) => ({ id: item.id, name: item.name, system: { id: item.system.id, name: systemLabel(item.system, t) } }))
      : [],
    systems: systems.ok ? systems.data.filter((item) => !item.sample).map((item) => ({ id: item.id, name: systemLabel(item, t) })) : [],
    current: null,
  };
  const belongingTexts = messagesFor(language).material.belonging;
  // Nothing to pick because the lists could not be loaded: the page says why instead of offering "Alterar".
  const failed = [campaigns, systems].find((result) => !result.ok);
  const unavailable =
    places.campaigns.length === 0 && places.systems.length === 0 && failed !== undefined && !failed.ok
      ? errorText(failed.problem, language)
      : null;
  const { state, pages, failure, serving } = material.data;
  // Story 9.3: refused for its pages, the material names them, the limit and when it resets; without them, plain words.
  const usage = state === 'failed' && failure === PAGE_LIMIT ? await accountUsage(token ?? '') : null;
  const use = usage?.ok && !usage.data.unlimited ? usage.data.pages : null;
  const reset = resetText(use?.resetsAt, language);
  const failureMessage =
    use === null || reset === null || pages === undefined
      ? failureText(failure, language)
      : t(`material.pageLimit.${pageLimitText(pages.total, use)}`, {
          pages: limitCount(pages.total, language),
          value: limitCount(use.value, language),
          used: limitCount(use.used, language),
          reset,
        });
  // Story 3.4 part B: a backend before 1.24.0 sends no `superseded` (a rollback): read as none.
  const superseded = material.data.superseded ?? [];
  const actions = material.data.actions ?? [];
  const reviewed = state === 'needs_review' || state === 'ready';
  const report = reviewed ? await getReport(token ?? '', id) : null;
  const progress = state === 'processing' && pages !== undefined ? progressOf(pages) : null;
  const word = progress?.phase ? t(`material.phase.${progress.phase}`) : t(`material.state.${state}`);
  const detail = progress === null ? undefined : t('material.pages', { done: progress.done, total: progress.total });
  // Story 3.4: while a new version is on its way, the ready one keeps serving. A backend before 1.23.0 sends no
  // `serving` (a rollback): read as none.
  let servingText: string | null = null;
  if (serving !== null && serving !== undefined) {
    if (serving.pages === null) {
      servingText = t('material.serving.noPages');
    } else {
      servingText = serving.pages === 1 ? t('material.serving.pagesOne') : t('material.serving.pagesOther', { pages: serving.pages });
    }
  }
  const counts =
    pages !== undefined && state === 'processing'
      ? [
          { key: 'readDirectly', value: pages.readDirectly },
          { key: 'readByOcr', value: pages.readByOcr },
          { key: 'waiting', value: Math.max(pages.total - pages.done, 0) },
          ...(pages.unreadable > 0 ? [{ key: 'unreadable', value: pages.unreadable }] : []),
        ]
      : [];
  const first = reviewed && (pages?.total ?? 0) > 0 ? await getPage(token ?? '', id, 1) : null;
  // Story 4.4: the material's pending proposals, with what each may be merged into in its own system.
  const proposals = await listPage(
    (ask) => listMaterialProposals(token ?? '', material.data.id, ask),
    pageParam(query[PROPOSALS_FIELD]),
    PROPOSALS_SIZE,
  );
  const proposalSystems = proposals.ok ? [...new Set(proposals.data.rows.map((proposal) => proposal.systemId))] : [];
  // Story 4.4 part B: a report that counts a type the GM approved names it from the record types of the material's
  // systems, read once per system with those the proposals' merge choices need.
  const approvedCounted = report?.ok === true && report.data.records.some((record) => !isCoreKey(record.type));
  const belongingSystems = [
    ...material.data.belonging.systems.map((system) => system.id),
    ...(material.data.belonging.campaign ? [material.data.belonging.campaign.system.id] : []),
  ];
  const typeSystems = [...new Set([...proposalSystems, ...(approvedCounted ? belongingSystems : [])])];
  const systemTypes = new Map<string, RecordType[]>(
    await Promise.all(typeSystems.map(async (system) => [system, await systemRecordTypes(token ?? '', system)] as const)),
  );
  const targets = new Map<string, MergeTargets>(
    await Promise.all(
      proposalSystems.map(async (system) => [system, await mergeTargets(token ?? '', system, t, systemTypes.get(system))] as const),
    ),
  );
  const reportTypes: NamedRecordType[] = approvedCounted
    ? belongingSystems.flatMap((system) => (systemTypes.get(system) ?? []).filter((type) => type.core === null))
    : [];
  const systemNames = new Map(places.systems.map((system) => [system.id, system.name]));
  const several = material.data.belonging.systems.length > 1;
  const proposalTexts = messagesFor(language).systems.proposals;
  const firstPage = first !== null && first.ok ? first.data : null;
  const pagesHref = `/files/${encodeURIComponent(material.data.id)}/pages/1`;
  return (
    <>
      <PageHeader
        title={material.data.name}
        back={{ href: '/files', label: t('shell.entries.files') }}
        actions={
          <>
            {material.data.original ? (
              <MaterialOriginalLink materialId={material.data.id} original={material.data.original} language={language} />
            ) : null}
            <MaterialDeleteAction
              key={`delete-${material.data.id}`}
              id={material.data.id}
              name={material.data.name}
              counts={deletion.ok ? deletion.data : null}
              language={language}
              action={deleteMaterialAction}
            />
          </>
        }
      >
        <PageSubtitle>
          <span className={styles.label}>{t('material.stateLabel')}</span>
          <StatePill state={state} word={word} detail={detail} />
        </PageSubtitle>
      </PageHeader>
      {servingText === null ? null : (
        <p className={styles.serving} data-serving="">
          {servingText}
        </p>
      )}
      {state === 'failed' ? (
        <Notice status="danger" language={language} message={failureMessage} dismissible={false} />
      ) : null}
      <MaterialActions
        id={material.data.id}
        name={material.data.name}
        actions={actions}
        pages={pages?.done}
        ready={state === 'ready'}
        language={language}
        action={materialAction}
      />
      {/* The proposals are the page's last part, under the report: a GM who arrives when the reading ends is told of them here. */}
      {proposals.ok && proposals.data.paging.total > 0 ? (
        <Notice
          status="info"
          language={language}
          message={
            proposals.data.paging.total === 1
              ? proposalTexts.noticeOne
              : t('systems.proposals.noticeOther', { count: proposals.data.paging.total })
          }
          link={{ href: '#material-proposals', label: proposalTexts.noticeLink }}
          dismissible={false}
          live={false}
        />
      ) : null}
      <div className={styles.columns} data-preview={firstPage === null ? 'none' : 'shown'}>
        <div className={styles.facts}>
          <MaterialPlace
            id={material.data.id}
            version={material.data.version}
            summary={belongingText(material.data.belonging, t, language)}
            place={placeOfBelonging(material.data.belonging)}
            places={places}
            unavailable={unavailable}
            texts={{
              label: belongingTexts.label,
              change: belongingTexts.change,
              formLabel: belongingTexts.formLabel,
              save: belongingTexts.save,
              cancel: belongingTexts.cancel,
              saved: belongingTexts.saved,
              picker: messagesFor(language).upload.dialog.belonging,
            }}
            action={changePlaceAction}
          />
          <SupersededVersions
            key={`superseded-${material.data.id}`}
            materialId={material.data.id}
            versions={superseded}
            language={language}
            action={removeVersionAction}
          />
          {counts.length === 0 ? null : (
            <section className={styles.counts} aria-labelledby="material-counts">
              <h2 id="material-counts" className={styles.sectionHeading}>
                {t('material.counts.label')}
              </h2>
              {progress === null ? null : (
                <progress
                  className={styles.progress}
                  value={progress.done}
                  max={Math.max(progress.total, 1)}
                  aria-label={t('material.pages', { done: progress.done, total: progress.total })}
                />
              )}
              <dl className={styles.countList}>
                {counts.map(({ key, value }) => (
                  <div key={key} className={styles.count} data-count={key}>
                    <dt>{t(`material.counts.${key as 'readDirectly' | 'readByOcr' | 'waiting' | 'unreadable'}`)}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {report === null ? null : report.ok ? (
            <QualityReport
              materialId={material.data.id}
              pages={pages}
              report={report.data}
              language={language}
              outlinePage={pageParam(query[OUTLINE_FIELD])}
              unreadablePage={pageParam(query[UNREADABLE_FIELD])}
              recordTypes={reportTypes}
            />
          ) : (
            <p className={styles.failure}>{errorText(report.problem, language)}</p>
          )}
          {!proposals.ok ? (
            <p className={styles.failure}>{errorText(proposals.problem, language)}</p>
          ) : proposals.data.paging.total === 0 ? null : (
            <section className={styles.proposals} aria-labelledby="material-proposals">
              <ProposalsHeader
                id="material-proposals"
                heading={proposalTexts.heading}
                headingClassName={styles.sectionHeading}
                intro={proposalTexts.introMaterial}
                help={proposalTexts.help}
              />
              <ProposalList
                label={proposalTexts.heading}
                items={proposals.data.rows.map((proposal) =>
                  proposalItem(
                    proposal,
                    t,
                    targets.get(proposal.systemId) ?? { record_type: [], term: [] },
                    several ? (systemNames.get(proposal.systemId) ?? null) : null,
                  ),
                )}
                texts={proposalListTexts(language)}
                action={decideProposalAction}
                approveAll={{
                  action: approveAllProposalsAction,
                  scope: 'material',
                  id: material.data.id,
                  texts: approveAllTexts(t, proposals.data.paging.total),
                }}
                pages={{
                  paging: proposals.data.paging,
                  path: `/files/${encodeURIComponent(material.data.id)}`,
                  query: Object.fromEntries(
                    Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
                  ),
                  field: PROPOSALS_FIELD,
                }}
                language={language}
              />
            </section>
          )}
        </div>
        {firstPage === null ? null : (
          <section className={styles.preview} aria-labelledby="material-preview">
            <h2 id="material-preview" className={styles.sectionHeading}>
              {t('preview.heading')}
            </h2>
            {firstPage.picture === null && firstPage.text === null ? (
              <p className={styles.note}>{t('preview.none')}</p>
            ) : (
              <div className={styles.previewPage}>
                <PageView page={firstPage} pictureSrc={pictureUrl(material.data.id, 1)} language={language} caption={false} />
              </div>
            )}
            <p className={styles.pages}>
              <Link className={styles.pagesLink} href={pagesHref}>
                {t('material.viewPages')}
              </Link>
            </p>
          </section>
        )}
      </div>
      {reviewed && firstPage === null ? (
        <p className={styles.pages}>
          <Link className={styles.pagesLink} href={pagesHref}>
            {t('material.viewPages')}
          </Link>
        </p>
      ) : null}
      <MaterialRefresher state={state} />
    </>
  );
}
