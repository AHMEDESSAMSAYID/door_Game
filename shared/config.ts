import { EVENT_KINDS, type EventKind } from './types';

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 16;

export interface Timers {
  trade: number;
  info: number;
  infoTurn: number;
  selection: number;
  bidding: number;
  negotiation: number;
  decision: number;
  keyVote: number;
  reveal: number;
  results: number;
}

export interface GameConfig {
  rounds: number;
  startingKeys: number;
  entryFee: number;
  infoCost: number;
  /**
   * How much each look raises the price of that door's card. Above zero, players buy
   * information in turns and may sell what they saw. Zero means a fixed price and no sales.
   */
  infoStep: number;
  /** Doors per player. */
  doorRatio: number;
  /** Base value of door 1, door 2, … Repeats when there are more doors than values. */
  doorValues: number[];
  specialKeys: boolean;
  /** Seconds everyone waits between phases, while the result of the last one is announced. */
  pause: number;
  /** How many cards of each event are in the deck. */
  eventCounts: Record<EventKind, number>;
  /** Seconds. `infoTurn`, `selection` and `bidding` are per turn, the rest are per phase. */
  timers: Timers;
}

export const DEFAULT_CONFIG: GameConfig = {
  rounds: 5,
  startingKeys: 30,
  entryFee: 1,
  infoCost: 1,
  infoStep: 2,
  doorRatio: 2 / 3,
  doorValues: [20, 30, 40, 20, 30, 40, 50, 50, 30, 40, 50],
  specialKeys: false,
  pause: 3,
  eventCounts: { stability: 7, boom: 5, recession: 6, subsidy: 3, tax: 2, collapse: 1 },
  timers: {
    trade: 60,
    info: 60,
    infoTurn: 20,
    selection: 30,
    bidding: 25,
    negotiation: 90,
    decision: 30,
    keyVote: 30,
    reveal: 16,
    results: 30,
  },
};

export const LIMITS = {
  rounds: [1, 10],
  startingKeys: [5, 200],
  entryFee: [1, 5],
  infoCost: [0, 5],
  infoStep: [0, 5],
  doorRatio: [0.25, 1],
  doorValue: [0, 500],
  eventCount: [0, 40],
  timer: [5, 600],
  pause: [0, 5],
} as const;

export const TIMER_KEYS = Object.keys(DEFAULT_CONFIG.timers) as (keyof Timers)[];

export function doorCount(players: number, ratio: number): number {
  return Math.max(1, Math.ceil(players * ratio - 1e-9));
}

export function deckSize(config: GameConfig): number {
  return EVENT_KINDS.reduce((sum, kind) => sum + config.eventCounts[kind], 0);
}

/** Problems that stop a game from starting; keys of ERROR_TEXT. */
export function configProblem(config: GameConfig, players: number): 'CONFIG_KEYS' | 'CONFIG_DECK' | null {
  // Everyone must be able to pay the entry fee every round, whatever they bid.
  if (config.startingKeys < config.rounds * config.entryFee) return 'CONFIG_KEYS';
  if (deckSize(config) < doorCount(players, config.doorRatio)) return 'CONFIG_DECK';
  return null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Builds a clean config from untrusted input, or returns null if any field is invalid. */
export function parseConfig(input: unknown): GameConfig | null {
  if (!isRecord(input) || !isRecord(input.eventCounts) || !isRecord(input.timers)) return null;
  let ok = true;
  const num = (v: unknown, [min, max]: readonly [number, number], integer = true): number => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) {
      ok = false;
      return min;
    }
    return v;
  };
  const { eventCounts, timers, doorValues } = input;
  if (!Array.isArray(doorValues) || doorValues.length < 1 || doorValues.length > MAX_PLAYERS) return null;
  if (typeof input.specialKeys !== 'boolean') return null;
  const config: GameConfig = {
    rounds: num(input.rounds, LIMITS.rounds),
    startingKeys: num(input.startingKeys, LIMITS.startingKeys),
    entryFee: num(input.entryFee, LIMITS.entryFee),
    infoCost: num(input.infoCost, LIMITS.infoCost),
    infoStep: num(input.infoStep, LIMITS.infoStep),
    doorRatio: num(input.doorRatio, LIMITS.doorRatio, false),
    doorValues: doorValues.map((v) => num(v, LIMITS.doorValue)),
    specialKeys: input.specialKeys,
    pause: num(input.pause, LIMITS.pause),
    eventCounts: Object.fromEntries(
      EVENT_KINDS.map((k) => [k, num(eventCounts[k], LIMITS.eventCount)]),
    ) as GameConfig['eventCounts'],
    timers: Object.fromEntries(TIMER_KEYS.map((k) => [k, num(timers[k], LIMITS.timer)])) as unknown as Timers,
  };
  return ok ? config : null;
}
