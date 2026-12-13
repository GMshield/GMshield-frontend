'use client';

import { unstable_rethrow, useRouter } from 'next/navigation';
import { startTransition, useActionState, useCallback, useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react';

import {
  NO_ARTIFACT_EDIT,
  type ArtifactEditState,
  type ArtifactFormField,
  type ArtifactFormValues,
} from '@/app/(signed-in)/campaigns/[id]/artifacts/form-state';

import { PillButton, SolidPillButton } from './PillButton';
import styles from './RecordCorrection.module.css';
import { RecordFieldsEditor, editorRows, type EditorDraft, type EditorTypeOption, type RecordFieldsEditorTexts } from './RecordFieldsEditor';
import formStyles from './SystemForm.module.css';
import { useOnline } from './useOnline';

/** Every text of the editor, in the interface's language (the server translates). */
export type ArtifactEditorTexts = RecordFieldsEditorTexts & {
  readonly open: string;
  readonly form: string;
  readonly content: string;
  readonly save: string;
  readonly cancel: string;
  readonly stale: string;
  readonly viewCurrent: string;
  readonly keepMine: string;
  /** The line said once a save is stored: "Vale a partir da próxima pergunta." */
  readonly saved: string;
  /** The line said while the browser has no connection (Story 6.2): "Sem conexão". */
  readonly offline: string;
};

export type ArtifactEditorProps = {
  readonly campaignId: string;
  readonly artifactId: string;
  /** The artifact's newest version as the page read it: an edit is made on it. */
  readonly version: number;
  /** The newest version's type key, name, fields and content as the page read them: the form starts from them. */
  readonly values: ArtifactFormValues;
  /**
   * The record types of the campaign's system, core and approved, each named as this interface names it. One type alone
   * (Story 6.2: a note a Shield holds) shows as fixed text, with no select.
   */
  readonly types: readonly EditorTypeOption[];
  readonly texts: ArtifactEditorTexts;
  /** Whether the page opens on the form (`?edit=1`: "Editar" of a row of "Artefatos"), as "Editar" opens it. */
  readonly startOpen?: boolean;
  readonly action: (previous: ArtifactEditState, form: FormData) => Promise<ArtifactEditState>;
  /** The artifact's fields and content as the page draws them, shown until the GM chooses "Editar". */
  readonly children?: ReactNode;
};

/**
 * Story 7.5 part A: the window event that opens an artifact's editor from elsewhere on its page (a conflict's "Editar"
 * in "Conflitos"); its `detail` is the artifact's id. An editor already open keeps what was typed and takes the focus.
 */
export const OPEN_ARTIFACT_EDITOR = 'gmshield:open-artifact-editor';

/** Opens the editor of the artifact `artifactId` on this page, as its own "Editar" does ({@link OPEN_ARTIFACT_EDITOR}). */
export function openArtifactEditor(artifactId: string): void {
  window.dispatchEvent(new CustomEvent(OPEN_ARTIFACT_EDITOR, { detail: artifactId }));
}

function fill(text: string, params: Readonly<Record<string, string | number>>): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => (Object.hasOwn(params, name) ? String(params[name]) : placeholder));
}

/**
 * An artifact's edit in place (Story 5.2), on its page, modelled on a record's correction ({@link RecordCorrection}):
 * the artifact's fields and content (`children`) and "Editar", which opens a form in their place with the name, the
 * type (a select of the campaign's system's record types), the fields ({@link RecordFieldsEditor}) and "Conteúdo" (a
 * bordered free text), then "Salvar" (the one solid pill) and "Cancelar". A saved edit closes the form, a toast says
 * "Artefato atualizado.", the page is read again with the new version, and a status line says "Vale a partir da
 * próxima pergunta.". A refusal shows under the part it is about, with what was typed kept. An edit the backend finds
 * stale says "Este item mudou em outra aba." with "Ver a versão atual" (the page read again, the form closed) and
 * "Manter a minha como nova versão" (the draft sent again on the newest version). Every part is reachable from the
 * keyboard: the form takes the focus on the name, and "Editar" gets it back when the form closes. Nothing here deletes.
 *
 * Story 6.2: while the browser has no connection ({@link useOnline}) a status line says "Sem conexão", "Salvar" and
 * "Manter a minha como nova versão" are `aria-disabled` and send nothing, and what was typed stays in this component's
 * state (nothing goes to browser storage); once the connection is back they save again. A save that fails on its way
 * (the connection dropped while the browser still said it had one, the server restarting) says "Sem conexão" under the
 * form instead of leaving the page, with the draft kept.
 *
 * Story 7.5 part A: {@link openArtifactEditor} opens it from elsewhere on the page, as "Editar" does. With `startOpen`
 * the page opens on the form.
 */
export function ArtifactEditor({ campaignId, artifactId, version, values, types, texts, startOpen = false, action, children }: ArtifactEditorProps) {
  const router = useRouter();
  const online = useOnline();
  // A save that never got an answer comes back as a refusal of the whole form, so the page (and the draft) stays.
  const guarded = useCallback(
    async (previous: ArtifactEditState, form: FormData): Promise<ArtifactEditState> => {
      try {
        return await action(previous, form);
      } catch (error) {
        unstable_rethrow(error);
        return { ...previous, serial: previous.serial + 1, saved: false, error: texts.offline, field: null, stale: false };
      }
    },
    [action, texts.offline],
  );
  const [state, dispatch, pending] = useActionState(guarded, NO_ARTIFACT_EDIT);
  // The answer the form opened after (null: closed): an edit saved since then closes it.
  const [openedAt, setOpenedAt] = useState<number | null>(startOpen ? 0 : null);
  const [draft, setDraft] = useState<EditorDraft>(() => ({ name: values.name, recordType: values.recordType, rows: editorRows(values.fields) }));
  const [content, setContent] = useState(values.content);
  const [base, setBase] = useState(version);
  const opener = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);
  const id = useId();
  const open = openedAt !== null && !(state.saved && state.serial > openedAt);
  const answered = openedAt !== null && state.serial > openedAt;

  useEffect(() => {
    if (open && !wasOpen.current) {
      nameInput.current?.focus();
    } else if (!open && wasOpen.current) {
      opener.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    // A refusal about the content: the focus goes to it (the editor's own parts show theirs under them).
    if (answered && !state.stale && state.field === 'content') {
      document.getElementById(`${id}-content`)?.focus();
    }
  }, [answered, state.serial, state.stale, state.field, id]);

  const start = () => {
    setDraft({ name: values.name, recordType: values.recordType, rows: editorRows(values.fields) });
    setContent(values.content);
    // Right after a save the page may not have brought the new version yet: the saved one is the newer.
    setBase(state.saved && state.currentVersion !== null ? Math.max(version, state.currentVersion) : version);
    setOpenedAt(state.serial);
  };
  // Story 7.5 part A: opened from elsewhere on the page; an open form keeps its draft and takes the focus.
  const openFromElsewhere = useEffectEvent(() => {
    if (open) {
      nameInput.current?.focus();
    } else {
      start();
    }
  });
  useEffect(() => {
    const onOpen = (event: Event) => {
      if (event instanceof CustomEvent && event.detail === artifactId) {
        openFromElsewhere();
      }
    };
    window.addEventListener(OPEN_ARTIFACT_EDITOR, onOpen);
    return () => window.removeEventListener(OPEN_ARTIFACT_EDITOR, onOpen);
  }, [artifactId]);
  const send = (on: number) => {
    // Without a connection nothing is sent: the draft stays as typed until it is back.
    if (!online) {
      return;
    }
    const data = new FormData();
    data.set('campaignId', campaignId);
    data.set('artifactId', artifactId);
    data.set('version', String(on));
    data.set('name', draft.name);
    data.set('recordType', draft.recordType);
    for (const row of draft.rows) {
      data.append('fieldName', row.name);
      data.append('fieldValue', row.value);
    }
    data.set('content', content);
    setBase(on);
    startTransition(() => dispatch(data));
  };

  if (!open) {
    return (
      <>
        {children}
        <div className={styles.toolbar}>
          <PillButton ref={opener} onClick={start}>
            {texts.open}
          </PillButton>
        </div>
        <p role="status" className={styles.status}>
          {!online ? texts.offline : state.saved && openedAt !== null ? texts.saved : ''}
        </p>
      </>
    );
  }

  const shown = (field: ArtifactFormField) => answered && !state.stale && state.error !== null && state.field === field;
  const contentError = shown('content') ? `${id}-content-error` : undefined;
  return (
    <form
      className={formStyles.form}
      aria-label={fill(texts.form, { name: values.name })}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send(base);
      }}
    >
      {answered && state.stale ? (
        <div role="alert" className={`${formStyles.stale} ${styles.stale}`}>
          <span>{texts.stale}</span>
          <div className={styles.choices}>
            <PillButton
              onClick={() => {
                setOpenedAt(null);
                router.refresh();
              }}
            >
              {texts.viewCurrent}
            </PillButton>
            <PillButton
              disabled={pending || state.currentVersion === null}
              aria-disabled={!online || undefined}
              onClick={() => state.currentVersion !== null && send(state.currentVersion)}
            >
              {texts.keepMine}
            </PillButton>
          </div>
        </div>
      ) : null}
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
          id={`${id}-content`}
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
      {answered && !state.stale && state.error !== null && state.field === null ? (
        <p role="alert" className={formStyles.error}>
          {state.error}
        </p>
      ) : null}
      <div className={formStyles.actions}>
        <SolidPillButton type="submit" disabled={pending} pending={pending} aria-disabled={!online || undefined}>
          {texts.save}
        </SolidPillButton>
        <PillButton disabled={pending} onClick={() => setOpenedAt(null)}>
          {texts.cancel}
        </PillButton>
        {/* Beside the pill it blocks, so it is seen where the GM presses. */}
        <p role="status" className={`${styles.status} ${styles.besidePills}`}>
          {online ? '' : texts.offline}
        </p>
      </div>
    </form>
  );
}
