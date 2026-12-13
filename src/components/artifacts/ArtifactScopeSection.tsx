'use client';

import { startTransition, useActionState, useId, useState } from 'react';

import type { ArtifactScope } from '@/artifact-scope';
import { translator, type Language } from '@/messages';

import { PillButton } from '../PillButton';
import type { OverrideActionState } from './ArtifactOverride';
import { ArtifactScopeField } from './ArtifactScopeField';
import styles from './ArtifactSharing.module.css';

const INITIAL: OverrideActionState = { serial: 0, done: false, error: null };

export type ArtifactScopeSectionProps = {
  readonly campaignId: string;
  readonly artifactId: string;
  /** Where the artifact is valid now. */
  readonly scope: ArtifactScope;
  readonly language: Language;
  readonly action: (previous: OverrideActionState, form: FormData) => Promise<OverrideActionState>;
};

/**
 * "Onde vale" on an artifact's page (public contract 1.99.0), before "Compartilhamento": whether only its campaign or the
 * whole system consults it, and "Salvar", available once the choice differs from what is stored. A refusal shows here as
 * an alert. The page mounts it again (a new key) once a save is read back.
 */
export function ArtifactScopeSection({ campaignId, artifactId, scope, language, action }: ArtifactScopeSectionProps) {
  const t = translator(language);
  const id = useId();
  const [state, formAction, saving] = useActionState(action, INITIAL);
  const [chosen, setChosen] = useState(scope);
  const idle = saving || chosen === scope;
  const save = () => {
    if (idle) {
      return;
    }
    const data = new FormData();
    data.set('campaignId', campaignId);
    data.set('artifactId', artifactId);
    data.set('scope', chosen);
    startTransition(() => formAction(data));
  };
  return (
    <section className={styles.section} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={styles.heading}>
        {t('artifacts.scope.title')}
      </h2>
      <ArtifactScopeField id={`${id}-scope`} value={chosen} onChange={setChosen} t={t} />
      <div className={styles.actions}>
        {/* aria-disabled, not disabled: focus stays on it while the save runs and after it. */}
        <PillButton aria-disabled={idle || undefined} pending={saving} onClick={save}>
          {t('artifacts.scope.save')}
        </PillButton>
      </div>
      {state.error === null ? null : (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      )}
    </section>
  );
}
