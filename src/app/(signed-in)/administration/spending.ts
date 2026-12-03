import { ceilingPercent, costText } from '@/limits';
import type { Language, Translate } from '@/messages';
import { readServer, type AdministrationServer } from '@/server/administration';
import { settingText } from '@/setting-values';

/** The line that every tab shows from 80% of the spending ceiling (Story 9.10); null under that and without a ceiling. */
export function spendingWarning(server: AdministrationServer, language: Language, t: Translate): string | null {
  const { spendingCeiling, spendingLevel } = server;
  if (spendingCeiling === null || (spendingLevel !== 'warning' && spendingLevel !== 'reached')) {
    return null;
  }
  const cost = costText(server.costNanos, language);
  const percent = ceilingPercent(server.costNanos, spendingCeiling, language);
  if (cost === null || percent === null) {
    return null;
  }
  return t(`administration.spending.${spendingLevel}`, { cost, percent, ceiling: settingText('spending_ceiling', spendingCeiling, language, t) });
}

/** Reads that line for a tab; null when it cannot be read, whatever failed, so that the tab still shows. */
export async function readSpendingWarning(sessionToken: string, language: Language, t: Translate): Promise<string | null> {
  try {
    const server = await readServer(sessionToken);
    return server.ok ? spendingWarning(server.data, language, t) : null;
  } catch {
    return null;
  }
}
