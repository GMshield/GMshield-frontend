import { notFound } from 'next/navigation';

import { notFoundFor } from '@/app/not-found';
import { Notice } from '@/components/Notice';
import { Card } from '@/components/PageHeader';
import { costText, limitCount, serverSize } from '@/limits';
import { errorText, translator, type Language, type Translate } from '@/messages';
import { currentPreferences } from '@/preferences';
import { requestAccount } from '@/server/accounts';
import { readServer, type AdministrationServer } from '@/server/administration';
import { currentSessionToken } from '@/server/session-cookies';

import { AdministrationHeader } from '../AdministrationHeader';
import styles from './server.module.css';

export { administrationMetadata as generateMetadata } from '../metadata';

type Fact = readonly [label: string, value: string];

/** A card of figures; one whose figures could not be read says so. */
function Figures({ id, heading, facts, unreadable }: { readonly id: string; readonly heading: string; readonly facts: readonly Fact[] | null; readonly unreadable: string }) {
  return (
    <Card heading={heading} headingId={id}>
      {facts === null ? (
        <p className={styles.unreadable}>{unreadable}</p>
      ) : (
        <dl className={styles.facts}>
          {facts.map(([label, value]) => (
            <div key={label} className={styles.fact}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

function ServerFigures({ server, language, t }: { readonly server: AdministrationServer; readonly language: Language; readonly t: Translate }) {
  const { jobs, disk, memory } = server;
  const cost = costText(server.costNanos, language);
  const size = (bytes: number) => serverSize(bytes, language);
  const unreadable = t('administration.server.unreadable');
  return (
    <div className={styles.cards}>
      <Figures
        id="server-jobs"
        heading={t('administration.server.jobs')}
        facts={[
          [t('administration.server.waiting'), limitCount(jobs.waiting, language)],
          [t('administration.server.running'), limitCount(jobs.running, language)],
          [t('administration.server.failed'), limitCount(jobs.failed, language)],
        ]}
        unreadable={unreadable}
      />
      <Figures
        id="server-disk"
        heading={t('administration.server.disk')}
        facts={
          disk === null
            ? null
            : [
                [t('administration.server.used'), t('administration.server.usedPercent', { used: size(disk.usedBytes), percent: disk.usedPercent })],
                [t('administration.server.total'), size(disk.totalBytes)],
              ]
        }
        unreadable={unreadable}
      />
      <Figures
        id="server-memory"
        heading={t('administration.server.memory')}
        facts={
          memory === null
            ? null
            : [
                [t('administration.server.used'), size(memory.usedBytes)],
                [t('administration.server.total'), size(memory.totalBytes)],
              ]
        }
        unreadable={unreadable}
      />
      <Figures
        id="server-cost"
        heading={t('administration.server.cost')}
        facts={cost === null ? null : [[t('administration.server.thisMonth'), cost]]}
        unreadable={unreadable}
      />
    </div>
  );
}

/**
 * The server (Story 9.5), for administrators: the installation's jobs, disk, memory and AI spending, as read when the page
 * opens. Anyone else gets the single not-found page; the backend refuses them the same way.
 */
export default async function ServerPage() {
  const [{ language }, token] = await Promise.all([currentPreferences(), currentSessionToken()]);
  const account = await requestAccount(token ?? '');
  if (account.ok && !account.data.administrator) {
    notFound();
  }
  const t = translator(language);
  const server = account.ok ? await readServer(token ?? '') : account;
  if (!server.ok) {
    notFoundFor(server.problem);
  }
  return (
    <>
      <AdministrationHeader current="server" subtitle={t('administration.server.subtitle')} t={t} />
      {server.ok ? (
        <ServerFigures server={server.data} language={language} t={t} />
      ) : (
        <Notice status="danger" language={language} message={errorText(server.problem, language)} dismissible={false} />
      )}
    </>
  );
}
