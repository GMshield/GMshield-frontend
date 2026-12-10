'use client';

import type { ReactNode } from 'react';

import { AccountMenuButton } from '../AccountMenu';
import { useUploads } from './UploadsProvider';

/**
 * "Adicionar Arquivo" in the profile menu's library group (chat sidebar, 2026-12-10): the guided upload from any page,
 * as the sidebar's entry gave before the library left it. The files page has the same action as its main button.
 */
export function AddFileMenuItem({ children }: { readonly children: ReactNode }) {
  const { openUpload } = useUploads();
  return (
    <AccountMenuButton guide="add-file" onPress={() => openUpload()}>
      {children}
    </AccountMenuButton>
  );
}
