import type { ReactNode } from 'react';

import { changeScopeAction, chooseCampaignAction, openSavedAnswerAction } from '@/app/(signed-in)/campaigns/actions';
import { createImageSetAction, dropSetImageAction, replaceSetImageAction } from '@/app/(signed-in)/image-set-actions';
import { fileLimitAction } from '@/app/(signed-in)/upload-limit-action';
import { translator } from '@/messages';
import type { Preferences } from '@/preferences';
import type { SidebarState } from '@/sidebar-cookie';

import { AccountMenu } from './AccountMenu';
import accountStyles from './AccountMenu.module.css';
import { CampaignSwitcher, type CampaignSwitcherLabels, type SwitcherCampaign } from './CampaignSwitcher';
import { ContextBar } from './ContextBar';
import { GuideLayer } from './guides/GuideLayer';
import { GuideProvider } from './guides/GuideProvider';
import { GuidesMenu } from './guides/GuidesMenu';
import { GuidesOpener } from './guides/GuidesOpener';
import { NamedIcon } from './Icons';
import { NotificationCenter } from './notifications/NotificationCenter';
import { NotificationsProvider, type NotificationInput } from './notifications/NotificationsProvider';
import { PillLink } from './PillLink';
import { PreferencesForm } from './PreferencesForm';
import { SavedItemsButton, SavedItemsProvider } from './saved/SavedItems';
import { SavedItemsPanel } from './saved/SavedItemsPanel';
import { scopeSummary, type Scope } from './scope';
import { ScopePopover } from './ScopePopover';
import { ScopePopoverProvider } from './ScopePopoverContext';
import { SearchField } from './search/SearchField';
import styles from './Shell.module.css';
import { ShellFrame } from './ShellPanel';
import { ADD_FILE, SIDEBAR_ENTRIES, type EntryKey } from './shell-entries';
import { Sidebar } from './Sidebar';
import { SubmitButton } from './SubmitButton';
import { SignOutForm } from './SignOutForm';
import { NO_PLACES, type Belonging, type Material } from './uploads/types';
import { uploadTexts } from './uploads/upload-texts';
import { UploadsProvider } from './uploads/UploadsProvider';

export type ShellProps = {
  readonly preferences: Preferences;
  readonly username: string;
  /** Whether the account is an administrator (Story 9.1): only then the account menu links to "Administração". */
  readonly administrator?: boolean;
  /**
   * Whether the account is an administrator in a session not signed in with Google (F15): it administers only once signed
   * in with Google, and the account menu says so where the link would be.
   */
  readonly administrationNeedsGoogle?: boolean;
  /** The current campaign (its id from Story 3.2) and its system, or null when the account has none. */
  readonly current: { readonly id?: string; readonly system: string; readonly campaign: string } | null;
  /** The campaigns in use the switcher offers (Story 3.2), newest first. */
  readonly campaigns?: readonly SwitcherCampaign[];
  /**
   * The current campaign's scope settings (Story 3.6), for the context bar's summary and its popover; null (no summary)
   * when there is no campaign or they could not be read.
   */
  readonly scope?: Scope | null;
  readonly sidebar: SidebarState;
  /**
   * Lines at the top of the main column, one each, in the order given, such as a failure to load the current campaign.
   * Each element carries its own `key`.
   */
  readonly notices?: readonly ReactNode[];
  /**
   * What waits for the GM now (usability pass, 2026-11-21): the materials that need review or failed, listed first under
   * the bell and counted on it.
   */
  readonly attention?: readonly (NotificationInput & { readonly id: string })[];
  /**
   * A right panel rendered on the server, when one is open: it narrows the main column. From Story 2.7 the source view
   * fills the same slot from the browser (`ShellPanel`).
   */
  readonly panel?: ReactNode;
  /**
   * What the guided upload's "where it belongs" offers (Story 1.14; from Story 3.3 every campaign in use, every system
   * and the current campaign).
   */
  readonly belonging?: Belonging;
  /** The upload tray's rows from the server (Story 1.14). */
  readonly trayRows?: readonly Material[];
  readonly children: ReactNode;
};

/** The image set calls of the guided upload and the tray (Story 1.21): Server Actions. */
const IMAGE_SETS = { create: createImageSetAction, replace: replaceSetImageAction, drop: dropSetImageAction };

/**
 * The signed-in shell (Story 1.11): the sidebar, the context bar and the main column, in that order in the page
 * (and so in Tab order), and room for one right panel. The main column is centred and never wider than the
 * reading width. Around it, the uploads of this tab (Story 1.14), which go on while the GM moves inside the app.
 * Story 2.7: the grid and its panel slot are `ShellFrame`'s, which a page's source view fills from the browser.
 * Story 3.2: the campaign switcher under the logo and on the context bar's campaign name; picking a campaign makes it
 * current through a Server Action, which refreshes the page.
 * Usability pass (2026-11-21): the notifications are around everything (their toasts are told from any page and from
 * the uploads), and the bar above the page holds the system and campaign on the left and, on the right, the bell and
 * the account menu (the account, the theme and the language, "Sair").
 * Story 3.6: after the campaign, the context bar holds its scope summary, which opens the scope popover; each switch
 * there saves through a Server Action that renders the layout again, so the summary follows.
 * Story 3.9: then the search field (`/` focuses it; on a phone a search button in its place), which opens the search
 * page.
 * Story 3.12: before the bell, the saved items button (or Ctrl+Shift+S / ⌘⇧S from any screen), which opens the saved
 * items panel in the right panel slot; its state is beside the frame (`SavedItemsProvider`).
 * Modernization pass (2026-12-10): the guides. Their state is around everything but the notifications (a guide says
 * in a toast that it started, ended or finished), their menu is the first control at the right end of the bar, and the
 * step under way is drawn over the page (`GuideLayer`).
 */
export function Shell({
  preferences,
  username,
  administrator = false,
  administrationNeedsGoogle = false,
  current,
  campaigns = [],
  scope = null,
  sidebar,
  notices = [],
  attention = [],
  panel,
  belonging = NO_PLACES,
  trayRows = [],
  children,
}: ShellProps) {
  const t = translator(preferences.language);
  const switcherLabels: CampaignSwitcherLabels = {
    none: t('shell.noCampaign'),
    panel: t('shell.switchCampaign'),
    list: t('shell.campaignChoices'),
    current: t('shell.currentMark'),
    all: t('shell.allCampaigns'),
    create: t('shell.newCampaign'),
    sample: t('shell.sampleMark'),
  };
  const switcher = (placement: 'sidebar' | 'bar') => (
    <CampaignSwitcher
      labels={switcherLabels}
      current={current === null ? null : { id: current.id ?? '', name: current.campaign }}
      campaigns={campaigns}
      placement={placement}
      action={chooseCampaignAction}
    />
  );
  const scopePopover =
    current?.id === undefined || current.id === '' || scope === null ? null : (
      <ScopePopover
        summary={scopeSummary(scope, t)}
        label={t('shell.scope.label')}
        panel={t('shell.scope.panel')}
        close={t('campaigns.scope.closeDialog')}
        campaignId={current.id}
        scope={scope}
        language={preferences.language}
        action={changeScopeAction}
      />
    );
  const entries = Object.fromEntries(
    [...SIDEBAR_ENTRIES, ADD_FILE].map(({ key }) => [key, t(`shell.entries.${key}`)]),
  ) as Record<EntryKey, string>;
  return (
    <NotificationsProvider language={preferences.language}>
      <GuideProvider language={preferences.language}>
        <UploadsProvider texts={uploadTexts(preferences.language)} belonging={belonging} imageSets={IMAGE_SETS} fileLimit={fileLimitAction}>
          <ScopePopoverProvider>
            {/* The first stop of the keyboard: past the sidebar and the bar, straight to the page (WCAG 2.4.1). */}
            <a className={styles.skip} href="#content">
              {t('shell.skip')}
            </a>
            <SavedItemsProvider currentCampaignId={current?.id === undefined || current.id === '' ? null : current.id}>
              <ShellFrame panel={panel}>
                <Sidebar
                  labels={{
                    name: t('shell.name'),
                    home: t('shell.home'),
                    openMenu: t('shell.openMenu'),
                    closeMenu: t('shell.closeMenu'),
                    navigation: t('shell.navigation'),
                    currentCampaign: t('shell.currentCampaign'),
                    entries,
                  }}
                  campaign={switcher('sidebar')}
                  initialState={sidebar}
                  trayRows={trayRows}
                />
                <div className={styles.column} data-behind-sidebar="" data-behind-panel="">
                  <div className={styles.bar}>
                    <ContextBar
                      label={t('shell.context')}
                      current={current}
                      none={t('shell.noCampaign')}
                      switcher={switcher('bar')}
                      scope={scopePopover}
                      search={
                        <SearchField
                          labels={{ label: t('shell.search.label'), placeholder: t('shell.search.placeholder'), open: t('shell.search.open') }}
                        />
                      }
                    />
                    {/* A named region (accessibility pass, 2026-12-10): the menus these buttons open are inside a landmark. */}
                    <section className={styles.barEnd} aria-label={t('shell.tools')}>
                      <GuidesMenu language={preferences.language} />
                      <SavedItemsButton language={preferences.language} />
                      <NotificationCenter language={preferences.language} attention={attention} />
                      <AccountMenu username={username} label={t('shell.account', { username })} title={t('shell.accountMenu')}>
                        <p className={accountStyles.account}>
                          <span className={accountStyles.accountLabel}>{t('shell.signedInLabel')}</span>
                          <span className={accountStyles.accountName}>{username}</span>
                        </p>
                        <p className={accountStyles.accountLink}>
                          <PillLink href="/account">
                            <NamedIcon name="characters" size={18} />
                            {t('shell.accountPage')}
                          </PillLink>
                        </p>
                        {administrator ? (
                          <p className={accountStyles.accountLink}>
                            <PillLink href="/administration">
                              <NamedIcon name="settings" size={18} />
                              {t('shell.administration')}
                            </PillLink>
                          </p>
                        ) : null}
                        {!administrator && administrationNeedsGoogle ? (
                          <p className={accountStyles.accountNote}>{t('shell.administrationNeedsGoogle')}</p>
                        ) : null}
                        {/* A phone only (CSS): the bar there has no room for the guides' own button. */}
                        <p className={`${accountStyles.accountLink} ${accountStyles.phoneOnly}`}>
                          <GuidesOpener>
                            <NamedIcon name="help" size={18} />
                            {t('guides.title')}
                          </GuidesOpener>
                        </p>
                        <PreferencesForm theme={preferences.theme} language={preferences.language} />
                        <SignOutForm className={accountStyles.signOut}>
                          <SubmitButton>
                            <NamedIcon name="signOut" size={18} />
                            {t('shell.signOut')}
                          </SubmitButton>
                        </SignOutForm>
                      </AccountMenu>
                    </section>
                  </div>
                  <main id="content" className={styles.main}>
                    {notices}
                    {children}
                  </main>
                </div>
                <SavedItemsPanel language={preferences.language} action={openSavedAnswerAction} />
              </ShellFrame>
            </SavedItemsProvider>
          </ScopePopoverProvider>
        </UploadsProvider>
        {/* The step of the guide under way, over the page (modernization pass, 2026-12-10). */}
        <GuideLayer language={preferences.language} />
      </GuideProvider>
    </NotificationsProvider>
  );
}
