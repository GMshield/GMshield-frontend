'use client';

import { startTransition, useActionState, useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react';

import { MODEL_TIER } from '@/client/conversation';
import { uploadDay } from '@/dates';
import { translator, type Language, type Translate } from '@/messages';
import { pageOf } from '@/paging';

import { InfoTip } from './InfoTip';
import { useNotifications } from './notifications/NotificationsProvider';
import { Pager } from './Pager';
import { PillButton, SolidPillButton } from './PillButton';
import { changesBetween, foldedName, SCOPE_TIERS, scopeSentence, tierCounts, type Scope, type ScopeMaterial, type TierCount } from './scope';
import styles from './ScopeControls.module.css';
import formStyles from './SystemForm.module.css';
import { Switch } from './Switch';
import { TierLabel } from './TierLabel';

/**
 * What the scope controls show after a save (Story 3.6): the settings the backend answered (saved, or read again after
 * a stale save), the refusal's or the stale line's text, and whether the save went through. After any other refusal the
 * settings shown stay as they were.
 */
export type ScopeFormState = {
  readonly scope: Scope | null;
  readonly error: string | null;
  readonly saved: boolean;
};

export const NO_SCOPE_ANSWER: ScopeFormState = { scope: null, error: null, saved: false };

/** How many of a tier's materials show at once; the rest are a page away. */
export const MATERIALS_PER_PAGE = 10;

/** What the dialog around the controls asks of them: to close, which asks once first when there are unsaved changes. */
export type ScopeControlsHandle = {
  readonly requestClose: () => void;
};

export type ScopeControlsProps = {
  /** The campaign whose scope this is. A parent keys the controls by it, so another campaign starts them again. */
  readonly campaignId: string;
  /** Its scope settings as the page read them. */
  readonly scope: Scope;
  readonly language: Language;
  readonly action: (previous: ScopeFormState, form: FormData) => Promise<ScopeFormState>;
  /**
   * Inside the context bar's dialog: the bar ends with "Cancelar" (or "Fechar" with nothing unsaved) beside "Salvar",
   * and this is called once the draft is discarded and the dialog may close. Absent (the campaign page's scope tab), the
   * bar offers "Descartar alterações" instead.
   */
  readonly onClose?: () => void;
  readonly ref?: Ref<ScopeControlsHandle>;
};

type Switches = Partial<Record<(typeof SCOPE_TIERS)[number]['key'] | 'modelKnowledge', boolean>>;

/**
 * A draft of the settings: the switches changed over the ones stored, made on the version it started from (a newer
 * version read since makes it obsolete). It holds changes, not a copy of the settings, so a re-read at the same version
 * with materials added or deleted shows the new ones and never sends an id that is gone. `sent` marks the draft a save
 * took: a version a save answer brought (saved, or read again after a stale save, which says so itself) drops it
 * with no word.
 */
type Draft = { readonly base: number; readonly switches: Switches; readonly materials: ReadonlyMap<string, boolean>; readonly sent: boolean };

/** The stored settings with a draft's changes over them; a material no longer stored is left out. */
function withDraft(stored: Scope, draft: Draft): Scope {
  return {
    ...stored,
    ...draft.switches,
    materials: stored.materials.map((material) => {
      const on = draft.materials.get(material.id);
      return on === undefined ? material : { ...material, on };
    }),
  };
}

type States = { readonly on: string; readonly off: string };

/**
 * A campaign's scope panel, the same in the context bar's dialog and in the campaign page's scope tab (Story 3.6,
 * redesigned 2026-12-07). At the top, what the next answer will use in a sentence, a warning when nothing is on. Then a
 * section per tier: its switch, an info button, a one-line description and its "X of Y on" count; while the tier is on,
 * a filter field, "Ligar todos"/"Desligar todos" (acting on the materials the filter found, when one is typed) and the
 * tier's materials ten a page, each with the date it was added and where it belongs, so two of one name differ. Then
 * model knowledge, with what it does and the label its text carries. A press changes a draft only: the bar at the bottom
 * counts the unsaved changes, and "Salvar" sends the full settings once, on the version last read. Once saved, one
 * polite line says when it applies. A stale save shows the settings as they are now with a danger line; any other
 * refusal keeps the draft and shows its text. Nothing here decides what the campaign may use: the switches say what the
 * backend answered, or the draft over it (AD-9).
 */
export function ScopeControls({ campaignId, scope, language, action, onClose, ref }: ScopeControlsProps) {
  const t = translator(language);
  const [state, formAction, pending] = useActionState(action, NO_SCOPE_ANSWER);
  // The newest settings in hand: the ones the last answer brought, unless the page has since read newer ones.
  const stored = state.scope !== null && state.scope.version >= scope.version ? state.scope : scope;
  const [draft, setDraft] = useState<Draft | null>(null);
  const current = draft !== null && draft.base === stored.version ? draft : null;
  const shown = current === null ? stored : withDraft(stored, current);
  const changes = current === null ? 0 : changesBetween(stored, shown);
  // A draft with changes that a newer version read made obsolete, unless it is the one the last save sent.
  const dropped = draft !== null && current === null && !(draft.sent && state.scope !== null && state.scope.version > draft.base) && (Object.keys(draft.switches).length > 0 || draft.materials.size > 0);
  // Asked once ("Descartar 3 alterações não salvas?") on a request to close with unsaved changes; Esc again discards.
  const [asking, setAsking] = useState(false);
  // The answer on screen when the dialog last closed: it is not shown again when the dialog opens.
  const [closedOn, setClosedOn] = useState<ScopeFormState | null>(null);
  // Each closing starts the sections again (no filter, first pages) for the next opening.
  const [openings, setOpenings] = useState(0);
  const keepRef = useRef<HTMLButtonElement>(null);
  // Modernization pass (2026-12-10): a save answered after the dialog was closed has no line to show in: a toast says it.
  const closed = useRef(false);
  const { notify } = useNotifications();
  useEffect(() => {
    if (!closed.current || state === NO_SCOPE_ANSWER) {
      return;
    }
    closed.current = false;
    if (state.saved) {
      notify({ status: 'success', message: t('campaigns.scope.saved') });
    } else if (state.error !== null) {
      notify({ status: 'danger', message: state.error });
    }
    // Only a new answer speaks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const statusId = useId();
  const answer = state === closedOn ? NO_SCOPE_ANSWER : state;
  const states = { on: t('campaigns.scope.on'), off: t('campaigns.scope.off') };
  const sentence = scopeSentence(shown, t, language);

  // A change kept only where it differs from what is stored, so turning a switch back leaves nothing to save.
  function change(switches: Switches, materials: ReadonlyMap<string, boolean> = new Map()) {
    if (pending) {
      return;
    }
    setAsking(false);
    const nextSwitches: Switches = { ...current?.switches };
    for (const [key, on] of Object.entries(switches) as [keyof Switches, boolean][]) {
      if (stored[key] === on) {
        delete nextSwitches[key];
      } else {
        nextSwitches[key] = on;
      }
    }
    const nextMaterials = new Map(current?.materials);
    for (const material of stored.materials) {
      const on = materials.get(material.id);
      if (on !== undefined) {
        if (material.on === on) {
          nextMaterials.delete(material.id);
        } else {
          nextMaterials.set(material.id, on);
        }
      }
    }
    setDraft({ base: stored.version, switches: nextSwitches, materials: nextMaterials, sent: false });
  }

  function turnMaterials(ids: ReadonlySet<string>, on: boolean) {
    change({}, new Map([...ids].map((id) => [id, on])));
  }

  function save() {
    if (pending || changes === 0) {
      return;
    }
    const form = new FormData();
    form.set('campaign', campaignId);
    form.set('version', String(stored.version));
    form.set('campaignTier', String(shown.campaignTier));
    form.set('systemTier', String(shown.systemTier));
    form.set('otherTier', String(shown.otherTier));
    form.set('modelKnowledge', String(shown.modelKnowledge));
    for (const id of new Set(shown.materials.filter((material) => !material.on).map((material) => material.id))) {
      form.append('materialsOff', id);
    }
    setClosedOn(null);
    setDraft((before) => (before === null ? before : { ...before, sent: true }));
    startTransition(() => formAction(form));
  }

  function discard() {
    setDraft(null);
    setAsking(false);
  }

  // While a save runs, the draft stays: a refusal then still has the changes, shown at the next opening.
  function close() {
    if (!pending) {
      discard();
    }
    // Only a save still running can answer after the closing.
    closed.current = pending;
    setAsking(false);
    setClosedOn(state);
    setOpenings((count) => count + 1);
    onClose?.();
  }

  useImperativeHandle(ref, () => ({
    requestClose() {
      // A draft being saved is not unsaved: closing leaves the save running, its answer shown at the next opening.
      if (changes === 0 || asking || pending) {
        close();
        return;
      }
      setAsking(true);
      // The question takes the focus, so the keyboard answers it at once.
      requestAnimationFrame(() => keepRef.current?.focus());
    },
  }));

  const unsaved = changes === 1 ? t('campaigns.scope.unsavedOne') : t('campaigns.scope.unsavedOther', { count: changes });
  const status = pending ? '' : changes > 0 ? unsaved : answer.saved ? t('campaigns.scope.saved') : '';

  return (
    <div className={onClose === undefined ? styles.controls : `${styles.controls} ${styles.inDialog}`} aria-busy={pending}>
      <div className={styles.body}>
        <p className={sentence.nothing ? `${styles.sentence} ${styles.nothing}` : styles.sentence} data-testid="scope-sentence" data-nothing={sentence.nothing || undefined}>
          {sentence.text}
        </p>
        <ul key={openings} className={styles.sections}>
          {tierCounts(shown).map((count) => (
            <TierSection
              key={count.tier}
              count={count}
              materials={shown.materials.filter((material) => material.tier === count.tier)}
              t={t}
              language={language}
              disabled={pending}
              states={states}
              onTier={(on) => change({ [count.key]: on })}
              onMaterials={turnMaterials}
            />
          ))}
          <li className={styles.section}>
            <div className={styles.head}>
              <Switch label={t('campaigns.scope.modelKnowledge')} checked={shown.modelKnowledge} states={states} disabled={pending} onChange={(on) => change({ modelKnowledge: on })} />
              <InfoTip label={t('campaigns.scope.about', { name: t('campaigns.scope.modelKnowledge') })} text={t('campaigns.scope.modelTip')} />
            </div>
            <div className={styles.sub}>
              <p className={styles.description}>{t('campaigns.scope.modelInfo')}</p>
            </div>
            <p className={styles.example}>
              <span>{t('campaigns.scope.modelExample')}</span> <TierLabel tier={MODEL_TIER} t={t} />
            </p>
          </li>
        </ul>
      </div>
      <div className={styles.bar} data-unsaved={changes > 0 || asking || undefined}>
        <div className={styles.lines}>
          <p id={statusId} role="status" className={styles.status}>
            {status}
          </p>
          {pending ? null : answer.error !== null ? (
            <p role="alert" className={styles.error}>
              {answer.error}
            </p>
          ) : dropped ? (
            <p role="alert" className={styles.error}>
              {t('campaigns.scope.stale')}
            </p>
          ) : null}
          {asking ? (
            <p role="alert" className={styles.asking}>
              {changes === 1 ? t('campaigns.scope.leaveOne') : t('campaigns.scope.leaveOther', { count: changes })}
            </p>
          ) : null}
        </div>
        <div className={styles.actions}>
          {asking ? (
            <>
              <PillButton ref={keepRef} onClick={() => setAsking(false)}>
                {t('campaigns.scope.keepEditing')}
              </PillButton>
              <PillButton variant="danger" onClick={close}>
                {t('campaigns.scope.discardClose')}
              </PillButton>
            </>
          ) : (
            <>
              {onClose !== undefined ? (
                <PillButton onClick={close}>{changes > 0 && !pending ? t('campaigns.scope.cancel') : t('campaigns.scope.close')}</PillButton>
              ) : changes > 0 ? (
                <PillButton onClick={discard}>{t('campaigns.scope.discard')}</PillButton>
              ) : null}
              <SolidPillButton onClick={save} pending={pending} aria-disabled={pending || changes === 0 || undefined} aria-describedby={statusId}>
                {t('campaigns.scope.save')}
              </SolidPillButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type TierSectionProps = {
  readonly count: TierCount;
  readonly materials: readonly ScopeMaterial[];
  readonly t: Translate;
  readonly language: Language;
  readonly disabled: boolean;
  readonly states: States;
  readonly onTier: (on: boolean) => void;
  readonly onMaterials: (ids: ReadonlySet<string>, on: boolean) => void;
};

/**
 * A tier's section: its switch, info button, description and count; while it is on, the filter field, the bulk actions
 * and the tier's materials ten a page with a compact pager that turns pages here (no second scroll area). A new filter
 * starts from the first page. Off, it says it is not used, and its materials are not listed.
 */
function TierSection({ count, materials, t, language, disabled, states, onTier, onMaterials }: TierSectionProps) {
  const label = t(`campaigns.scope.${count.tier}`);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const filterId = useId();
  const folded = foldedName(query.trim());
  const found = folded === '' ? materials : materials.filter((material) => foldedName(material.name).includes(folded));
  const { rows, paging } = pageOf(found, page, MATERIALS_PER_PAGE);
  const filtering = folded !== '';
  const allOn = found.every((material) => material.on);
  const allOff = found.every((material) => !material.on);

  function turnFound(on: boolean) {
    if (!disabled && (on ? !allOn : !allOff)) {
      onMaterials(new Set(found.map((material) => material.id)), on);
    }
  }

  return (
    <li className={styles.section} data-tier={count.tier}>
      <div className={styles.head}>
        <Switch label={label} checked={count.enabled} states={states} disabled={disabled} onChange={onTier} />
        <InfoTip label={t('campaigns.scope.about', { name: label })} text={t(`campaigns.scope.${count.tier}Tip`)} />
      </div>
      <div className={styles.sub}>
        <p className={styles.description}>{t(`campaigns.scope.${count.tier}Info`)}</p>
        {count.enabled && count.total > 0 ? <p className={styles.count}>{t(count.on === 1 ? 'campaigns.scope.countOne' : 'campaigns.scope.countOther', { on: count.on, total: count.total })}</p> : null}
      </div>
      {!count.enabled ? (
        <p className={styles.note}>{t('campaigns.scope.tierOff')}</p>
      ) : materials.length === 0 ? (
        <p className={styles.note}>{t('campaigns.scope.noMaterials')}</p>
      ) : (
        <div className={styles.materials}>
          <div className={styles.tools}>
            <label className={styles.filter} htmlFor={filterId}>
              <span className={styles.filterLabel}>{t('campaigns.scope.filter')}</span>
              <input
                id={filterId}
                className={formStyles.input}
                type="search"
                value={query}
                maxLength={200}
                autoComplete="off"
                aria-label={t('campaigns.scope.filterOf', { tier: label })}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                onKeyDown={(event) => {
                  // Enter never submits or closes anything here. Esc clears a typed filter and stops there; on an empty
                  // field it goes on to the dialog.
                  if (event.key === 'Enter') {
                    event.preventDefault();
                  } else if (event.key === 'Escape' && query !== '') {
                    event.preventDefault();
                    event.stopPropagation();
                    setQuery('');
                    setPage(1);
                  }
                }}
              />
            </label>
            {found.length === 0 ? null : (
              <div className={styles.bulk}>
                <PillButton aria-disabled={disabled || allOn || undefined} onClick={() => turnFound(true)}>
                  {filtering ? t(found.length === 1 ? 'campaigns.scope.foundOnOne' : 'campaigns.scope.foundOnOther', { count: found.length }) : t('campaigns.scope.allOn')}
                </PillButton>
                <PillButton aria-disabled={disabled || allOff || undefined} onClick={() => turnFound(false)}>
                  {filtering ? t(found.length === 1 ? 'campaigns.scope.foundOffOne' : 'campaigns.scope.foundOffOther', { count: found.length }) : t('campaigns.scope.allOff')}
                </PillButton>
              </div>
            )}
          </div>
          {found.length === 0 ? (
            <p className={styles.note} role="status">
              {t('campaigns.scope.noMatch', { query: query.trim() })}
            </p>
          ) : (
            <>
              <ul className={styles.materialList} aria-label={t('campaigns.scope.materials', { tier: label })}>
                {rows.map((material) => (
                  <MaterialRow key={material.id} material={material} t={t} language={language} disabled={disabled} states={states} onTurn={(on) => onMaterials(new Set([material.id]), on)} />
                ))}
              </ul>
              <Pager compact paging={paging} onPage={setPage} language={language} label={t('campaigns.scope.pages', { tier: label })} />
            </>
          )}
        </div>
      )}
    </li>
  );
}

type MaterialRowProps = {
  readonly material: ScopeMaterial;
  readonly t: Translate;
  readonly language: Language;
  readonly disabled: boolean;
  readonly states: States;
  readonly onTurn: (on: boolean) => void;
};

/** A material's switch, then the date it was added and where it belongs, read as the switch's description. */
function MaterialRow({ material, t, language, disabled, states, onTurn }: MaterialRowProps) {
  const metaId = useId();
  const meta = materialMeta(material, t, language);
  return (
    <li className={styles.row}>
      <Switch label={material.name} checked={material.on} states={states} disabled={disabled} describedBy={meta === '' ? undefined : metaId} onChange={onTurn} />
      {meta === '' ? null : (
        <p id={metaId} className={styles.meta}>
          {meta}
        </p>
      )}
    </li>
  );
}

/** "Adicionado em 3 de dez. de 2026 · Campanha Mesa de quinta": the parts the backend gave, joined. */
export function materialMeta(material: ScopeMaterial, t: Translate, language: Language): string {
  const parts: string[] = [];
  if (typeof material.addedAt === 'string' && material.addedAt !== '') {
    parts.push(t('campaigns.scope.added', { date: uploadDay(material.addedAt, language) }));
  }
  const place = material.place;
  if (place !== null && place !== undefined) {
    parts.push(t(place.kind === 'campaign' ? 'campaigns.scope.placeCampaign' : 'campaigns.scope.placeSystem', { name: place.name }));
  }
  return parts.join(' · ');
}
