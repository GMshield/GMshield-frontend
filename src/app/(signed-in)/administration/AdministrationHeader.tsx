import { Notice } from '@/components/Notice';
import { PageHeader, PageSubtitle, Tabs } from '@/components/PageHeader';
import type { Language, Translate } from '@/messages';

const TABS = ['accounts', 'limits', 'incident', 'server', 'audit'] as const;
export type AdministrationTab = (typeof TABS)[number];

type Props = {
  readonly current: AdministrationTab;
  readonly subtitle: string;
  /** How close this month's AI spending is to its ceiling, when that must be said (Story 9.10). */
  readonly warning: string | null;
  readonly language: Language;
  readonly t: Translate;
};

/** The title and the tabs of every page of "Administração" (Story 9.5), what the page shown is, and the spending warning. */
export function AdministrationHeader({ current, subtitle, warning, language, t }: Props) {
  return (
    <>
      <PageHeader title={t('administration.title')}>
        <PageSubtitle>{subtitle}</PageSubtitle>
      </PageHeader>
      <Tabs
        label={t('administration.title')}
        tabs={TABS.map((tab) => ({ key: tab, href: `/administration/${tab}`, label: t(`administration.tabs.${tab}`), current: tab === current }))}
      />
      {warning === null ? null : <Notice status="warning" language={language} message={warning} dismissible={false} />}
    </>
  );
}
