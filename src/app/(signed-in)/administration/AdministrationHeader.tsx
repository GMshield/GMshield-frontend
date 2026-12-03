import { PageHeader, PageSubtitle, Tabs } from '@/components/PageHeader';
import type { Translate } from '@/messages';

const TABS = ['accounts', 'limits', 'server', 'audit'] as const;
export type AdministrationTab = (typeof TABS)[number];

/** The title and the tabs of every page of "Administração" (Story 9.5), and what the page shown is. */
export function AdministrationHeader({ current, subtitle, t }: { readonly current: AdministrationTab; readonly subtitle: string; readonly t: Translate }) {
  return (
    <>
      <PageHeader title={t('administration.title')}>
        <PageSubtitle>{subtitle}</PageSubtitle>
      </PageHeader>
      <Tabs
        label={t('administration.title')}
        tabs={TABS.map((tab) => ({ key: tab, href: `/administration/${tab}`, label: t(`administration.tabs.${tab}`), current: tab === current }))}
      />
    </>
  );
}
