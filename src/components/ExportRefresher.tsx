'use client';

import { useRefreshWhileMoving } from './useRefreshWhileMoving';

/**
 * Keeps the "Exportar dados" card current while the export is being prepared (Story 8.6 part B), like
 * `MaterialRefresher`: while the tab is visible and the browser online, the page's server data is fetched again every
 * 5 s, so "Preparando" becomes "Baixar exportação" (or the failure) without a reload. It renders nothing; the page shows
 * it only while the export is preparing.
 */
export function ExportRefresher() {
  useRefreshWhileMoving(true);
  return null;
}
