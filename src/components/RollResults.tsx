import { diceGroups } from '@/dice';

import styles from './RollResults.module.css';

/**
 * The dice of a roll (2026-12-10), in the latest roll and in a line of the log. One dice group: its results, "4, 5".
 * Several: each group named, "2d12: 7, 3 · 4d6: 1, 4, 6, 2 · 1d8: 5" ({@link diceGroups}); a group stays on one line
 * while it fits, so a line never breaks between a die's name and its results.
 */
export function RollResults({
  formula,
  results,
  className,
}: {
  readonly formula: string;
  readonly results: readonly number[];
  readonly className?: string;
}) {
  const groups = diceGroups(formula, results);
  if (groups.length === 0) {
    return <span className={className}>{results.join(', ')}</span>;
  }
  return (
    <span className={className} data-groups="several">
      {groups.map((group, index) => (
        // The same die may be written twice ("1d6+1d6"): the place in the formula is the key.
        <span key={index}>
          {index === 0 ? null : ' '}
          <span className={styles.group}>
            <span className={styles.name}>{group.name}:</span> {group.results.join(', ')}
            {index === groups.length - 1 ? null : ' ·'}
          </span>
        </span>
      ))}
    </span>
  );
}
