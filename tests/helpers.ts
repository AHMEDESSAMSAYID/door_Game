import { Game } from '../server/engine';
import { DEFAULT_CONFIG, type GameConfig } from '../shared/config';
import { GameError } from '../shared/errors';
import type { Action, Card, GameView } from '../shared/types';

/** Small deterministic generator (mulberry32) so failures can be reproduced. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Small round numbers keep the rule tests readable. */
const SMALL: Partial<GameConfig> = { startingKeys: 30, entryFee: 1, infoCost: 1, infoStep: 0, bidStep: 1, specialKeys: true, pause: 0 };

/** Players are named a, b, c, …; `a` hosts. Unless given in `config`: 30 keys, bids of any size, fixed information price, special keys on, no pauses. `cards` fixes what is behind doors 1, 2, … */
export class Table {
  now = 1_000_000;
  readonly game: Game;

  constructor(
    count: number,
    config: Partial<GameConfig> = {},
    private readonly cards: Card[] = [],
    seed = 1,
  ) {
    const random = seeded(seed);
    this.game = Game.create('123456', (max) => Math.floor(random() * max));
    for (let i = 0; i < count; i++) {
      const id = String.fromCharCode(97 + i);
      this.game.join(id, `token-${id}`, `لاعب ${id}`, i);
    }
    this.act('a', { type: 'configure', config: { ...structuredClone(DEFAULT_CONFIG), ...SMALL, ...config } });
  }

  get s() {
    return this.game.state;
  }
  p(id: string) {
    return this.s.players.find((p) => p.id === id)!;
  }
  view(id: string): GameView {
    return this.game.viewFor(id, this.now);
  }
  act(id: string, action: Action): void {
    this.game.act(id, action, this.now);
  }
  code(id: string, action: Action): string | null {
    try {
      this.act(id, action);
      return null;
    } catch (error) {
      if (error instanceof GameError) return error.code;
      throw error;
    }
  }
  start(): this {
    this.act('a', { type: 'start' });
    return this.fix();
  }
  /** Places the chosen cards behind the doors. */
  fix(): this {
    this.cards.forEach((card, i) => {
      if (this.s.doors[i]) this.s.doors[i].card = card;
    });
    return this;
  }
  allDone(): this {
    const phase = this.s.phase;
    for (const p of this.s.players) if (this.s.phase === phase) this.act(p.id, { type: 'done' });
    return this;
  }
  /** Ends the discussion for a, b and c, who are the tied players in the negotiation tests. */
  allDoneTied(): this {
    for (const id of ['a', 'b', 'c']) this.act(id, { type: 'done' });
    return this;
  }
  /** Ends the current phase or turn by letting its timer run out. */
  expire(): this {
    this.now = this.s.deadline!;
    this.game.tick(this.now);
    return this;
  }
  get turn(): string {
    return this.s.order[this.s.turnIndex]!;
  }
  /** Takes the current turn for whoever holds it, checking it is who the test expects. */
  play(id: string, action: { type: 'select' | 'switch'; doorId: number; bid: number; free?: boolean } | { type: 'raise'; amount: number } | { type: 'pass' }): string | null {
    if (this.turn !== id) throw new Error(`Expected ${id} to play, but it is ${this.turn}'s turn`);
    const turnId = this.s.turnId;
    if (action.type === 'raise' || action.type === 'pass') return this.code(id, { ...action, turnId });
    return this.code(id, { type: action.type, doorId: action.doorId, bid: action.bid, useFreeEntry: action.free ?? false, turnId });
  }
  /** Goes from the info phase to bidding with the given [door, bid] per player. */
  choose(picks: Record<string, [number, number]>): this {
    if (this.s.phase === 'trade') this.allDone();
    if (this.s.phase === 'info') this.allDone();
    while (this.s.phase === 'selection') {
      const [doorId, bid] = picks[this.turn]!;
      const problem = this.play(this.turn, { type: 'select', doorId, bid });
      if (problem) throw new Error(problem);
    }
    return this;
  }
  passAll(): this {
    while (this.s.phase === 'bidding') this.play(this.turn, { type: 'pass' });
    return this;
  }
  give(id: string, ...kinds: ('block' | 'protection' | 'info' | 'freeEntry')[]): this {
    this.p(id).specials.push(...kinds.map((kind) => ({ kind, earnedRound: 0 })));
    return this;
  }
}

export const card = (event: Card['event'], special: Card['special'] = null): Card => ({ event, special });
