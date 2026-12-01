'use client';

import { useFormStatus } from 'react-dom';

import { PillButton } from './PillButton';

/**
 * The button of the "Exportar dados" card's form (Story 8.6 part B): "Preparar exportação" or "Tentar de novo". It
 * submits the form to its Server Action (without JavaScript too) and, with it, shows that the request is under way.
 */
export function ExportSubmit({ children }: { readonly children: string }) {
  const { pending } = useFormStatus();
  return (
    <PillButton type="submit" pending={pending} aria-disabled={pending || undefined} data-export-submit="">
      {children}
    </PillButton>
  );
}
