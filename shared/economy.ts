import { EVENT_KINDS, type Card, type EventKind, type SpecialKind } from './types';
import type { GameConfig } from './config';

/** Which cards carry the eight special keys. Weak events are compensated with more keys. */
export const SPECIAL_PLACEMENT: readonly (readonly [EventKind, SpecialKind])[] = [
  ['stability', 'block'],
  ['stability', 'info'],
  ['boom', 'info'],
  ['recession', 'protection'],
  ['recession', 'freeEntry'],
  ['recession', 'block'],
  ['tax', 'freeEntry'],
  ['collapse', 'protection'],
];

export function applyEvent(base: number, event: EventKind): number {
  switch (event) {
    case 'stability':
      return base;
    case 'boom':
      return base * 2;
    case 'recession':
      return Math.floor(base / 2);
    case 'subsidy':
      return base + 10;
    case 'tax':
      return Math.max(0, base - 10);
    case 'collapse':
      return 0;
  }
}

export function buildDeck(config: Pick<GameConfig, 'eventCounts' | 'specialKeys'>): Card[] {
  const deck: Card[] = EVENT_KINDS.flatMap((event) =>
    Array.from({ length: config.eventCounts[event] }, () => ({ event, special: null })),
  );
  if (!config.specialKeys) return deck;
  for (const [event, special] of SPECIAL_PLACEMENT) {
    // With custom event counts the preferred card may not exist, so fall back to any plain card.
    const card = deck.find((c) => c.event === event && !c.special) ?? deck.find((c) => !c.special);
    if (card) card.special = special;
  }
  return deck;
}
