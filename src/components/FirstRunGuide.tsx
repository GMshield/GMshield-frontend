'use client';

import { useEffect, useId, useRef, type ReactNode, type Ref } from 'react';
import { useFormStatus } from 'react-dom';

import { finishFirstRunAction, openSampleFromFirstRunAction, reopenFirstRunAction, skipFirstRunAction } from '@/app/(signed-in)/first-run-actions';

import styles from './FirstRunGuide.module.css';
import { useGuides } from './guides/GuideProvider';
import { GUIDE_RETURNED_KEY, type GuideId } from './guides/guides';
import { NamedIcon } from './Icons';
import { MaterialRefresher } from './MaterialRefresher';
import { PageHeader, PageSubtitle } from './PageHeader';
import { PillButton, type PillVariant } from './PillButton';
import { PillLink } from './PillLink';
import { MOVING_STATES, type MaterialState } from './uploads/types';

/** Where the toast of a finished guide started from this page links back to: this page, with its step checked. */
const HOME = '/questions';

/** Every text of the guidance, in the interface's language (the server translates). */
export type FirstRunTexts = {
  readonly title: string;
  readonly lead: string;
  readonly openSample: string;
  readonly skip: string;
  /** The steps list's accessible name. */
  readonly steps: string;
  /** "Passo 1", "Passo 2", "Passo 3". */
  readonly stepNumbers: readonly [string, string, string];
  /** "Feito", after a done step's number. */
  readonly doneMark: string;
  /** Each step: its title, what it is for, and "Mostrar como" (the button that starts its interactive guide). */
  readonly system: { readonly title: string; readonly lead: string; readonly show: string };
  readonly campaign: { readonly title: string; readonly lead: string; readonly show: string; readonly locked: string };
  readonly material: { readonly title: string; readonly lead: string; readonly show: string; readonly locked: string };
  readonly finished: { readonly title: string; readonly ask: string };
};

/**
 * What the closing card says of the newest material that counts: being read (its lines say the bell tells when it
 * needs review, and that it must be accepted), to review (with the link to its review), or ready.
 */
export type FirstRunClosing = {
  readonly lines: readonly string[];
  readonly review: { readonly href: string; readonly label: string } | null;
};

export type FirstRunGuideProps = {
  readonly texts: FirstRunTexts;
  /** Step 1 done: the newest system of the account's own (not the sample's), and its sentence ("Sistema «x» criado."). */
  readonly system: { readonly done: string } | null;
  /** Step 2 done: the sentence naming the account's own newest campaign; null while there is none. */
  readonly campaignDone: string | null;
  /**
   * Step 3 done: the sentence naming the newest material in any state but discarded or failed, and what the closing
   * card says of it; null while there is none.
   */
  readonly material: { readonly done: string; readonly state: MaterialState; readonly closing: FirstRunClosing } | null;
  /** While step 3 is not done: the sentence saying the newest failed file could not be read; null when none failed. */
  readonly materialFailed: string | null;
};

/**
 * The first-run guidance (Story 10.5), in the main column of a conversation screen while the account's first run is
 * `open`. The header holds "Abrir a biblioteca de exemplo" and "Pular"; under it, three steps in order: create a
 * system, create a campaign of it, add a material. What is done comes from the account's data, so a step is checked
 * however it was done; a done step says so with the item's name. A step is enabled once the one before it is done; the
 * active step's action is the screen's one solid button.
 *
 * Modernization pass (2026-12-10): a step no longer does its task in place (a name form on this page). Its button
 * starts the step's interactive guide, which takes the GM to the real screens and points at each control in turn
 * ("Sistemas" in the menu, "Novo sistema", the form), so the task is learned where it lives and can be done again
 * without help. A guide that is finished leaves the GM where it ended and says so in a toast that links back to this
 * page (the screen never changes by itself); here its step is then checked and focus moves to the next step's button. A file that failed leaves step 3 open and says so. With the three done, a closing card follows
 * the material's state (being read, to review, ready), and "Fazer a primeira pergunta" ends the guidance and starts the
 * guide to asking a question.
 */
export function FirstRunGuide({ texts, system, campaignDone, material, materialFailed }: FirstRunGuideProps) {
  const campaignOpen = system !== null;
  const materialOpen = campaignOpen && campaignDone !== null;
  const finished = materialOpen && material !== null;
  const finishedId = useId();
  const { start } = useGuides();
  const showCampaign = useRef<HTMLButtonElement>(null);
  const showMaterial = useRef<HTMLButtonElement>(null);
  const closing = useRef<HTMLElement>(null);
  // What was done when the page last rendered: only a step done since moves focus, never an ordinary first load. The
  // furthest step done since wins: the closing card's first control (the review link, or "Fazer a primeira pergunta"),
  // else step 3's button, else step 2's. A guide finished since (it left a mark, read once when this page next opens)
  // counts as a step done since, whichever it was: the page opens with focus on what comes next.
  const before = useRef<{ readonly system: boolean; readonly campaign: boolean; readonly material: boolean } | null>(null);
  useEffect(() => {
    let was = before.current;
    before.current = { system: campaignOpen, campaign: materialOpen, material: finished };
    if (was === null) {
      if (!returnedFromGuide()) {
        return;
      }
      was = { system: false, campaign: false, material: false };
    }
    let target: HTMLElement | null | undefined = null;
    if (finished && !was.material) {
      target = closing.current?.querySelector<HTMLElement>('a[href], button');
    } else if (materialOpen && !was.campaign) {
      target = showMaterial.current;
    } else if (campaignOpen && !was.system) {
      target = showCampaign.current ?? showMaterial.current;
    }
    target?.focus();
  }, [campaignOpen, materialOpen, finished]);
  return (
    <>
      <PageHeader
        title={texts.title}
        actions={
          <>
            <form action={openSampleFromFirstRunAction} className={styles.inline}>
              <Submit variant="default">{texts.openSample}</Submit>
            </form>
            <form action={skipFirstRunAction} className={styles.inline}>
              <Submit variant="default">{texts.skip}</Submit>
            </form>
          </>
        }
      >
        <PageSubtitle>{texts.lead}</PageSubtitle>
      </PageHeader>
      <ol className={styles.steps} aria-label={texts.steps}>
        <Step number={1} label={texts.stepNumbers[0]} title={texts.system.title} doneMark={texts.doneMark} done={system?.done ?? null}>
          <p className={styles.muted}>{texts.system.lead}</p>
          <ShowGuide guide="system" label={texts.system.show} />
        </Step>
        <Step number={2} label={texts.stepNumbers[1]} title={texts.campaign.title} doneMark={texts.doneMark} done={campaignDone}>
          <p className={styles.muted}>{texts.campaign.lead}</p>
          {campaignOpen ? <ShowGuide guide="campaign" label={texts.campaign.show} ref={showCampaign} /> : <p className={styles.muted}>{texts.campaign.locked}</p>}
        </Step>
        <Step number={3} label={texts.stepNumbers[2]} title={texts.material.title} doneMark={texts.doneMark} done={material?.done ?? null}>
          <p className={styles.muted}>{texts.material.lead}</p>
          {materialOpen && materialFailed !== null ? <p className={styles.failed}>{materialFailed}</p> : null}
          {materialOpen ? <ShowGuide guide="material" label={texts.material.show} ref={showMaterial} /> : <p className={styles.muted}>{texts.material.locked}</p>}
        </Step>
      </ol>
      {finished ? (
        <section ref={closing} className={styles.finished} aria-labelledby={finishedId}>
          {/* While the material moves, the page reads it again every 5 s, so the card follows its state. */}
          {MOVING_STATES.includes(material.state) ? <MaterialRefresher state={material.state} /> : null}
          <h2 id={finishedId} className={styles.heading}>
            {texts.finished.title}
          </h2>
          {material?.closing.lines.map((line) => (
            <p key={line} className={styles.text}>
              {line}
            </p>
          ))}
          {material?.closing.review == null ? null : <PillLink href={material.closing.review.href}>{material.closing.review.label}</PillLink>}
          {/* The press also starts the guide to asking; the action then opens the new conversation it begins on. */}
          <form action={finishFirstRunAction} onSubmit={() => start('ask', 'first')}>
            <Submit variant="solid">{texts.finished.ask}</Submit>
          </form>
        </section>
      ) : null}
    </>
  );
}

/** One step: its number (a check once done), its title, and either its content or the sentence that it is done. */
/** Whether a finished guide has just sent the browser back here; read once, then forgotten. */
function returnedFromGuide(): boolean {
  try {
    const returned = sessionStorage.getItem(GUIDE_RETURNED_KEY) !== null;
    sessionStorage.removeItem(GUIDE_RETURNED_KEY);
    return returned;
  } catch {
    return false;
  }
}

/** "Mostrar como…": starts the interactive guide of a step, whose closing toast links back to this page. */
function ShowGuide({ guide, label, ref }: { readonly guide: GuideId; readonly label: string; readonly ref?: Ref<HTMLButtonElement> }) {
  const { start } = useGuides();
  return (
    <PillButton ref={ref} variant="solid" onClick={() => start(guide, 'first', HOME)}>
      {label}
    </PillButton>
  );
}

function Step({
  number,
  label,
  title,
  doneMark,
  done,
  children,
}: {
  readonly number: number;
  readonly label: string;
  readonly title: string;
  readonly doneMark: string;
  readonly done: string | null;
  readonly children: ReactNode;
}) {
  return (
    <li className={styles.step} data-state={done === null ? 'open' : 'done'} data-first-run-step={number}>
      <span className={styles.mark} aria-hidden="true">
        {done === null ? number : <NamedIcon name="check" size={20} />}
      </span>
      <div className={styles.body}>
        <p className={styles.number}>{done === null ? label : `${label} · ${doneMark}`}</p>
        <h2 className={styles.heading}>{title}</h2>
        {done === null ? children : <p className={styles.text}>{done}</p>}
      </div>
    </li>
  );
}

/** A header or closing action: it posts its form (without JavaScript too) and shows that the request is under way. */
function Submit({ variant, children }: { readonly variant: PillVariant; readonly children: string }) {
  const { pending } = useFormStatus();
  return (
    <PillButton type="submit" variant={variant} pending={pending} disabled={pending}>
      {children}
    </PillButton>
  );
}

/**
 * "Mostrar o guia de início" on the Account page's "Guia de início" card (Story 10.5): it opens the guidance again on
 * Consultas, with the steps already done checked. It works without JavaScript.
 */
export function FirstRunReopen({ label }: { readonly label: string }) {
  return (
    <form action={reopenFirstRunAction}>
      <Submit variant="default">{label}</Submit>
    </form>
  );
}
