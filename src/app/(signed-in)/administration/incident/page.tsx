import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

import { notFoundFor } from '@/app/not-found';
import { IncidentActions } from '@/components/IncidentActions';
import { IncidentForm } from '@/components/IncidentForm';
import { LocalTime } from '@/components/LocalTime';
import { Notice } from '@/components/Notice';
import { Card } from '@/components/PageHeader';
import { limitCount } from '@/limits';
import { errorText, translator, type Language, type Translate } from '@/messages';
import { currentPreferences } from '@/preferences';
import { requestAccount } from '@/server/accounts';
import { readIncidentNoticeAdministration, type AdministrationIncidentMail, type AdministrationIncidentNotice } from '@/server/administration';
import { currentSessionToken } from '@/server/session-cookies';

import { AdministrationHeader } from '../AdministrationHeader';
import { readSpendingWarning } from '../spending';
import { changeIncidentAction, publishIncidentAction } from './actions';
import styles from './incident.module.css';

export { administrationMetadata as generateMetadata } from '../metadata';

type Fact = readonly [label: string, value: ReactNode];

/** Facts one under the other; `row`, short figures side by side where they fit. */
function Facts({ facts, row = false }: { readonly facts: readonly Fact[]; readonly row?: boolean }) {
  return (
    <dl className={row ? styles.figures : styles.facts}>
      {facts.map(([label, value]) => (
        <div key={label} className={styles.fact}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The mailing's state in words: "stopped after N of M" says how far it went. */
function stateText({ state, sent, total }: AdministrationIncidentMail, language: Language, t: Translate): string {
  return state === 'stopped'
    ? t('administration.incident.states.stopped', { sent: limitCount(sent, language), total: limitCount(total, language) })
    : t(`administration.incident.states.${state}`);
}

/** The mailing's figures: its state, sent, failed and total, and while waiting, by when it goes on. */
function MailFacts({ mail, language, t }: { readonly mail: AdministrationIncidentMail | null; readonly language: Language; readonly t: Translate }) {
  if (mail === null) {
    return <p className={styles.muted}>{t('administration.incident.notMailed')}</p>;
  }
  const facts: Fact[] = [
    [t('administration.incident.state'), stateText(mail, language, t)],
    [t('administration.incident.sent'), limitCount(mail.sent, language)],
    [t('administration.incident.failed'), limitCount(mail.failed, language)],
    [t('administration.incident.total'), limitCount(mail.total, language)],
  ];
  if (mail.state === 'waiting' && mail.continuesBy !== null) {
    facts.push([t('administration.incident.continuesBy'), <LocalTime key="continuesBy" iso={mail.continuesBy} language={language} />]);
  }
  const going = mail.state === 'sending' || mail.state === 'waiting';
  return (
    <>
      <Facts facts={facts} row />
      {going ? <p className={styles.muted}>{t('administration.incident.refresh')}</p> : null}
    </>
  );
}

/** A notice: its two texts, when it was published (and withdrawn), and its mailing. */
function NoticeFacts({ notice, language, t }: { readonly notice: AdministrationIncidentNotice; readonly language: Language; readonly t: Translate }) {
  const facts: Fact[] = [
    [t('administration.incident.inPtBr'), <span key="pt" lang="pt-BR">{notice.textPtBr}</span>],
    [t('administration.incident.inEn'), <span key="en" lang="en">{notice.textEn}</span>],
    [t('administration.incident.publishedAt'), <LocalTime key="published" iso={notice.publishedAt} language={language} year />],
  ];
  if (notice.withdrawnAt !== null) {
    facts.push([t('administration.incident.withdrawnAt'), <LocalTime key="withdrawn" iso={notice.withdrawnAt} language={language} year />]);
  }
  return (
    <>
      <Facts facts={facts} />
      <h3 className={styles.subheading}>{t('administration.incident.mailHeading')}</h3>
      <MailFacts mail={notice.mail} language={language} t={t} />
    </>
  );
}

/**
 * "Aviso de incidente" (Story 10.3), for administrators. While a notice is shown: its texts, its mailing's progress, and
 * "Enviar por e-mail" (when it was never mailed) and "Retirar". Otherwise: the form that publishes one, and the last one
 * withdrawn with how far its mailing went. Anyone else gets the single not-found page; the backend refuses them the same
 * way.
 */
export default async function IncidentPage() {
  const [{ language }, token] = await Promise.all([currentPreferences(), currentSessionToken()]);
  const account = await requestAccount(token ?? '');
  if (account.ok && !account.data.administrator) {
    notFound();
  }
  const t = translator(language);
  const [view, warning] = account.ok
    ? await Promise.all([readIncidentNoticeAdministration(token ?? ''), readSpendingWarning(token ?? '', language, t)])
    : [account, null];
  if (!view.ok) {
    notFoundFor(view.problem);
  }
  const notice = view.ok ? view.data.notice : null;
  const shown = notice !== null && notice.withdrawnAt === null ? notice : null;
  return (
    <>
      <AdministrationHeader current="incident" subtitle={t('administration.incident.subtitle')} warning={warning} language={language} t={t} />
      {!view.ok ? (
        <Notice status="danger" language={language} message={errorText(view.problem, language)} dismissible={false} />
      ) : shown !== null ? (
        <div className={styles.cards}>
          <Card heading={t('administration.incident.currentHeading')} headingId="incident-current">
            <NoticeFacts notice={shown} language={language} t={t} />
            <IncidentActions
              noticeId={shown.id}
              mailable={shown.mail === null}
              sending={shown.mail?.state === 'sending' || shown.mail?.state === 'waiting'}
              language={language}
              action={changeIncidentAction}
            />
          </Card>
        </div>
      ) : (
        <div className={styles.cards}>
          <Card heading={t('administration.incident.publishHeading')} headingId="incident-publish">
            <IncidentForm labelledBy="incident-publish" language={language} action={publishIncidentAction} />
          </Card>
          {notice === null ? (
            <p className={styles.muted}>{t('administration.incident.none')}</p>
          ) : (
            <Card heading={t('administration.incident.lastHeading')} headingId="incident-last">
              <NoticeFacts notice={notice} language={language} t={t} />
            </Card>
          )}
        </div>
      )}
    </>
  );
}
