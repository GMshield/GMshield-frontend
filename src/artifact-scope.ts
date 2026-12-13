/** Where an artifact is valid (public contract 1.99.0): its campaign alone, or its whole game system. */
export type ArtifactScope = 'campaign' | 'system';

/** The scope a value names; anything else, an older backend's absent one too, is the campaign's. */
export function artifactScopeOf(value: unknown): ArtifactScope {
  return value === 'system' ? 'system' : 'campaign';
}
