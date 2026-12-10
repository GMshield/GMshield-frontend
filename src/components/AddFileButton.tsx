'use client';

import { SolidPillButton } from './PillButton';
import { useUploads } from './uploads/UploadsProvider';

/**
 * "Adicionar Arquivo" as a list page's main action (Story 3.3): it opens the guided upload. Chat sidebar (2026-12-10):
 * it is the one way to the upload, since the sidebar's entry left with the library, and what the "material" guide points at.
 */
export function AddFileButton({ label }: { readonly label: string }) {
  const { openUpload } = useUploads();
  return (
    <SolidPillButton aria-haspopup="dialog" data-guide="add-file" onClick={() => openUpload()}>
      {label}
    </SolidPillButton>
  );
}
