import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { systemRecordTypes } from '@/app/(signed-in)/systems/rows';
import { notFoundFor } from '@/app/not-found';
import { ArtifactDeleteAction } from '@/components/ArtifactDeleteAction';
import { ArtifactEditor } from '@/components/ArtifactEditor';
import { ArtifactExport } from '@/components/artifacts/ArtifactExport';
import { ArtifactOverride } from '@/components/artifacts/ArtifactOverride';
import { ArtifactRelations, type ShownRelation } from '@/components/artifacts/ArtifactRelations';
import { ArtifactScopeSection } from '@/components/artifacts/ArtifactScopeSection';
import { ArtifactSharing, type SharingCampaign } from '@/components/artifacts/ArtifactSharing';
import { BalanceCheckSection } from '@/components/artifacts/BalanceCheckSection';
import { shownBalanceCheck } from '@/components/artifacts/balanceCheckView';
import { RuleCheckSection, type ShownRuleCheck } from '@/components/artifacts/RuleCheckSection';
import { shownConflicts } from '@/components/artifacts/ruleCheckView';
import { NoteMove } from '@/components/artifacts/NoteMove';
import { ArtifactVersions, type ArtifactVersionRow } from '@/components/ArtifactVersions';
import { AnswerMarkdown } from '@/components/conversation/AnswerMarkdown';
import { References } from '@/components/conversation/References';
import { Notice } from '@/components/Notice';
import { PageHeader, PageSubtitle } from '@/components/PageHeader';
import { RecordFields } from '@/components/RecordFields';
import { artifactScopeOf } from '@/artifact-scope';
import { uploadDay } from '@/dates';
import { errorText, translator, type Language, type Translate } from '@/messages';
import { pageParam } from '@/paging';
import { currentPreferences } from '@/preferences';
import { balanceOffered, typeLabel } from '@/record-types';
import { artifactVersionsPage, getArtifact, type ArtifactVersionSummary, type RuleCheck } from '@/server/artifacts';
import { parseReferences } from '@/client/conversation';
import { everyCampaign, getCampaign, type RecordType } from '@/server/library';
import { currentSessionToken } from '@/server/session-cookies';
import { everyShield, getShield } from '@/server/shields';

import {
  deleteArtifactAction,
  moveNoteAction,
  overrideTargetsAction,
  relateAction,
  relationTargetsAction,
  removeOverrideAction,
  restoreArtifactAction,
  scopeAction,
  setOverrideAction,
  shareAction,
  startBalanceCheckAction,
  startRuleCheckAction,
  unrelateAction,
  updateArtifactAction,
} from '../actions';
import styles from '../artifacts.module.css';
import { shieldName } from '../../../rows';
import {
  artifactBack,
  artifactEditorTexts,
  artifactOverrideTexts,
  artifactRelationsTexts,
  artifactSharingTexts,
  artifactTypeOptions,
  artifactVersionsTexts,
  balanceCheckTexts,
  fromOf,
  ruleCheckFailure,
  ruleCheckTexts,
} from '../texts';

type Query = Readonly<Record<string, string | string[] | undefined>>;

type Props = {
  readonly params: Promise<{ readonly id: string; readonly artifactId: string }>;
  readonly searchParams?: Promise<Query>;
};

/** How many versions a page of "Versões" holds. */
const VERSIONS_PAGE_SIZE = 10;
/** A version's number in the address (`?version=`): from 1, at most nine digits; anything else is ignored. */
const VERSION = /^[1-9]\d{0,8}$/;
/** `?via=versions`: the version was opened from the page's own "Versões", not from an answer's reference. */
const VIA_VERSIONS = 'versions';

/** The version the address asks for (`?version=`), or null for the newest. */
function versionOf(value: unknown): number | null {
  return typeof value === 'string' && VERSION.test(value) ? Number(value) : null;
}

/**
 * The address of the artifact's page, on version `version` (null: the newest), keeping where it was opened from and,
 * above 1, the page of "Versões" shown (`page`).
 */
function artifactHref(campaignId: string, artifactId: string, from: string | null, version: number | null, page = 1): string {
  const query = new URLSearchParams();
  if (from !== null) {
    query.set('from', from);
  }
  if (version !== null) {
    query.set('version', String(version));
    query.set('via', VIA_VERSIONS);
  }
  if (page > 1) {
    query.set('page', String(page));
  }
  const text = query.toString();
  return `/campaigns/${encodeURIComponent(campaignId)}/artifacts/${encodeURIComponent(artifactId)}${text === '' ? '' : `?${text}`}`;
}

/** A version's row: "Versão 2 · Espada de Kael · 26 de nov. de 2026". */
function versionLabel(version: ArtifactVersionSummary, t: Translate, language: Language): string {
  return t('artifacts.versions.row', { number: version.number, name: version.name, date: uploadDay(version.createdAt, language) });
}

/**
 * A rule check as "Conflitos" shows it (Story 7.5 part A): its state, its failure's sentence, the line naming the version
 * it read when that is older than the newest (`currentVersion`), and each conflict with its source reference drawn as
 * an answer's ({@link References}, its number the conflict's) and its pills' labels. Null before any check.
 */
function shownRuleCheck(
  check: RuleCheck | null,
  currentVersion: number,
  campaignId: string,
  types: readonly RecordType[],
  t: Translate,
): ShownRuleCheck | null {
  if (check === null) {
    return null;
  }
  return {
    state: check.state,
    failure: check.state === 'failed' ? ruleCheckFailure(check.code, t) : null,
    // Story 7.5 part B: a check linked by its save is of version 1; only one of no version has none.
    olderVersion:
      check.version !== null && check.version !== undefined && check.version < currentVersion
        ? t('artifacts.ruleCheck.checkedVersion', { version: check.version })
        : null,
    conflicts: shownConflicts(check.conflicts, campaignId, types, t),
  };
}

/** The page's title: the artifact's name (of the version shown), else "Artefatos" when it cannot be read. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ id, artifactId }, query, { language }, token] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<Query>({}),
    currentPreferences(),
    currentSessionToken(),
  ]);
  const artifact = await getArtifact(token ?? '', id, artifactId, versionOf(query.version));
  return { title: artifact.ok ? artifact.data.name : translator(language)('campaigns.page.artifacts') };
}

/**
 * An artifact's page (Story 5.1): its name as the title, the way back to its campaign's artifacts tab (to "Personagens"
 * when it was opened from there, `from=characters`), and its record type as the subtitle (a core type by its
 * translation, an approved one by the name its system gives it); then its fields as a two-column list
 * ({@link RecordFields}, as a record's page reads, closed by a rule; none drawn without fields); then its content as
 * plain text, its line breaks kept (never raw HTML); then its sources, which for an artifact written by hand say there
 * are none. Another owner's artifact, one of another campaign, an unknown one or a malformed one shows the single "Não
 * encontrado." page; another failure is a notice.
 *
 * Story 5.2:
 * - The newest version's fields and content sit in {@link ArtifactEditor}: "Editar" edits the name, type, fields and
 *   content in place, and a save stores the next version ("Artefato atualizado." and "Vale a partir da próxima
 *   pergunta.").
 * - `?version=N` (a positive number; anything else is ignored) shows that version read-only, as a reference that cited
 *   it opens it: a notice says which version is shown ("citada numa resposta", or only its number when it was opened
 *   from "Versões", `via=versions`) with a link to the newest, and there is no editor. A number the artifact does not
 *   have is "Não encontrado.". The newest version's number leads to the page's own address (without `version`), so
 *   the editor always lives there and a save or restore, which reads the address again, shows the newest.
 * - "Versões" ({@link ArtifactVersions}) lists the versions newest first, paged (`?page=`): each row opens its version,
 *   the newest is tagged "atual", and the others have "Restaurar".
 *
 * Story 5.2 part B: "Excluir" in the header ({@link ArtifactDeleteAction}), on every version shown, deletes the artifact
 * after a confirmation that names it by its current name (read again on an earlier version's page), and lands on the
 * artifacts tab (or "Personagens", `from=characters`) with a toast.
 *
 * Story 5.4 part A:
 * - Every artifact's content is sanitized Markdown, through the answers' renderer ({@link AnswerMarkdown}) with no
 *   citation mark, its single line breaks kept (so hand-written text keeps its lines).
 * - "Fontes" lists a saved draft's references ({@link References}, as under an answer, without opening the source
 *   view): a source deleted since shows "fonte removida" and no link. One written by hand keeps its sentence.
 * - An artifact saved from a draft links to the conversation it came from, while that conversation exists.
 *
 * Story 5.5 part A: "Substituição" ({@link ArtifactOverride}), between the fields and "Fontes", on every version shown
 * (the mark is the artifact's, not a version's): the record it overrides as a link to its page, or that it overrides
 * none, with "Substituir um registro" (the picker) or "Remover substituição". From Story 7.2 the link opens the
 * campaign's record page, which leads back here.
 *
 * Story 7.2: opened from the item encyclopedia (`from=items`), the way back, the delete and every link of "Versões"
 * lead back to that tab, as they do for "Personagens".
 *
 * Story 5.5 part B: "Relacionados" ({@link ArtifactRelations}), after "Substituição", on every version shown too: the
 * records the artifact is related to, from either side, each linking to its page (an artifact's, or
 * `/search/records/{id}`) with its type and tier and "Remover", and "Relacionar um registro" (the picker's related
 * mode).
 *
 * Story 5.6 part A:
 * - "Compartilhamento" ({@link ArtifactSharing}), after "Relacionados", on every version shown: the other campaigns of
 *   the artifact's system (those in use, and an archived one only while the artifact is shared with it, marked
 *   "Arquivada") as checkboxes, ticked when it is shared with them, and "Salvar"; with no other campaign, one sentence
 *   and "Nova campanha" (on the artifact's system).
 * - An artifact shared into this campaign from another (`sharedFrom`) reads read-only here: its name, type, fields,
 *   content and "Fontes", under the line "Compartilhado da campanha {A}." with "Abrir na campanha {A}" (its own page).
 *   Nothing that calls an own-campaign route shows: no editor, "Excluir", "Versões", "Substituição", "Relacionados" or
 *   "Compartilhamento". A cited version (`?version=`) still says which one it is, with a link to the newest here.
 *
 * Story 5.6 part B: the artifacts tab and "Personagens" of the campaign it is shared into list it, marked "Compartilhado
 * de {A}", and open this read-only page. In its own campaign, "Excluir" names the campaigns it is shared with ("Também
 * sai de: …").
 *
 * Story 5.7 part A: "Exportar" ({@link ArtifactExport}) in the header, beside "Excluir" on an own artifact's page and
 * alone on a shared one's, on the current version only (never on `?version=N`): PDF, TXT, Markdown or JPG, downloaded
 * through this site's relay with a toast.
 *
 * Story 6.2: a note a Shield holds (`shieldId`) says "No escudo «Nome»" under the header, a link to its Shield's screen,
 * and its way back leads there too (the Shield read with the page; without it, the line is left out and the way back is
 * the artifacts tab's), and its editor shows the type as fixed
 * text ("Nota"), with no select. The editor keeps what was typed while the browser has no connection.
 *
 * Story 7.5 part A: a rule artifact of this campaign (its newest version a rule) has "Conflitos"
 * ({@link RuleCheckSection}) after "Substituição", on every version shown (the check is the artifact's newest): its
 * newest check against the rules in scope, started and run again from there; a conflict's "Editar" opens the editor,
 * which only the newest version's page holds. An artifact shared into this campaign has none.
 *
 * Story 7.6 part A: an artifact of this campaign whose newest version is of an offered type (an item, a spell, a
 * creature or a type the GM approved: {@link balanceOffered}) has "Equilíbrio" ({@link BalanceCheckSection}) after
 * "Conflitos", on every version shown: its newest check against the content of the same level in scope, started and run
 * again from there. An artifact shared into this campaign has none.
 *
 * "Onde vale" ({@link ArtifactScopeSection}, contract 1.99.0), before "Compartilhamento", on every version shown: the
 * artifact's campaign alone, or its whole system, which leaves nothing to share one by one.
 *
 * Opened from "Artefatos" of the profile menu (`from=artifacts`), the way back, the delete and every link of "Versões"
 * lead back there; "Editar" of one of its rows adds `edit=1`, which opens the page on the editor's form.
 */
export default async function ArtifactPage({ params, searchParams }: Props) {
  const [{ id, artifactId }, query, { language }, token] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<Query>({}),
    currentPreferences(),
    currentSessionToken(),
  ]);
  const t = translator(language);
  // The signed-in layout has already sent a visitor without a session to the sign-in screen.
  const [artifact, campaign] = await Promise.all([
    getArtifact(token ?? '', id, artifactId, versionOf(query.version)),
    getCampaign(token ?? '', id),
  ]);
  if (!artifact.ok) {
    notFoundFor(artifact.problem);
    return <Notice status="danger" language={language} message={errorText(artifact.problem, language)} dismissible={false} />;
  }
  const { name, recordType, fields, content, version, currentVersion, conversationId, overrides } = artifact.data;
  // Story 5.6 part A: shared into this campaign from its own (absent from a backend before contract 1.52.0: never).
  const sharedFrom = artifact.data.sharedFrom ?? null;
  // A shared artifact's page stays in this campaign (the address's); every other is its own campaign's.
  const campaignId = sharedFrom === null ? artifact.data.campaignId : id;
  const references = parseReferences(artifact.data.references);
  const linkText = (text: string, address: string) => t('conversation.link', { text, address });
  const from = fromOf(query.from);
  const older = version !== currentVersion;
  const scope = artifactScopeOf(artifact.data.scope);
  if (!older && versionOf(query.version) !== null) {
    redirect(artifactHref(campaignId, artifact.data.id, from, null));
  }
  const shownFields = (
    <>
      <RecordFields fields={fields} t={t} />
      {content === null ? null : (
        <section className={styles.section} aria-labelledby="artifact-content">
          <h2 id="artifact-content" className={styles.heading}>
            {t('artifacts.page.content')}
          </h2>
          <div className={styles.content}>
            <AnswerMarkdown text={content} linkText={linkText} hardBreaks />
          </div>
        </section>
      )}
    </>
  );
  const sources = (types: readonly RecordType[]) => (
    <section className={styles.section} aria-labelledby="artifact-sources">
      <h2 id="artifact-sources" className={styles.heading}>
        {t('artifacts.page.sources')}
      </h2>
      {references.length === 0 ? (
        <p className={styles.none}>{t('artifacts.page.noSources')}</p>
      ) : (
        <References references={references} campaignId={campaignId} t={t} recordTypes={types} />
      )}
    </section>
  );
  const citedNotice = older ? (
    <Notice
      status="warning"
      language={language}
      message={t(query.via === VIA_VERSIONS ? 'artifacts.page.olderVersion' : 'artifacts.page.citedVersion', { version })}
      link={{ href: artifactHref(campaignId, artifact.data.id, from, null), label: t('artifacts.versions.viewCurrent') }}
      dismissible={false}
    />
  ) : null;
  if (sharedFrom !== null) {
    // Story 5.6 part A: read-only, with no call to a route of the artifact's own campaign.
    const types = campaign.ok ? await systemRecordTypes(token ?? '', campaign.data.system.id) : [];
    const ownPage = `/campaigns/${encodeURIComponent(sharedFrom.campaignId)}/artifacts/${encodeURIComponent(artifact.data.id)}`;
    return (
      <>
        <PageHeader
          title={name}
          back={artifactBack(campaignId, from, t)}
          // Story 5.7 part A: the current version only; it is read in this campaign, where it is shared.
          actions={older ? undefined : <ArtifactExport campaignId={campaignId} ids={[artifact.data.id]} language={language} />}
        >
          <PageSubtitle>{typeLabel(recordType, types, t)}</PageSubtitle>
        </PageHeader>
        <p className={styles.origin}>
          {t('artifacts.share.sharedFrom', { campaign: sharedFrom.name })}{' '}
          <Link className={styles.originLink} href={ownPage}>
            {t('artifacts.share.openIn', { campaign: sharedFrom.name })}
          </Link>
        </p>
        {citedNotice}
        {shownFields}
        {sources(types)}
      </>
    );
  }
  const versionsPage = pageParam(query.page);
  // Story 6.2: the Shield holding a note (absent from a backend before contract 1.57.0: none).
  const shieldId = artifact.data.shieldId ?? null;
  // The campaign was read beside the artifact: without it, the type is named by its key's translation or the key.
  const [types, versions, newest, others, shield, campaignShields] = await Promise.all([
    campaign.ok ? systemRecordTypes(token ?? '', campaign.data.system.id) : [],
    artifactVersionsPage(token ?? '', campaignId, artifact.data.id, versionsPage, VERSIONS_PAGE_SIZE),
    // Story 5.2 part B: "Excluir" names the artifact by its current name, also on an earlier version's page.
    older ? getArtifact(token ?? '', campaignId, artifact.data.id) : null,
    // Story 5.6 part A: the system's campaigns in use, for "Compartilhamento".
    campaign.ok ? everyCampaign(token ?? '', { system: campaign.data.system.id }) : null,
    shieldId === null ? null : getShield(token ?? '', campaignId, shieldId),
    // Story 6.2 part B: the Shields a held note can move to, on its current version only.
    shieldId === null || older ? null : everyShield(token ?? '', campaignId),
  ]);
  // Story 6.2: a note's way back leads to its Shield, when the Shield could be read.
  const shieldBack = shield?.ok
    ? { href: `/campaigns/${encodeURIComponent(campaignId)}/shields/${encodeURIComponent(shield.data.id)}`, label: shieldName(shield.data, t) }
    : null;
  // Story 6.2: a held note stays a note, so its editor offers that one type, shown as text.
  const editorTypes = shieldId === null ? artifactTypeOptions(types, t) : [{ key: recordType, label: typeLabel(recordType, types, t) }];
  const currentName = newest?.ok ? newest.data.name : name;
  // Story 5.6 part B: "Excluir" names the campaigns it also leaves, as the newest read has them (none: not shared).
  const leaves = ((newest?.ok ? newest.data : artifact.data).sharedWith ?? []).map((row) => row.name);
  // Absent from a backend before contract 1.51.0: no relation then.
  const related: readonly ShownRelation[] = (artifact.data.related ?? []).map((row) => ({
    recordId: row.recordId,
    name: row.name,
    typeLabel: typeLabel(row.recordType, types, t),
    tier: row.tier === 'campaign' || row.tier === 'system' || row.tier === 'other' ? row.tier : null,
    href: row.artifact
      ? `/campaigns/${encodeURIComponent(campaignId)}/artifacts/${encodeURIComponent(row.recordId)}`
      : `/search/records/${encodeURIComponent(row.recordId)}`,
    removed: row.removed,
  }));
  // Story 5.6 part A: the other campaigns of the system in use, by name, then the archived ones it is shared with
  // (absent from a backend before contract 1.52.0: shared with none).
  const sharedWith = artifact.data.sharedWith ?? [];
  const sharedIds = new Set(sharedWith.map((row) => row.campaignId));
  const inUse: SharingCampaign[] = (others?.ok ? others.data.items : [])
    .filter((row) => row.id !== campaignId)
    .map((row) => ({ id: row.id, name: row.name, archived: false, shared: sharedIds.has(row.id) }));
  const listed = new Set(inUse.map((row) => row.id));
  const sharing: SharingCampaign[] = [
    ...[...inUse].sort((a, b) => a.name.localeCompare(b.name, language)),
    ...sharedWith
      .filter((row) => !listed.has(row.campaignId) && row.campaignId !== campaignId)
      .map((row) => ({ id: row.campaignId, name: row.name, archived: row.archived, shared: true })),
  ];
  // Every page link of "Versões" keeps the version shown and where the page was opened from.
  const pageQuery: Record<string, string> = {};
  if (from !== null) {
    pageQuery.from = from;
  }
  if (older) {
    pageQuery.version = String(version);
    if (query.via === VIA_VERSIONS) {
      pageQuery.via = VIA_VERSIONS;
    }
  }
  const rows: ArtifactVersionRow[] = versions.ok
    ? versions.data.rows.map((row) => ({
        number: row.number,
        label: versionLabel(row, t, language),
        href: artifactHref(campaignId, artifact.data.id, from, row.number === currentVersion ? null : row.number, versionsPage),
        current: row.number === currentVersion,
        shown: row.number === version,
      }))
    : [];
  return (
    <>
      <PageHeader
        title={name}
        back={shieldBack ?? artifactBack(campaignId, from, t)}
        actions={
          <>
            {/* Story 5.7 part A: "Exportar" beside "Excluir", on the current version only. */}
            {older ? null : <ArtifactExport campaignId={campaignId} ids={[artifact.data.id]} language={language} />}
            <ArtifactDeleteAction
              campaignId={campaignId}
              artifactId={artifact.data.id}
              name={currentName}
              from={from}
              language={language}
              action={deleteArtifactAction}
              sharedWith={leaves}
            />
          </>
        }
      >
        <PageSubtitle>{typeLabel(recordType, types, t)}</PageSubtitle>
      </PageHeader>
      {shield?.ok && campaignShields?.ok ? (
        // Story 6.2 part B: "Mover" beside the Shield, to the campaign's other live Shields; read again under the new one.
        <NoteMove
          key={shield.data.id}
          campaignId={campaignId}
          artifactId={artifact.data.id}
          inShield={t('shields.notes.inShield', { name: shieldName(shield.data, t) })}
          shieldHref={shieldBack?.href ?? ''}
          shields={campaignShields.data.items
            .filter((row) => row.id !== shield.data.id)
            .map((row) => ({ id: row.id, label: shieldName(row, t) }))}
          texts={{
            move: t('shields.notes.move.open'),
            moveTo: t('shields.notes.move.to'),
            none: t('shields.notes.move.none'),
            submit: t('shields.notes.move.submit'),
            cancel: t('shields.notes.move.cancel'),
          }}
          action={moveNoteAction}
        />
      ) : shield?.ok ? (
        <p className={styles.origin}>
          <Link className={styles.originLink} href={`/campaigns/${encodeURIComponent(campaignId)}/shields/${encodeURIComponent(shield.data.id)}`}>
            {t('shields.notes.inShield', { name: shieldName(shield.data, t) })}
          </Link>
        </p>
      ) : null}
      {conversationId ? (
        <p className={styles.origin}>
          <Link className={styles.originLink} href={`/questions/${encodeURIComponent(conversationId)}`}>
            {t('artifacts.page.conversation')}
          </Link>
        </p>
      ) : null}
      {older ? (
        <>
          {citedNotice}
          {shownFields}
        </>
      ) : (
        <ArtifactEditor
          campaignId={campaignId}
          artifactId={artifact.data.id}
          version={version}
          values={{ recordType, name, fields, content: content ?? '' }}
          types={editorTypes}
          texts={artifactEditorTexts(t)}
          startOpen={query.edit === '1'}
          action={updateArtifactAction}
        >
          {shownFields}
        </ArtifactEditor>
      )}
      <ArtifactOverride
        campaignId={campaignId}
        artifactId={artifact.data.id}
        from={from}
        override={
          // Null for none (and absent from a backend before contract 1.50.0).
          overrides
            ? {
                recordId: overrides.recordId,
                name: overrides.name,
                typeLabel: typeLabel(overrides.recordType, types, t),
                removed: overrides.removed,
              }
            : null
        }
        types={artifactTypeOptions(types, t)}
        recordType={recordType}
        texts={artifactOverrideTexts(t)}
        language={language}
        setAction={setOverrideAction}
        removeAction={removeOverrideAction}
        load={overrideTargetsAction}
      />
      {(newest?.ok ? newest.data : artifact.data).recordType === 'rule' ? (
        <RuleCheckSection
          campaignId={campaignId}
          artifactId={artifact.data.id}
          check={shownRuleCheck(artifact.data.ruleCheck ?? null, currentVersion, campaignId, types, t)}
          canEdit={!older}
          texts={ruleCheckTexts(t)}
          startAction={startRuleCheckAction}
          overrideAction={setOverrideAction}
        />
      ) : null}
      {balanceOffered((newest?.ok ? newest.data : artifact.data).recordType) ? (
        <BalanceCheckSection
          campaignId={campaignId}
          artifactId={artifact.data.id}
          check={shownBalanceCheck(artifact.data.balanceCheck ?? null, currentVersion, campaignId, types, t)}
          texts={balanceCheckTexts(t)}
          startAction={startBalanceCheckAction}
        />
      ) : null}
      <ArtifactRelations
        campaignId={campaignId}
        artifactId={artifact.data.id}
        related={related}
        types={artifactTypeOptions(types, t)}
        recordType={recordType}
        texts={artifactRelationsTexts(t)}
        language={language}
        relateAction={relateAction}
        unrelateAction={unrelateAction}
        load={relationTargetsAction}
      />
      <ArtifactScopeSection
        // Read back after a save, the choice starts again from what is stored.
        key={`scope-${scope}`}
        campaignId={campaignId}
        artifactId={artifact.data.id}
        scope={scope}
        language={language}
        action={scopeAction}
      />
      {/* Valid in the whole system, every campaign has it already: nothing is left to tick (the ticks made are kept). */}
      {scope === 'system' ? null : <ArtifactSharing
        // Read back after a save, the boxes start again from what is stored.
        key={sharing.map((row) => `${row.id}:${row.shared ? 1 : 0}`).join(',')}
        campaignId={campaignId}
        artifactId={artifact.data.id}
        campaigns={sharing}
        newCampaignHref={campaign.ok ? `/campaigns/new?system=${encodeURIComponent(campaign.data.system.id)}` : '/campaigns/new'}
        texts={artifactSharingTexts(t)}
        action={shareAction}
      />}
      {sources(types)}
      {versions.ok ? (
        <ArtifactVersions
          campaignId={campaignId}
          artifactId={artifact.data.id}
          currentVersion={currentVersion}
          rows={rows}
          pages={{
            paging: versions.data.paging,
            path: `/campaigns/${encodeURIComponent(campaignId)}/artifacts/${encodeURIComponent(artifact.data.id)}`,
            query: pageQuery,
          }}
          older={older}
          from={from}
          texts={artifactVersionsTexts(t)}
          language={language}
          action={restoreArtifactAction}
        />
      ) : (
        <Notice status="danger" language={language} message={errorText(versions.problem, language)} dismissible={false} />
      )}
    </>
  );
}
