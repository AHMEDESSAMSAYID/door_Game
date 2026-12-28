import { EVENT_KINDS, type Card, type EventKind, type SpecialKind } from './types';
import type { GameConfig } from './config';

/** Which cards carry the eight special keys. Weak events carry more of them. */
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

/** What a door really returns, in percent of the bid, once its event is known. Negative is a loss. */
export function applyEvent(rate: number, event: EventKind): number {
  switch (event) {
    case 'stability':
      return rate;
    case 'boom':
      return rate * 2;
    case 'recession':
      return 0 - rate;
    case 'subsidy':
      return rate + 10;
    case 'tax':
      return rate - 10;
    case 'collapse':
      return Math.max(-100, 0 - rate * 2);
  }
}

/**
 * Keys gained or lost on a bid. `shares` is the number of tied bids the player answers for:
 * one normally, all of them after a lone Take All. Nobody can lose more than their own bid.
 */
export function gain(bid: number, percent: number, shares = 1): number {
  return Math.max(-bid, Math.trunc((bid * shares * percent) / 100)) + 0;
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
