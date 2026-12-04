'use client';

import { useActionState, useEffect, useId, useRef, type ReactNode, type Ref } from 'react';
import { useFormStatus } from 'react-dom';

import {
  createFirstCampaignAction,
  createFirstSystemAction,
  finishFirstRunAction,
  openSampleFromFirstRunAction,
  reopenFirstRunAction,
  skipFirstRunAction,
} from '@/app/(signed-in)/first-run-actions';
import type { FirstRunNameState } from '@/app/(signed-in)/first-run-state';

import styles from './FirstRunGuide.module.css';
import { NamedIcon } from './Icons';
import { MaterialRefresher } from './MaterialRefresher';
import { PageHeader, PageSubtitle } from './PageHeader';
import { PillButton, type PillVariant } from './PillButton';
import { PillLink } from './PillLink';
import fields from './SystemForm.module.css';
import { MOVING_STATES, type MaterialState } from './uploads/types';
import { useOptionalUploads } from './uploads/UploadsProvider';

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
  readonly system: { readonly title: string; readonly lead: string; readonly name: string; readonly suggested: string; readonly submit: string };
  readonly campaign: {
    readonly title: string;
    readonly lead: string;
    readonly name: string;
    readonly suggested: string;
    readonly submit: string;
    readonly locked: string;
  };
  readonly material: { readonly title: string; readonly lead: string; readonly add: string; readonly locked: string };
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
  readonly system: { readonly id: string; readonly done: string } | null;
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
 * system, create a campaign of it, add a material. What is done comes from the account's data, so a system created on
 * the Systems page counts too; a done step says so with the item's name. A step is enabled once the one before it is
 * done; the active step's action is the screen's one solid pill. Steps 1 and 2 are name forms with the suggested name
 * kept or changed; a refusal shows under the field, and once one is created focus moves to the next step's control.
 * Step 3 opens the guided upload, which refreshes the page once the file is sent; a file that failed leaves it open and
 * says so. With the three done, a closing card follows the material's state (being read, to review, ready), and "Fazer
 * a primeira pergunta" ends the guidance.
 */
export function FirstRunGuide({ texts, system, campaignDone, material, materialFailed }: FirstRunGuideProps) {
  const campaignOpen = system !== null;
  const materialOpen = campaignOpen && campaignDone !== null;
  const finished = materialOpen && material !== null;
  const finishedId = useId();
  const campaignName = useRef<HTMLInputElement>(null);
  const addMaterial = useRef<HTMLButtonElement>(null);
  const closing = useRef<HTMLElement>(null);
  // What was done when the page last rendered: only a step done since moves focus, never the page's first load. The
  // furthest step done since wins: the closing card's first control (the review link, or "Fazer a primeira pergunta"),
  // else step 3's button, else step 2's field (step 3's button when steps 1 and 2 came at once).
  const before = useRef({ system: campaignOpen, campaign: materialOpen, material: finished });
  useEffect(() => {
    const was = before.current;
    before.current = { system: campaignOpen, campaign: materialOpen, material: finished };
    let target: HTMLElement | null | undefined = null;
    if (finished && !was.material) {
      target = closing.current?.querySelector<HTMLElement>('a[href], button');
    } else if (materialOpen && !was.campaign) {
      target = addMaterial.current;
    } else if (campaignOpen && !was.system) {
      target = campaignName.current ?? addMaterial.current;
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
          <NameForm label={texts.system.name} suggested={texts.system.suggested} submit={texts.system.submit} action={createFirstSystemAction} />
        </Step>
        <Step number={2} label={texts.stepNumbers[1]} title={texts.campaign.title} doneMark={texts.doneMark} done={campaignDone}>
          <p className={styles.muted}>{texts.campaign.lead}</p>
          {system === null ? (
            <p className={styles.muted}>{texts.campaign.locked}</p>
          ) : (
            <NameForm
              label={texts.campaign.name}
              suggested={texts.campaign.suggested}
              submit={texts.campaign.submit}
              action={createFirstCampaignAction}
              systemId={system.id}
              inputRef={campaignName}
            />
          )}
        </Step>
        <Step number={3} label={texts.stepNumbers[2]} title={texts.material.title} doneMark={texts.doneMark} done={material?.done ?? null}>
          <p className={styles.muted}>{texts.material.lead}</p>
          {materialOpen && materialFailed !== null ? <p className={styles.failed}>{materialFailed}</p> : null}
          {materialOpen ? <AddMaterial label={texts.material.add} buttonRef={addMaterial} /> : <p className={styles.muted}>{texts.material.locked}</p>}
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
          <form action={finishFirstRunAction}>
            <Submit variant="solid">{texts.finished.ask}</Submit>
          </form>
        </section>
      ) : null}
    </>
  );
}

/** One step: its number (a check once done), its title, and either its content or the sentence that it is done. */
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
 * Steps 1 and 2: the name, starting from the suggested one, and "Criar" (the screen's one solid pill while its step is
 * the active one). Keyed by the answer's count, the field starts again from what the action answered.
 */
function NameForm({
  label,
  suggested,
  submit,
  action,
  systemId,
  inputRef,
}: {
  readonly label: string;
  readonly suggested: string;
  readonly submit: string;
  readonly action: (previous: FirstRunNameState, form: FormData) => Promise<FirstRunNameState>;
  readonly systemId?: string;
  readonly inputRef?: Ref<HTMLInputElement>;
}) {
  const [state, formAction, pending] = useActionState(action, { name: suggested, error: null, serial: 0 });
  const base = useId();
  const invalid = state.error !== null;
  return (
    <form action={formAction} className={styles.form} noValidate>
      {systemId === undefined ? null : <input type="hidden" name="systemId" value={systemId} />}
      <div className={fields.field}>
        <label htmlFor={`${base}-name`} className={fields.label}>
          {label}
        </label>
        {/* No maxLength: the backend counts code points after trimming, and its field problem decides. */}
        <input
          key={state.serial}
          ref={inputRef}
          id={`${base}-name`}
          name="name"
          className={fields.input}
          aria-required="true"
          autoComplete="off"
          defaultValue={state.name}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${base}-error` : undefined}
        />
        {invalid ? (
          <p id={`${base}-error`} role="alert" className={fields.error}>
            {state.error}
          </p>
        ) : null}
      </div>
      <PillButton type="submit" variant="solid" disabled={pending} pending={pending}>
        {submit}
      </PillButton>
    </form>
  );
}

/** Step 3: "Adicionar um material" opens the guided upload, as the sidebar's "Adicionar Arquivo" does. */
function AddMaterial({ label, buttonRef }: { readonly label: string; readonly buttonRef?: Ref<HTMLButtonElement> }) {
  const uploads = useOptionalUploads();
  return (
    <PillButton ref={buttonRef} variant="solid" aria-haspopup="dialog" disabled={uploads === null} onClick={() => uploads?.openUpload()}>
      {label}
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
