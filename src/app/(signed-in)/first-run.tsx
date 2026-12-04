import { FirstRunGuide, type FirstRunClosing, type FirstRunTexts } from '@/components/FirstRunGuide';
import { translator, type Language, type Translate } from '@/messages';
import { requestAccount } from '@/server/accounts';
import { listCampaigns, listSystems } from '@/server/library';
import { FILE_STATES, listMaterials, type Material, type MaterialState } from '@/server/materials';

/** The states a material counts for step 3 in: any but discarded or failed (a failed one leaves step 3 open). */
const COUNTED: readonly MaterialState[] = FILE_STATES.filter((state) => state !== 'failed');

/**
 * The first-run guidance of Story 10.5, as the conversation screens (`/questions`, `/questions/new`, `/rules`,
 * `/rules/new`) show it instead of themselves: only while the account's `firstRun` is `open`. A backend that does not
 * send `firstRun` (one from before contract 1.90.0), or an account that cannot be read, shows no guidance.
 *
 * What is done is read from the account's data, never stored: its newest own system (not the sample library's), its
 * newest own campaign, and its newest material in any state but discarded or failed (with none, its newest failed file
 * is named as not read). A list that cannot be read counts its step as not done, and names no failed file. The sample
 * library has at most one system and one campaign per account, so two of each are enough to find one of the account's
 * own.
 */
export async function firstRunGuide(token: string, language: Language) {
  const account = await requestAccount(token);
  if (!account.ok || account.data.firstRun !== 'open') {
    return null;
  }
  const t = translator(language);
  const [systems, campaigns, materials, failed] = await Promise.all([
    listSystems(token, { limit: 2 }),
    listCampaigns(token, { limit: 2 }),
    listMaterials(token, COUNTED, { limit: 1 }),
    listMaterials(token, ['failed'], { limit: 1 }),
  ]);
  const system = systems.ok ? systems.data.items.find((item) => !item.sample) : undefined;
  const campaign = campaigns.ok ? campaigns.data.items.find((item) => !item.sample) : undefined;
  const material = materials.ok ? materials.data.items[0] : undefined;
  // A failed file is named only when the counted list was read and is empty: a good file may hide behind a failed read.
  const failedFile = materials.ok && failed.ok ? failed.data.items[0] : undefined;
  return (
    <FirstRunGuide
      texts={firstRunTexts(t)}
      system={system === undefined ? null : { id: system.id, done: t('firstRun.system.done', { name: system.name }) }}
      campaignDone={campaign === undefined ? null : t('firstRun.campaign.done', { name: campaign.name })}
      material={
        material === undefined
          ? null
          : { done: t('firstRun.material.done', { name: material.name }), state: material.state, closing: closingOf(material, t) }
      }
      materialFailed={failedFile === undefined ? null : t('firstRun.material.failed', { name: failedFile.name })}
    />
  );
}

/**
 * The closing card's words for the newest material that counts: to review (with the link to its review), ready, or
 * still being read (uploading, waiting or processing).
 */
function closingOf(material: Material, t: Translate): FirstRunClosing {
  const name = material.name;
  if (material.state === 'needs_review') {
    return {
      lines: [t('firstRun.finished.review', { name })],
      review: { href: `/files/${encodeURIComponent(material.id)}`, label: t('firstRun.finished.reviewLink', { name }) },
    };
  }
  if (material.state === 'ready' || material.state === 'superseded') {
    return { lines: [t('firstRun.finished.ready', { name })], review: null };
  }
  return { lines: [t('firstRun.finished.reading'), t('firstRun.finished.accept')], review: null };
}

function firstRunTexts(t: Translate): FirstRunTexts {
  return {
    title: t('firstRun.title'),
    lead: t('firstRun.lead'),
    openSample: t('firstRun.openSample'),
    skip: t('firstRun.skip'),
    steps: t('firstRun.steps'),
    stepNumbers: [t('firstRun.stepNumber', { number: 1 }), t('firstRun.stepNumber', { number: 2 }), t('firstRun.stepNumber', { number: 3 })],
    doneMark: t('firstRun.doneMark'),
    system: {
      title: t('firstRun.system.title'),
      lead: t('firstRun.system.lead'),
      name: t('firstRun.system.name'),
      suggested: t('firstRun.system.suggested'),
      submit: t('firstRun.system.submit'),
    },
    campaign: {
      title: t('firstRun.campaign.title'),
      lead: t('firstRun.campaign.lead'),
      name: t('firstRun.campaign.name'),
      suggested: t('firstRun.campaign.suggested'),
      submit: t('firstRun.campaign.submit'),
      locked: t('firstRun.campaign.locked'),
    },
    material: {
      title: t('firstRun.material.title'),
      lead: t('firstRun.material.lead'),
      add: t('firstRun.material.add'),
      locked: t('firstRun.material.locked'),
    },
    finished: {
      title: t('firstRun.finished.title'),
      ask: t('firstRun.finished.ask'),
    },
  };
}
