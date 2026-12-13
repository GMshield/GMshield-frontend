import type { Language, Translate } from '@/messages';
import type { ArtifactTypeCount } from '@/server/artifacts';
import type { Paging } from '@/paging';
import type { ListView } from '@/view-cookie';

import { ItemList, type ListRow } from '../ItemList';
import { EmptyState, Tabs } from '../PageHeader';
import { PillLink } from '../PillLink';

export type ArtifactListProps = {
  readonly rows: readonly ListRow[];
  readonly paging: Paging;
  /** The list's own address: its path and, on the campaign's page, the tab's query field. */
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  /** The record type the list is narrowed to (`?type=`); null for every type. */
  readonly type: string | null;
  /** The record types in use in the whole campaign, with their counts. */
  readonly inUse: readonly ArtifactTypeCount[];
  readonly typeName: (key: string) => string;
  readonly view: ListView;
  readonly language: Language;
  readonly t: Translate;
};

/** The address of `path` with the fields of `query`. */
function address(path: string, query: Readonly<Record<string, string>>): string {
  const text = new URLSearchParams(query).toString();
  return text === '' ? path : `${path}?${text}`;
}

/**
 * A campaign's artifacts, newest first, on its page's "Artefatos" tab (Story 5.1) and on "Artefatos" of the profile
 * menu: the type chips ("Todos", then each type in use with its count), the rows and the pages. A type with no artifact
 * says so and leads back to all.
 */
export function ArtifactList({ rows, paging, path, query = {}, type, inUse, typeName, view, language, t }: ArtifactListProps) {
  const all = address(path, query);
  const chips = (
    <Tabs
      variant="chips"
      label={t('artifacts.types')}
      tabs={[
        { key: 'all', href: all, label: t('artifacts.all'), current: type === null },
        ...inUse.map((used) => ({
          key: used.key,
          href: address(path, { ...query, type: used.key }),
          label: `${typeName(used.key)} (${used.count})`,
          current: used.key === type,
        })),
      ]}
    />
  );
  if (paging.total === 0) {
    return (
      <>
        {chips}
        <EmptyState icon="artifacts" text={t('artifacts.emptyType')}>
          <PillLink href={all}>{t('view.clearFilter')}</PillLink>
        </EmptyState>
      </>
    );
  }
  return (
    <ItemList
      label={t('artifacts.list')}
      rows={rows}
      pages={{ paging, path, query: type === null ? query : { ...query, type } }}
      icon="artifacts"
      viewKey="artifacts"
      view={view}
      language={language}
      toolbar={chips}
    />
  );
}
