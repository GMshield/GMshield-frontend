import type { ReactNode } from 'react';

import { changeScopeAction, chooseCampaignAction, openSavedAnswerAction } from '@/app/(signed-in)/campaigns/actions';
import { createImageSetAction, dropSetImageAction, replaceSetImageAction } from '@/app/(signed-in)/image-set-actions';
import { fileLimitAction } from '@/app/(signed-in)/upload-limit-action';
import { translator } from '@/messages';
import type { Preferences } from '@/preferences';
import type { SidebarState } from '@/sidebar-cookie';

import { AccountMenu, AccountMenuLink } from './AccountMenu';
import accountStyles from './AccountMenu.module.css';
import { CampaignSwitcher, type CampaignSwitcherLabels, type SwitcherCampaign } from './CampaignSwitcher';
import { ContextBar } from './ContextBar';
import { GuideLayer } from './guides/GuideLayer';
import { GuideProvider } from './guides/GuideProvider';
import { GuidesMenu } from './guides/GuidesMenu';
import { GuidesOpener } from './guides/GuidesOpener';
import { NamedIcon } from './Icons';
import { LibraryNav } from './LibraryNav';
import { NotificationCenter } from './notifications/NotificationCenter';
import { NotificationsProvider, type NotificationInput } from './notifications/NotificationsProvider';
import { PreferencesForm } from './PreferencesForm';
import { SavedItemsButton, SavedItemsProvider } from './saved/SavedItems';
import { SavedItemsPanel } from './saved/SavedItemsPanel';
import { scopeSummary, type Scope } from './scope';
import { ScopePopover } from './ScopePopover';
import { ScopePopoverProvider } from './ScopePopoverContext';
import { SearchField } from './search/SearchField';
import styles from './Shell.module.css';
import { ShellFrame } from './ShellPanel';
import { CHAT_ENTRIES, LIBRARY_ENTRIES, type ChatEntryKey, type CreationEntryKey, type LibraryEntryKey, type RecentChats } from './shell-entries';
import { Sidebar } from './Sidebar';
import { SubmitButton } from './SubmitButton';
import { SignOutForm } from './SignOutForm';
import { ActivityPanel } from './uploads/ActivityPanel';
import { AddFileMenuItem } from './uploads/AddFileMenuItem';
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
  /**
   * Each chat type's latest conversations in the current campaign (chat sidebar, 2026-12-10), for the sidebar's
   * "Recentes"; a type left out has none.
   */
  readonly recents?: Readonly<Partial<Record<ChatEntryKey, RecentChats>>>;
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
 * Story 3.2: the campaign switcher on the context bar's campaign name; picking a campaign makes it current through a
 * Server Action, which refreshes the page.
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
 * Chat sidebar (2026-12-10): the sidebar holds the conversations alone (the chat types, "Nova conversa" and the chosen
 * type's latest conversations). The library's pages are a group of the account menu, now the profile menu, in a
 * hierarchy of three labelled groups: "Biblioteca" (the tables, the systems, the characters, the artifacts, the files), "Conta" (the
 * account's page, the administration for an administrator, the theme and the language), then the way out. The files in
 * progress float at the bottom right of every page, with the guided upload's dialog (`ActivityPanel`); the campaign is
 * switched in the bar alone.
 */
export function Shell({
  preferences,
  username,
  administrator = false,
  administrationNeedsGoogle = false,
  current,
  campaigns = [],
  scope = null,
  recents,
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
  const switcher = (
    <CampaignSwitcher
      labels={switcherLabels}
      current={current === null ? null : { id: current.id ?? '', name: current.campaign }}
      campaigns={campaigns}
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
  const entries = Object.fromEntries(CHAT_ENTRIES.map(({ key }) => [key, t(`shell.entries.${key}`)])) as Record<ChatEntryKey, string>;
  const shortEntries = Object.fromEntries(
    CHAT_ENTRIES.flatMap((entry) => ('creation' in entry ? [[entry.key, t(`shell.shortEntries.${entry.key}`)]] : [])),
  ) as Record<CreationEntryKey, string>;
  const library = Object.fromEntries(LIBRARY_ENTRIES.map(({ key }) => [key, t(`shell.entries.${key}`)])) as Record<LibraryEntryKey, string>;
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
                    navigation: t('shell.chatTypes'),
                    entries,
                    creation: t('shell.creation'),
                    shortEntries,
                    newChat: t('conversations.new'),
                    recent: t('shell.recent'),
                    noRecent: t('shell.noRecent'),
                    noCampaign: t('shell.noRecentCampaign'),
                    allChats: t('shell.allChats'),
                  }}
                  recents={recents}
                  hasCampaign={current !== null}
                  initialState={sidebar}
                />
                <div className={styles.column} data-behind-sidebar="" data-behind-panel="">
                  <div className={styles.bar}>
                    <ContextBar
                      label={t('shell.context')}
                      current={current}
                      none={t('shell.noCampaign')}
                      switcher={switcher}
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
                        {/* The library: the pages that left the sidebar, in the order they had there. */}
                        <nav className={accountStyles.group} aria-labelledby="profile-menu-library">
                          <h2 id="profile-menu-library" className={accountStyles.groupTitle}>
                            {t('shell.library')}
                          </h2>
                          <ul className={accountStyles.items}>
                            {LIBRARY_ENTRIES.map(({ key, href }) => (
                              <li key={key}>
                                <AccountMenuLink href={href} guide={`nav-${key}`}>
                                  <NamedIcon name={key} size={20} />
                                  {library[key]}
                                </AccountMenuLink>
                              </li>
                            ))}
                            {/* Not a page: it opens the guided upload, from any page. */}
                            <li>
                              <AddFileMenuItem>
                                <NamedIcon name="plus" size={20} />
                                {t('shell.entries.addFile')}
                              </AddFileMenuItem>
                            </li>
                          </ul>
                        </nav>
                        {/* The account: its page, the administration, then how the interface looks and speaks. */}
                        <section className={accountStyles.group} aria-labelledby="profile-menu-account">
                          <h2 id="profile-menu-account" className={accountStyles.groupTitle}>
                            {t('shell.accountGroup')}
                          </h2>
                          <ul className={accountStyles.items}>
                            <li>
                              <AccountMenuLink href="/account">
                                <NamedIcon name="account" size={20} />
                                {t('shell.accountPage')}
                              </AccountMenuLink>
                            </li>
                            {administrator ? (
                              <li>
                                <AccountMenuLink href="/administration">
                                  <NamedIcon name="settings" size={20} />
                                  {t('shell.administration')}
                                </AccountMenuLink>
                              </li>
                            ) : null}
                          </ul>
                          {!administrator && administrationNeedsGoogle ? (
                            <p className={accountStyles.accountNote}>{t('shell.administrationNeedsGoogle')}</p>
                          ) : null}
                          <div className={accountStyles.preferences}>
                            <PreferencesForm theme={preferences.theme} language={preferences.language} layout="rows" />
                          </div>
                        </section>
                        {/* A phone only (CSS): the bar there has no room for the guides' own button. */}
                        <p className={`${accountStyles.accountLink} ${accountStyles.phoneOnly}`}>
                          <GuidesOpener>
                            <NamedIcon name="help" size={20} />
                            {t('guides.title')}
                          </GuidesOpener>
                        </p>
                        <SignOutForm className={accountStyles.signOut}>
                          <SubmitButton>
                            <NamedIcon name="signOut" size={20} />
                            {t('shell.signOut')}
                          </SubmitButton>
                        </SignOutForm>
                      </AccountMenu>
                    </section>
                  </div>
                  <main id="content" className={styles.main}>
                    {notices}
                    {/* On the library's five lists alone: the way to the other four. */}
                    <LibraryNav label={t('shell.libraryNav')} entries={library} />
                    {children}
                  </main>
                </div>
                <SavedItemsPanel language={preferences.language} action={openSavedAnswerAction} />
                {/* Inside the frame: the tray stands beside an open right panel (its track, `--panel-track`). */}
                <ActivityPanel rows={trayRows} />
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
