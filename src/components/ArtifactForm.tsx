'use client';

import { useActionState, useEffect, useId, useRef, useState, type FormEvent, type SetStateAction } from 'react';
import { flushSync } from 'react-dom';

import type { ArtifactFormField, ArtifactFormState } from '@/app/(signed-in)/campaigns/[id]/artifacts/form-state';
import type { ArtifactFrom } from '@/app/(signed-in)/campaigns/[id]/artifacts/texts';
import type { ArtifactScope } from '@/artifact-scope';
import { RULE_CHECK_CALLS, type RuleCheckCalls } from '@/client/ruleCheck';
import { problemFields, translator, type Language } from '@/messages';

import { ArtifactScopeField } from './artifacts/ArtifactScopeField';
import { RuleCheckResult } from './artifacts/RuleCheckResult';
import { checkIdOf, useRuleCheck } from './artifacts/useRuleCheck';
import { SolidPillButton } from './PillButton';
import { PillLink } from './PillLink';
import { RecordFieldsEditor, editorRows, type EditorDraft, type EditorTypeOption, type RecordFieldsEditorTexts } from './RecordFieldsEditor';
import formStyles from './SystemForm.module.css';

/** Every text of the form, in the interface's language (the server translates). */
export type ArtifactFormTexts = RecordFieldsEditorTexts & {
  readonly form: string;
  readonly content: string;
  readonly save: string;
  readonly cancel: string;
};

export type ArtifactFormProps = {
  /** The campaign the artifact is written in. */
  readonly campaignId: string;
  /** The record types of the campaign's system, core and approved, each named as this interface names it. */
  readonly types: readonly EditorTypeOption[];
  readonly texts: ArtifactFormTexts;
  /** The values to start from: the type chosen (`?type=`), nothing else. */
  readonly initial: ArtifactFormState;
  /**
   * Where the form was opened from, posted with it so the saved artifact leads back there: "Personagens", (Story 7.2)
   * the item encyclopedia, or none.
   */
  readonly from?: ArtifactFrom | null;
  /** Where "Cancelar" goes: the campaign's artifacts tab, or "Personagens". */
  readonly cancelHref: string;
  readonly action: (previous: ArtifactFormState, form: FormData) => Promise<ArtifactFormState>;
  /** Story 7.5 part B: the interface's language, in which a rule's check is said. */
  readonly language: Language;
  /** Story 7.5 part B: the check's calls (tests replace them). */
  readonly checkCalls?: RuleCheckCalls;
};

/** The core record type key of a rule: only a rule is checked before it is saved. */
const RULE = 'rule';

/**
 * A new artifact's form (Story 5.1), a page of its own in the main column: the record's editable body shared with a
 * record's correction ({@link RecordFieldsEditor}: the name, the type among the campaign's system's record types and
 * the fields, each with "Remover campo", then "Adicionar campo"), then "Conteúdo", a bordered free text, then "Onde vale" ({@link ArtifactScopeField}), then "Salvar"
 * (the screen's one solid pill) and "Cancelar". Saved, the artifact's page opens with the toast "Artefato salvo.". A
 * refusal shows under the part it is about, with what was typed kept, and the focus goes to that part; one about the
 * whole form shows under it. The focus starts on the name. The inputs carry their form names, so the form posts them
 * as they are shown.
 *
 * Story 7.5 part B (Q2 = A): for a rule, the first "Salvar" saves nothing: it checks the rule as typed against the
 * campaign's rules in play and shows the result in place ({@link RuleCheckResult}), with "Salvar assim" at once, even
 * while the check runs, which saves it naming that check (`ruleCheckId`). A conflict's "Marcar como substituição" saves
 * it naming the check and the record it overrides (`overrides`), in one save; "Editar" puts the focus in "Conteúdo".
 * Once the result shows, "Salvar" saves too. Any change of the name, the type, a field or the content hides the result,
 * so the next "Salvar" checks again. A check the backend refuses for a value outside its limits lets the save say it.
 * Every other type saves as before.
 */
export function ArtifactForm({
  campaignId,
  types,
  texts,
  initial,
  from = null,
  cancelHref,
  action,
  language,
  checkCalls = RULE_CHECK_CALLS,
}: ArtifactFormProps) {
  const [state, formAction, pending] = useActionState(action, initial);
  const [draft, setDraftState] = useState<EditorDraft>({
    name: initial.values.name,
    recordType: initial.values.recordType,
    rows: editorRows(initial.values.fields),
  });
  const [content, setContentState] = useState(initial.values.content);
  const [scope, setScope] = useState<ArtifactScope>(initial.scope ?? 'campaign');
  const id = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const contentInput = useRef<HTMLTextAreaElement>(null);
  const formElement = useRef<HTMLFormElement>(null);
  const t = translator(language);
  const { view, start, clear, checkId: sentCheckId } = useRuleCheck(campaignId, undefined, checkCalls);
  // The record "Marcar como substituição" names, posted with that one save only: once the save answers (refused, since
  // a saved one leaves the page), the form's serial moves on and it is forgotten.
  // From Story 7.5 part B with the check id that post sends, once a start under way was answered.
  const [named, setNamed] = useState<{ readonly record: string | null; readonly checkId: string | null; readonly serial: number } | null>(null);
  const current = named !== null && named.serial === state.serial ? named : null;
  const overrides = current?.record ?? null;
  // A save the form lets through without checking first (a check refused for a value the save will name).
  const unchecked = useRef(false);

  // Any change of what is checked hides the result: the next "Salvar" checks again.
  const setDraft = (update: SetStateAction<EditorDraft>) => {
    setDraftState(update);
    clear();
  };
  const setContent = (text: string) => {
    setContentState(text);
    clear();
  };
  const submit = async (record: string | null) => {
    // A start under way is waited for until it is answered (its id), never the check itself.
    const id = await sentCheckId();
    flushSync(() => setNamed({ record, checkId: id, serial: state.serial }));
    formElement.current?.requestSubmit();
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (unchecked.current) {
      unchecked.current = false;
      return;
    }
    if (draft.recordType !== RULE || view !== null) {
      return;
    }
    // The first "Salvar" of a rule checks it instead.
    event.preventDefault();
    void start({ name: draft.name, fields: draft.rows.map((row) => ({ name: row.name, value: row.value })), content }).then((started) => {
      if (!started.ok && problemFields(started.problem).code === 'request.invalid') {
        unchecked.current = true;
        formElement.current?.requestSubmit();
      }
    });
  };
  const checkId = draft.recordType === RULE ? (current?.checkId ?? checkIdOf(view)) : null;

  useEffect(() => {
    nameInput.current?.focus();
  }, []);
  useEffect(() => {
    // A refusal: the focus goes to the part it is about (the name's input, the type, a field's name or value).
    if (state.serial === 0 || state.field === null) {
      return;
    }
    const field = state.field;
    const target =
      field === 'content'
        ? document.getElementById(`${id}-content`)
        : document.querySelector<HTMLElement>(`[aria-describedby="${id}-${field.replace(':', '-')}-error"]`);
    target?.focus();
  }, [state.serial, state.field, id]);

  const shown = (field: ArtifactFormField) => state.error !== null && state.field === field;
  const contentError = shown('content') ? `${id}-content-error` : undefined;
  return (
    <form ref={formElement} action={formAction} onSubmit={onSubmit} className={formStyles.form} aria-label={texts.form} noValidate>
      <input type="hidden" name="campaignId" value={campaignId} />
      {checkId === null ? null : <input type="hidden" name="ruleCheckId" value={checkId} />}
      {overrides === null ? null : <input type="hidden" name="overrides" value={overrides} />}
      {from === null ? null : <input type="hidden" name="from" value={from} />}
      <RecordFieldsEditor
        id={id}
        draft={draft}
        onChange={setDraft}
        types={types}
        texts={texts}
        errorOf={(field) => (shown(field) ? state.error : null)}
        nameRef={nameInput}
      />
      <div className={formStyles.field}>
        <label htmlFor={`${id}-content`} className={formStyles.label}>
          {texts.content}
        </label>
        {/* No maxLength: the backend counts code points after trimming, and its field problem decides. */}
        <textarea
          ref={contentInput}
          id={`${id}-content`}
          name="content"
          className={formStyles.textarea}
          value={content}
          rows={4}
          onChange={(event) => setContent(event.target.value)}
          aria-invalid={shown('content')}
          aria-describedby={contentError}
        />
        {contentError === undefined ? null : (
          <p id={contentError} role="alert" className={formStyles.error}>
            {state.error}
          </p>
        )}
      </div>
      <ArtifactScopeField id={`${id}-scope`} name="scope" value={scope} onChange={setScope} t={t} />
      {view !== null && draft.recordType === RULE ? (
        <RuleCheckResult
          view={view}
          campaignId={campaignId}
          t={t}
          recordTypes={types.map((type) => ({ key: type.key, name: type.label }))}
          level={2}
          saving={pending}
          savingOverride={pending ? overrides : null}
          onOverride={(recordId) => void submit(recordId)}
          onEdit={() => contentInput.current?.focus()}
          onSaveAnyway={() => void submit(null)}
          saveAnywayAlways
        />
      ) : null}
      {state.error !== null && state.field === null ? (
        <p role="alert" className={formStyles.error}>
          {state.error}
        </p>
      ) : null}
      <div className={formStyles.actions}>
        <SolidPillButton type="submit" disabled={pending} pending={pending}>
          {texts.save}
        </SolidPillButton>
        <PillLink href={cancelHref}>{texts.cancel}</PillLink>
      </div>
    </form>
  );
}
