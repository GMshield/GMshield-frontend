import type { ReactNode } from 'react';

import ruleStyles from './RuleCheckSection.module.css';
import styles from './BalanceCheckSection.module.css';

/** One value of a verdict as a screen shows it: its name, its verdict, that verdict's word and the model's line. */
export type ShownBalanceValue = {
  readonly name: string;
  readonly verdict: 'within' | 'above' | 'below';
  /** "dentro", "acima" or "abaixo", in the page's language. */
  readonly word: string;
  readonly explanation: string;
};

/**
 * A balance check as a screen shows it (Story 7.6 part A): its id, its state, the sentence of a failure (by its code,
 * translated), the line naming the version it read when that is older than the newest (null otherwise), and when done
 * its outcome, the level line ("Nível: incomum"), its values and its compared records, drawn already (null for none).
 */
export type ShownBalanceCheck = {
  readonly id: string;
  readonly state: 'pending' | 'done' | 'failed';
  readonly failure: string | null;
  readonly olderVersion: string | null;
  readonly outcome: 'verdict' | 'too_few' | 'no_level' | null;
  readonly level: string | null;
  readonly values: readonly ShownBalanceValue[];
  readonly records: ReactNode;
};

/** The texts of a done check's result. */
export type BalanceResultTexts = {
  readonly values: string;
  readonly compared: string;
  readonly tooFew: string;
  readonly noLevel: string;
  readonly noValues: string;
};

export type BalanceCheckResultProps = {
  readonly check: ShownBalanceCheck;
  readonly texts: BalanceResultTexts;
};

/**
 * The result of a done balance check (Story 7.6 part A; one component for the artifact page and, from part B, a draft's
 * save confirmation):
 *
 * - a verdict: "Nível: {level}", then one line per value (its verdict's word, "dentro", "acima" or "abaixo", its name
 *   and the model's line on the range), then "Comparado com" and the records, each with its source reference;
 *   a verdict with no value the records also have says so ("Nenhum valor deste conteúdo aparece nos registros
 *   comparados.") in place of the value lines;
 * - too few: "Nível: {level}", "Há menos de três registros do mesmo nível em escopo, então não há veredito.", then the
 *   records found;
 * - no level: "As fontes em escopo não dão um nível ou patamar para este conteúdo."
 *
 * Nothing for a check that is not done. It changes nothing and blocks nothing.
 */
export function BalanceCheckResult({ check, texts }: BalanceCheckResultProps) {
  if (check.state !== 'done') {
    return null;
  }
  if (check.outcome === 'no_level') {
    return <p className={ruleStyles.text}>{texts.noLevel}</p>;
  }
  return (
    <>
      {check.level === null ? null : <p className={ruleStyles.text}>{check.level}</p>}
      {check.outcome === 'too_few' ? <p className={ruleStyles.text}>{texts.tooFew}</p> : null}
      {check.outcome === 'verdict' && check.values.length === 0 ? <p className={ruleStyles.text}>{texts.noValues}</p> : null}
      {check.outcome === 'verdict' && check.values.length > 0 ? (
        <ul className={styles.values} aria-label={texts.values}>
          {check.values.map((value, index) => (
            <li key={index} className={styles.value}>
              <span className={`${styles.verdict} ${styles[value.verdict]}`}>{value.word}</span> <span className={styles.name}>{value.name}</span>
              {': '}
              {value.explanation}
            </li>
          ))}
        </ul>
      ) : null}
      {check.records === null ? null : (
        <div className={styles.compared}>
          <p className={ruleStyles.muted}>{texts.compared}</p>
          {check.records}
        </div>
      )}
    </>
  );
}
