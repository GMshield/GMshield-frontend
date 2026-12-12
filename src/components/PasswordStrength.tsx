'use client';

import { passwordStrength, PASSWORD_RULES, STRENGTH_LEVELS } from '@/password-rules';
import { translator, type Language } from '@/messages';

import styles from './PasswordStrength.module.css';

export type PasswordStrengthProps = {
  readonly language: Language;
  /** The id the password field's `aria-describedby` points to. */
  readonly id: string;
  /** What the field holds now. */
  readonly password: string;
};

/**
 * The live checklist and strength meter under a new password (sign-up, reset and change): 12 or more characters, an
 * uppercase letter, a number and a special character, each met or not met in words as well as by its mark, and a
 * meter from weak to strong (`passwordStrength`). It guides only: the form still submits with items unmet, and the
 * backend refuses, the breach list included. Changes are announced politely.
 */
export function PasswordStrength({ language, id, password }: PasswordStrengthProps) {
  const t = translator(language);
  const { checks, level } = passwordStrength(password);
  const filled = level === null ? 0 : STRENGTH_LEVELS.indexOf(level) + 1;
  return (
    <div id={id} className={styles.strength} aria-live="polite" data-testid="password-strength">
      <span className={styles.visuallyHidden}>{t('passwordStrength.label')}</span>
      <ul className={styles.checklist}>
        {PASSWORD_RULES.map((rule) => (
          <li key={rule} className={styles.item} data-met={checks[rule]}>
            <span className={styles.mark} aria-hidden="true">
              {checks[rule] ? '✓' : '○'}
            </span>
            <span>
              {t(`passwordStrength.${rule}`)}
              <span className={styles.visuallyHidden}>
                {`: ${checks[rule] ? t('passwordStrength.met') : t('passwordStrength.unmet')}`}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className={styles.meter} data-level={level ?? 'none'}>
        <span className={styles.bar} aria-hidden="true">
          {STRENGTH_LEVELS.map((step, index) => (
            <span key={step} className={styles.segment} data-filled={index < filled} />
          ))}
        </span>
        <span className={styles.level}>
          {level === null ? t('passwordStrength.empty') : t('passwordStrength.strength', { level: t(`passwordStrength.levels.${level}`) })}
        </span>
      </div>
    </div>
  );
}
