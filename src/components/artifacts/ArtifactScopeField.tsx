import type { ArtifactScope } from '@/artifact-scope';
import type { Translate } from '@/messages';

import formStyles from '../SystemForm.module.css';

export type ArtifactScopeFieldProps = {
  /** The select's id; its label and its hint are tied to it. */
  readonly id: string;
  readonly value: ArtifactScope;
  readonly onChange: (scope: ArtifactScope) => void;
  readonly t: Translate;
  /** The form field it posts as, where a form posts it. */
  readonly name?: string;
};

/**
 * "Onde vale" of an artifact (public contract 1.99.0): only its campaign, or the whole system, where every campaign of it
 * consults it as a source, the ones created later too. The same field on the save card, on a new artifact's form and on
 * the artifact's page; the line under it says what the choice made gives.
 */
export function ArtifactScopeField({ id, value, onChange, t, name }: ArtifactScopeFieldProps) {
  return (
    <div className={formStyles.field}>
      <label className={formStyles.label} htmlFor={id}>
        {t('artifacts.scope.label')}
      </label>
      <select
        id={id}
        name={name}
        className={formStyles.select}
        value={value}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value === 'system' ? 'system' : 'campaign')}
      >
        <option value="campaign">{t('artifacts.scope.campaign')}</option>
        <option value="system">{t('artifacts.scope.system')}</option>
      </select>
      <p id={`${id}-hint`} className={formStyles.hint}>
        {t(`artifacts.scope.${value}Hint`)}
      </p>
    </div>
  );
}
