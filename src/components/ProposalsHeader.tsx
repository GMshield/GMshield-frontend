'use client';

import { useGuides } from './guides/GuideProvider';
import { NamedIcon } from './Icons';
import { PillButton } from './PillButton';
import styles from './ProposalList.module.css';

export type ProposalsHeaderProps = {
  /** The heading's id: the section it titles is labelled by it. */
  readonly id: string;
  readonly heading: string;
  /** The page's own class for a section heading, so this one looks like its neighbours. */
  readonly headingClassName?: string;
  /** What the proposals are and that they may wait, in a line or two. */
  readonly intro: string;
  /** "Como funciona?". */
  readonly help: string;
};

/**
 * What stands above a list of pending ontology proposals (clarity pass, 2026-12-12), on a system's "Ontologia" tab and
 * on a material's page: the section's heading, "Como funciona?" beside it, and under them a line or two that say what
 * the proposals are and that deciding can wait. "Como funciona?" starts the interactive guide `ontology` on this very
 * page: what a proposal is, what approving is for, what each decision does, "Aprovar todas" and its suggestions, and
 * that nothing stops while they wait. The button is described by the heading, so several help buttons on a page are
 * told apart.
 */
export function ProposalsHeader({ id, heading, headingClassName, intro, help }: ProposalsHeaderProps) {
  const { start } = useGuides();
  return (
    <div className={styles.header} data-guide="proposals-intro">
      <div className={styles.titleRow}>
        <h2 id={id} className={headingClassName}>
          {heading}
        </h2>
        <PillButton variant="quiet" data-guide="proposals-help" aria-describedby={id} onClick={() => start('ontology')}>
          <NamedIcon name="help" size={18} />
          {help}
        </PillButton>
      </div>
      <p className={styles.intro}>{intro}</p>
    </div>
  );
}
