import type { Translate } from '@/messages';
import type { components } from '@/server/backend/generated/public';

/** A campaign's scope settings as the backend answers them (Story 3.5): switches, version and every tier's materials. */
export type Scope = components['schemas']['Scope'];
export type ScopeMaterial = components['schemas']['ScopeMaterial'];
export type ScopeTier = ScopeMaterial['tier'];

/** The three tiers in the order the backend lists them, each with the switch that turns it on. */
export const SCOPE_TIERS = [
  { tier: 'campaign', key: 'campaignTier' },
  { tier: 'system', key: 'systemTier' },
  { tier: 'other', key: 'otherTier' },
] as const satisfies readonly { readonly tier: ScopeTier; readonly key: keyof Scope }[];

/**
 * The context bar's scope summary (Story 3.6): the tiers that are on, named and joined by " + " ("Campanha + Sistema"),
 * or "Nenhuma fonte" when none is, then whether model knowledge is on ("· conhecimento do modelo desligado"). It says
 * what the switches the backend answered say; it works nothing out.
 */
export function scopeSummary(scope: Pick<Scope, 'campaignTier' | 'systemTier' | 'otherTier' | 'modelKnowledge'>, t: Translate): string {
  return t('shell.scope.summary', {
    tiers: scopeTiers(scope, t),
    model: t(scope.modelKnowledge ? 'shell.scope.modelOn' : 'shell.scope.modelOff'),
  });
}

/**
 * The first part of {@link scopeSummary}: the tiers that are on, named and joined by " + ", or "Nenhuma fonte". Story 3.9:
 * the sentence of a search that found nothing names the scope searched with it (model knowledge has no part in a search).
 */
export function scopeTiers(scope: Pick<Scope, 'campaignTier' | 'systemTier' | 'otherTier'>, t: Translate): string {
  const on = SCOPE_TIERS.filter(({ key }) => scope[key]).map(({ tier }) => t(`shell.scope.${tier}`));
  return on.length === 0 ? t('shell.scope.none') : on.join(' + ');
}

/** A tier as the scope panel shows it: its switch, how many of its materials there are and how many are on. */
export type TierCount = {
  readonly tier: ScopeTier;
  readonly key: (typeof SCOPE_TIERS)[number]['key'];
  readonly enabled: boolean;
  readonly total: number;
  readonly on: number;
};

/** Each tier's switch and its "X of Y on" count, in tier order, from the settings shown (the draft, or what is stored). */
export function tierCounts(scope: Scope): readonly TierCount[] {
  return SCOPE_TIERS.map(({ tier, key }) => {
    const materials = scope.materials.filter((material) => material.tier === tier);
    return { tier, key, enabled: scope[key], total: materials.length, on: materials.filter((material) => material.on).length };
  });
}

/**
 * What the next answer will use, in a sentence or two (the scope panel's summary): the tiers that are on with their
 * counts, joined as the language joins a list ("Campaign (3 of 3 materials) and System (36 of 37 materials)"), then
 * whether model knowledge is on. `nothing` is true when every tier and model knowledge are off: the panel then warns
 * that answers will find nothing. It reads the switches shown; what a tier holds beyond its materials (an artifact shared
 * into the campaign) is the backend's to say, so a tier on with no material on is not "nothing".
 */
export function scopeSentence(scope: Scope, t: Translate, language: string): { readonly text: string; readonly nothing: boolean } {
  const on = tierCounts(scope).filter((count) => count.enabled);
  if (on.length === 0 && !scope.modelKnowledge) {
    return { text: t('campaigns.scope.nothing'), nothing: true };
  }
  const tiers =
    on.length === 0
      ? t('campaigns.scope.sentenceNoTier')
      : t('campaigns.scope.sentenceTiers', {
          tiers: new Intl.ListFormat(language, { style: 'long', type: 'conjunction' }).format(
            on.map((count) => t(count.total === 1 ? 'campaigns.scope.sentenceTierOne' : 'campaigns.scope.sentenceTierOther', { tier: t(`shell.scope.${count.tier}`), on: count.on, total: count.total })),
          ),
        });
  return { text: `${tiers} ${t(scope.modelKnowledge ? 'campaigns.scope.sentenceModelOn' : 'campaigns.scope.sentenceModelOff')}`, nothing: false };
}

/**
 * How many switches a draft has changed from the settings stored: each tier switch, model knowledge, and each material
 * whose state differs ("3 unsaved changes"). Turning a tier's 37 materials off is 37 changes.
 */
export function changesBetween(stored: Scope, draft: Scope): number {
  let changes = SCOPE_TIERS.filter(({ key }) => stored[key] !== draft[key]).length + (stored.modelKnowledge === draft.modelKnowledge ? 0 : 1);
  const storedOn = new Map(stored.materials.map((material) => [material.id, material.on]));
  for (const material of draft.materials) {
    if (storedOn.has(material.id) && storedOn.get(material.id) !== material.on) {
      changes += 1;
    }
  }
  return changes;
}

/** A name as a filter compares it: lower case, without accents, so "bestiario" finds "Bestiário.pdf". */
export function foldedName(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}
