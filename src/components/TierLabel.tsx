import { MODEL_TIER, OWN_TIER, type LabelTier } from '@/client/conversation';
import type { Translate } from '@/messages';

import styles from './TierLabel.module.css';

/** What a reader hears between a tier's word and the text after it (visually hidden). */
export const TIER_SEPARATOR = ': ';

/**
 * The word of a tier, as the scope names it ("Campanha", "Sistema", "Outros"); from Story 3.8 the model's own knowledge
 * reads as its scope switch does ("Conhecimento do modelo"); from Story 7.2 an entry the GM wrote reads "Personalizado"
 * (`shell.scope.custom`); from contract 1.98.0 a part that holds what this conversation
 * holds (what the GM said, or a draft written in it) reads "Desta conversa".
 */
export function tierWord(tier: LabelTier, t: Translate): string {
  if (tier === OWN_TIER) {
    return t('conversation.ownPart');
  }
  return tier === MODEL_TIER ? t('campaigns.scope.modelKnowledge') : t(`shell.scope.${tier}`);
}

/**
 * What a reader hears for a tier's pill, in place of its word and the separator: null for a tier of the scope (the word,
 * then ": "); for the model's own knowledge (Story 3.8) the whole sentence "Do conhecimento do modelo, sem fonte.", which
 * also closes that part of an answer as a muted line; for what this conversation holds (contract 1.98.0) the sentence
 * "Desta conversa, não vem das fontes.", heard alone: the pill shown already says it.
 */
export function tierSpoken(tier: LabelTier, t: Translate): string | null {
  if (tier === OWN_TIER) {
    return t('conversation.ownSource');
  }
  return tier === MODEL_TIER ? t('conversation.modelSource') : null;
}

/**
 * The tier a version of an answer or a source reference comes from (Story 3.7), as the backend labelled it: an outlined
 * pill with the tier's word, then a visually hidden ": " so a reader never runs the word into what follows. It is not
 * focusable and has no role of its own, so a reader reads its word where it stands. The model's own knowledge (Story
 * 3.8) is heard as its sentence (`tierSpoken`) instead of the word shown. From Story 7.2 it also reads `custom`
 * ("Personalizado"), an entry the GM wrote (`CUSTOM_TIER`).
 */
export function TierLabel({ tier, t, className }: { readonly tier: LabelTier; readonly t: Translate; readonly className?: string }) {
  const spoken = tierSpoken(tier, t);
  return (
    <>
      <span className={className === undefined ? styles.pill : `${styles.pill} ${className}`} data-tier={tier} aria-hidden={spoken === null ? undefined : true}>
        {tierWord(tier, t)}
      </span>
      <span className={styles.separator}>{spoken === null ? TIER_SEPARATOR : `${spoken} `}</span>
    </>
  );
}
