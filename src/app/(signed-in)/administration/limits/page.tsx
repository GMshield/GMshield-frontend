import { notFound } from 'next/navigation';

import { notFoundFor } from '@/app/not-found';
import { Notice } from '@/components/Notice';
import { Card } from '@/components/PageHeader';
import { SettingsForm, type SettingField } from '@/components/SettingsForm';
import { errorText, translator } from '@/messages';
import { currentPreferences } from '@/preferences';
import { requestAccount } from '@/server/accounts';
import { readSettings } from '@/server/administration';
import { currentSessionToken } from '@/server/session-cookies';
import { SETTING_GROUPS, settingText, settingUnit, type SettingGroup, type SettingName } from '@/setting-values';

import { AdministrationHeader } from '../AdministrationHeader';
import { readSpendingWarning } from '../spending';
import { changeSettingsAction } from './actions';
import styles from './limits.module.css';

export { administrationMetadata as generateMetadata } from '../metadata';

/** The settings that 0 stops. */
const STOPPED_BY_ZERO: ReadonlySet<SettingName> = new Set<SettingName>(['pages', 'questions']);

/**
 * The limits of ordinary accounts, the thresholds of automatic blocks and the spending ceiling (Story 9.9), for
 * administrators: three cards, each saved on its own. Anyone else gets the single not-found page; the backend refuses
 * them the same way.
 */
export default async function LimitsPage() {
  const [{ language }, token] = await Promise.all([currentPreferences(), currentSessionToken()]);
  const account = await requestAccount(token ?? '');
  if (account.ok && !account.data.administrator) {
    notFound();
  }
  const t = translator(language);
  const [settings, warning] = account.ok
    ? await Promise.all([readSettings(token ?? ''), readSpendingWarning(token ?? '', language, t)])
    : [account, null];
  if (!settings.ok) {
    notFoundFor(settings.problem);
  }
  const fieldsOf = (names: readonly SettingName[], items: readonly { name: string; defaultValue: number | null }[]): SettingField[] =>
    names.map((name) => {
      const standard = items.find((item) => item.name === name)?.defaultValue ?? null;
      const hint = t('administration.limits.default', { value: settingText(name, standard, language, t) });
      const more = name === 'spending_ceiling' ? t('administration.limits.ceilingHint') : STOPPED_BY_ZERO.has(name) ? t('administration.limits.zeroHint') : null;
      return {
        name,
        label: t(`administration.limits.names.${name}`),
        unit: t(`administration.limits.units.${settingUnit(name)}`),
        hint: more === null ? `${hint}.` : `${hint}. ${more}`,
      };
    });
  return (
    <>
      <AdministrationHeader current="limits" subtitle={t('administration.limits.subtitle')} warning={warning} language={language} t={t} />
      {settings.ok ? (
        <div className={styles.cards}>
          {(Object.keys(SETTING_GROUPS) as SettingGroup[]).map((group) => (
            <Card key={group} heading={t(`administration.limits.groups.${group}`)} headingId={`limits-${group}`}>
              <p className={styles.note}>{t(`administration.limits.notes.${group}`)}</p>
              <SettingsForm
                labelledBy={`limits-${group}`}
                fields={fieldsOf(SETTING_GROUPS[group], settings.data.settings)}
                items={settings.data.settings}
                language={language}
                save={t('administration.limits.save')}
                action={changeSettingsAction}
              />
            </Card>
          ))}
        </div>
      ) : (
        <Notice status="danger" language={language} message={errorText(settings.problem, language)} dismissible={false} />
      )}
    </>
  );
}
