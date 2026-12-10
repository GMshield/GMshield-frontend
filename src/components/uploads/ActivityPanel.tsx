'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';

import type { Material } from './types';
import styles from './Uploads.module.css';
import { UploadDialog } from './UploadDialog';
import { UploadTray } from './UploadTray';
import { useUploads } from './UploadsProvider';

/**
 * The files' two layers over every signed-in page (chat sidebar, 2026-12-10), which the sidebar held before: the tray
 * of the files in progress, floating at the bottom right while there are any, and the guided upload's dialog, opened
 * from wherever "Adicionar Arquivo" is pressed (the files' page, the profile menu, a conversation with no source, a
 * material's "Substituir"). When the dialog closes, focus goes back to the control that opened it, when that control
 * is still on the screen.
 */
export function ActivityPanel({ rows }: { readonly rows: readonly Material[] }) {
  const { uploadOpen, closeUpload } = useUploads();
  const opener = useRef<HTMLElement | null>(null);
  // Before the dialog takes focus (its own effect runs after this one): what has focus now is what opened it.
  useLayoutEffect(() => {
    if (uploadOpen) {
      const active = document.activeElement;
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    }
  }, [uploadOpen]);
  useEffect(() => {
    if (uploadOpen) {
      return;
    }
    const from = opener.current;
    opener.current = null;
    if (from !== null && from.isConnected && (typeof from.checkVisibility !== 'function' || from.checkVisibility())) {
      from.focus();
    }
  }, [uploadOpen]);
  return (
    <>
      {/* Part of the page: under the sidebar's sheet and a panel that opens over the page, and inert with it then. */}
      <div className={styles.trayHost} data-behind-sidebar="" data-behind-panel="">
        <UploadTray rows={rows} />
      </div>
      <UploadDialog open={uploadOpen} onClose={closeUpload} />
    </>
  );
}
