import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { AccountOnly } from '@/components/AccountOnly';
import { IncidentNotice } from '@/components/IncidentNotice';
import { IndexingNotice } from '@/components/IndexingNotice';
import { Notice } from '@/components/Notice';
import { PendingRollsSync } from '@/components/PendingRollsSync';
import { RateGate } from '@/components/RateGate';
import { Shell } from '@/components/Shell';
import { NO_RECENT_CHATS, RECENT_CHATS, type ChatEntryKey, type RecentChats } from '@/components/shell-entries';
import { SpendingNotice } from '@/components/SpendingNotice';
import { errorText, problemFields, translator } from '@/messages';
import { currentPreferences, currentSidebar } from '@/preferences';
import { RequestRateError, rateRefusal, rateWaitOf, type RateRefusal } from '@/request-rate';
import { requestAccount } from '@/server/accounts';
import { AREAS, currentConversation, recentConversations } from '@/server/conversations';
import { shownIncidentNotice } from '@/server/incident-notice';
import { currentCampaign, getCampaignScope, listAllCampaigns, listAllSystems } from '@/server/library';
import { listMaterials, TRAY_STATES } from '@/server/materials';
import { acceptTermsPath, currentPath, currentSessionToken, endedPath, renewPath, signedOutPath } from '@/server/session-cookies';
import { ceilingReachedUntil } from '@/server/spending';

import { SIGN_IN_PATH } from '../sign-in/notice';
import { systemLabel } from './campaigns/rows';

/**
 * Every signed-in page (Story 1.11): the shell around it, with the account and its current campaign. Signed out,
 * the sign-in screen at `/sign-in`, through `/sign-in/return`, which keeps the page to come back to after signing in
 * (Story 8.4). An ended session goes through `/sign-in/ended` and a seal version that rose through
 * `/session/renew`, both coming back to this page. Any other failure of the account shows on the
 * sign-in screen; a current campaign that cannot be loaded shows a notice in the main column.
 *
 * Story 1.14: the upload tray's rows are read here too, so that `router.refresh()` brings fresh ones; when they cannot
 * be loaded the tray shows this tab's uploads only. The current campaign and its system go to the guided upload with
 * their ids.
 *
 * Story 1.20 showed a dismissible warning across every page for the newest material that needs review. From the
 * usability pass (2026-11-21) that is the bell's: each material that needs review or failed is listed under it with a
 * link to its page and counted on it, and a toast says so when one appears during the visit. A notice across every page
 * is kept for the state of the whole page (a campaign that cannot be loaded, the indexing of the sources).
 *
 * The indexing notice: while the current conversation counts passages still being prepared for search (`indexing`), a
 * warning that cannot be dismissed says how many are left ("Preparando as fontes para busca: faltam 2000 trechos").
 * While some could not be prepared (`indexingFailed`), a second line says how many: a warning while a retry remains,
 * an error once none does. From those first values, `IndexingNotice` keeps its lines current on its own (it reads them
 * again every 5 s while anything is pending or a retry remains, and goes once nothing is left); the page is never
 * refreshed for it. When the conversation cannot be loaded there is no such notice.
 *
 * The notices stack, one line each, in this order: a security incident, the spending ceiling, a campaign that cannot be
 * loaded, then the indexing notice.
 *
 * Story 3.2: the campaigns in use (the first 50, newest first) are read here too, for the campaign switcher under the
 * logo and in the context bar; when they cannot be loaded the switcher offers only "Ver todas as mesas" and "Nova
 * campanha". The current campaign is always the backend's.
 *
 * Usability pass (2026-11-21): every material that needs review or failed (of that list) is listed under the bell in the
 * bar above the page, with a link to its page, and counted on it; the tray keeps only the files in motion (being sent,
 * waiting, being read), so one that waits for the GM is not also shown as "in progress".
 *
 * Story 3.3: every campaign in use and every system are read here (50 a page, all the pages), for the guided upload's
 * "where it belongs", which chooses the current campaign first; the switcher still shows the first 50 campaigns. When
 * the systems cannot be loaded the upload offers the campaigns alone, and with neither, "nowhere yet".
 *
 * Story 3.6: the current campaign's scope settings are read as soon as the campaign is known, for the context bar's
 * summary and its popover. When they cannot be read the bar shows system › campaign without a summary, and the page
 * still renders.
 *
 * Story 6.4 part B: {@link PendingRollsSync} sends the account's dice rolls still waiting in this browser (when the layout
 * mounts, when the connection returns, when the tab becomes visible and every 30 s while it is); it gets the account's id
 * and renders nothing. The account is read with `requestAccount`, once per request, which the Shield's page shares.
 *
 * Story 9.4: refused for the request rate, the page says how long to wait and the session is kept; a shell already shown
 * stays ({@link RateGate}).
 *
 * Story 9.10: whether the spending ceiling is reached is read here for every account; {@link SpendingNotice} keeps it
 * current. When it cannot be read there is no such notice.
 *
 * Story 10.2: an account on an older version of the terms is asked on `/accept-terms` before any page but Account, which
 * opens without the shell ({@link AccountOnly}), so that its data can be exported and the account deleted.
 *
 * Chat sidebar (2026-12-10): each chat type's latest conversations in the current campaign are read here, beside its
 * scope, for the sidebar's "Recentes". A Server Action that renames or deletes a conversation renders the layout again,
 * and so does the files' refresh; a conversation started on the page is added by the sidebar itself until then.
 *
 * Story 10.3: the security-incident notice an administrator published is read here for every account and shown above
 * the other notices, in the Account-only mode too; {@link IncidentNotice} keeps it current and it cannot be closed. When
 * it cannot be read there is no such line, and the page still renders.
 */
/**
 * The states the upload tray shows (usability pass, 2026-11-21): a file being sent, waiting its turn or being read. One
 * that needs review or failed is no longer "in progress": it waits for the GM, under the bell and in the notice.
 */
const IN_MOTION: ReadonlySet<string> = new Set(['uploading', 'waiting', 'processing']);

/** The one page an account opens before accepting the terms again (Story 10.2). */
const ACCOUNT_PATH = '/account';

/** No conversation of any chat type: an account without a campaign. */
const NO_RECENTS = Object.fromEntries(AREAS.map((area) => [area, NO_RECENT_CHATS])) as Readonly<Record<ChatEntryKey, RecentChats>>;

/**
 * Each chat type's latest conversations in the campaign (chat sidebar, 2026-12-10), for the sidebar's "Recentes", and
 * how many the type has: one read for all the types. When it cannot be read every list is empty, and the page still
 * renders; a type the answer leaves out is empty too.
 */
async function recentChats(token: string, campaignId: string): Promise<Readonly<Record<ChatEntryKey, RecentChats>>> {
  const read = await recentConversations(token, campaignId, RECENT_CHATS);
  if (!read.ok) {
    return NO_RECENTS;
  }
  return Object.fromEntries(
    AREAS.map((area) => {
      const found = read.data.areas.find((one) => one.area === area);
      return [area, found === undefined ? NO_RECENT_CHATS : { items: found.items.map(({ id, name }) => ({ id, name })), total: found.total }];
    }),
  ) as Record<ChatEntryKey, RecentChats>;
}

/** Everything the shell reads, side by side. */
function layoutReads(token: string) {
  return Promise.all([
    requestAccount(token),
    currentCampaign(token).then(async (found) =>
      found.ok
        ? ([found, ...(await Promise.all([getCampaignScope(token, found.data.id), recentChats(token, found.data.id)]))] as const)
        : ([found, null, NO_RECENTS] as const),
    ),
    listMaterials(token, TRAY_STATES, { limit: 50 }),
    currentConversation(token),
    listAllCampaigns(token),
    listAllSystems(token),
    ceilingReachedUntil(token),
    shownIncidentNotice(token),
  ]);
}

export default async function SignedInLayout({ children }: { readonly children: ReactNode }) {
  const token = await currentSessionToken();
  if (token === null) {
    // Signed out: to the sign-in screen, coming back here after signing in (Story 8.4).
    redirect(signedOutPath(await currentPath()));
  }
  const [preferences, sidebar, here] = await Promise.all([currentPreferences(), currentSidebar(), currentPath()]);
  const reads = await layoutReads(token).catch((failure: unknown): RateRefusal => {
    if (failure instanceof RequestRateError) {
      return rateRefusal(failure.seconds);
    }
    throw failure;
  });
  if (!Array.isArray(reads)) {
    return <RateGate refused={reads} language={preferences.language} />;
  }
  const [account, [campaign, scope, recents], materials, conversation, campaigns, systems, until, shownIncident] = reads;
  const incident = (
    <IncidentNotice
      key="incident"
      incident={{ notice: shownIncident }}
      language={preferences.language}
    />
  );
  for (const result of [account, campaign, materials]) {
    if (result.ok) {
      continue;
    }
    const { code } = problemFields(result.problem);
    if (code === 'session.required') {
      redirect(endedPath(here));
    }
    if (code === 'session.renewal_required') {
      redirect(renewPath(here));
    }
  }
  if (!account.ok) {
    // A Server Action that rebuilds the page gets the refusal as an answer, not as an error (Story 9.4).
    const wait = rateWaitOf(account.problem);
    if (wait !== null) {
      return <RateGate refused={rateRefusal(wait)} language={preferences.language} />;
    }
    // The sign-in screen says what happened (it asks the backend again, and keeps the cookie).
    redirect(SIGN_IN_PATH);
  }
  // `false` alone: an older backend, which does not say, asks nothing.
  if (account.data.termsAccepted === false) {
    if (here.split('?')[0] !== ACCOUNT_PATH) {
      redirect(acceptTermsPath(here));
    }
    return (
      <RateGate refused={null} language={preferences.language}>
        <AccountOnly language={preferences.language} notices={[incident]}>
          {children}
        </AccountOnly>
      </RateGate>
    );
  }
  const t = translator(preferences.language);
  const notices: ReactNode[] = [incident, <SpendingNotice key="spending" spending={{ until }} language={preferences.language} />];
  if (!campaign.ok && problemFields(campaign.problem).code !== 'request.not_found') {
    notices.push(
      <Notice key="campaign" status="danger" language={preferences.language} message={errorText(campaign.problem, preferences.language)} />,
    );
  }
  // Under the bell: every material that waits for the GM, the ones to review first, then the ones that failed.
  const waiting = materials.ok ? materials.data.items : [];
  const attention = [
    ...waiting
      .filter((item) => item.state === 'needs_review')
      .map((item) => ({
        id: item.id,
        status: 'warning' as const,
        message: t('material.notice.needsReview', { name: item.name }),
        link: { href: `/files/${encodeURIComponent(item.id)}`, label: t('material.notice.review') },
      })),
    ...waiting
      .filter((item) => item.state === 'failed')
      .map((item) => ({
        id: item.id,
        status: 'danger' as const,
        message: t('material.notice.failed', { name: item.name }),
        link: { href: `/files/${encodeURIComponent(item.id)}`, label: t('material.notice.open') },
      })),
  ];
  const remaining = conversation.ok ? (conversation.data.indexing?.remaining ?? null) : null;
  const failed = conversation.ok ? (conversation.data.indexingFailed ?? null) : null;
  if (remaining !== null || failed !== null) {
    notices.push(
      <IndexingNotice key="indexing" remaining={remaining} failed={failed} language={preferences.language} />,
    );
  }
  const current = campaign.ok ? { id: campaign.data.id, system: campaign.data.system.name, campaign: campaign.data.name } : null;
  const choices = campaigns.ok
    ? campaigns.data.slice(0, 50).map((item) => ({
        id: item.id,
        name: item.name,
        system: systemLabel(item.system, t),
        sample: item.sample,
      }))
    : [];
  // Story 10.4: the sample library's system and campaign hold no upload: the guided upload offers neither, and a sample
  // campaign is not the place it starts on.
  const belonging = {
    campaigns: campaigns.ok
      ? campaigns.data.filter((item) => !item.sample).map((item) => ({ id: item.id, name: item.name, system: { id: item.system.id, name: systemLabel(item.system, t) } }))
      : [],
    systems: systems.ok ? systems.data.filter((item) => !item.sample).map((item) => ({ id: item.id, name: systemLabel(item, t) })) : [],
    current: campaign.ok && !campaign.data.sample ? campaign.data.id : null,
  };
  return (
    <RateGate refused={null} language={preferences.language}>
      <Shell
        preferences={preferences}
        username={account.data.username}
        administrator={account.data.administrator}
        administrationNeedsGoogle={account.data.administrationNeedsGoogle}
        current={current}
        campaigns={choices}
        scope={scope?.ok ? scope.data : null}
        recents={recents}
        sidebar={sidebar}
        notices={notices}
        attention={attention}
        belonging={belonging}
        trayRows={waiting.filter((item) => IN_MOTION.has(item.state))}
      >
        <PendingRollsSync accountId={account.data.id} />
        {children}
      </Shell>
    </RateGate>
  );
}
