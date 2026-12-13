import Link from 'next/link';
import type { ReactNode } from 'react';

import styles from './PillButton.module.css';

/**
 * A link that looks like a pill (Story 3.1): "Novo sistema", "Editar", "Cancelar". `solid` is the single main action of a
 * screen, as for `SolidPillButton`. No `style` attribute: the classes come from the pill's CSS file.
 */
export function PillLink({
  href,
  solid = false,
  prefetch,
  label,
  children,
}: {
  readonly href: string;
  readonly solid?: boolean;
  /** As `next/link`'s: false keeps the page unread until the link is followed. */
  readonly prefetch?: false;
  /** What a reader hears in place of the text, when the text alone does not say of which item ("Editar" on a list's row). */
  readonly label?: string;
  readonly children: ReactNode;
}) {
  const classes = [styles.pill, solid ? styles.solid : undefined].filter(Boolean).join(' ');
  return (
    <Link href={href} prefetch={prefetch} aria-label={label} className={classes} data-variant={solid ? 'solid' : 'default'}>
      {children}
    </Link>
  );
}
