import { applyEvent, buildDeck, gain } from '../shared/economy';
import { configProblem, DEFAULT_CONFIG, doorCount, MAX_PLAYERS, MIN_PLAYERS, parseConfig, type GameConfig } from '../shared/config';
import { GameError, type ErrorCode } from '../shared/errors';
import {
  SPECIAL_KINDS,
  type Action,
  type BidEntry,
  type Card,
  type ChatMessage,
  type Decision,
  type DoorResult,
  type GameView,
  type InfoOffer,
  type LogEntry,
  type Outcome,
  type Phase,
  type PublicBlock,
  type RoundRecord,
  type RoundSpend,
  type SpecialKind,
  type Trade,
  type TradeSide,
} from '../shared/types';

/** Returns an integer in [0, max). */
export type RandomInt = (max: number) => number;

/** A disconnected or idle player's turn lasts at most this long. */
export const ABSENT_TURN_MS = 10_000;
/** The host role moves on when the host has been away this long. */
export const HOST_GRACE_MS = 20_000;
/** After this many timed-out turns in a row a player counts as idle. */
const IDLE_AFTER = 2;
const MAX_PENDING_TRADES = 3;
const MAX_TRADE_SPECIALS = 4;
const MAX_INFO_PRICE = 1000;

interface OwnedSpecial {
  kind: SpecialKind;
  /** Usable from the round after this one. */
  earnedRound: number;
}

interface Player {
  id: string;
  token: string;
  name: string;
  avatar: number;
  connected: boolean;
  left: boolean;
  /** Includes keys held in escrow for the current bid. */
  keys: number;
  score: number;
  specials: OwnedSpecial[];
  doorId: number | null;
  bid: number;
  done: boolean;
  autoPass: boolean;
  idleTurns: number;
  paidInspectionUsed: boolean;
  spend: RoundSpend;
}

interface Door {
  id: number;
  value: number;
  card: Card;
  /** Looks taken from the market this round; each one raises the price. */
  views: number;
}

interface Group {
  doorId: number;
  playerIds: string[];
  messages: ChatMessage[];
  decisions: Record<string, Decision>;
  outcome: Outcome | null;
  votes: Record<string, string>;
}

/** Plain JSON so a room can be saved and restored. */
export interface GameState {
  code: string;
  phase: Phase;
  round: number;
  config: GameConfig;
  hostId: string;
  hostGoneAt: number | null;
  players: Player[];
  doors: Door[];
  blocks: PublicBlock[];
  order: string[];
  turnIndex: number;
  turnId: number;
  turnStartedAt: number;
  /** When the current phase opens for play. */
  opensAt: number;
  passCount: number;
  deadline: number | null;
  phaseMs: number | null;
  /** Remaining milliseconds while nobody is connected. */
  pausedMs: number | null;
  trades: Trade[];
  infoOffers: InfoOffer[];
  groups: Group[];
  log: LogEntry[];
  bidLog: BidEntry[];
  history: RoundRecord[];
  nextId: number;
}

const emptySpend = (): RoundSpend => ({ info: 0, entry: 0, bid: 0, gain: 0, tradeNet: 0, inspected: [], keysAfter: 0 });

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

function fail(code: ErrorCode): never {
  throw new GameError(code);
}

export function cleanName(input: unknown): string {
  if (typeof input !== 'string') fail('BAD_NAME');
  // Control, direction-override and zero-width characters could disguise a name.
  const name = input.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
  if (name.length < 1 || [...name].length > 16) fail('BAD_NAME');
  return name;
}

export class Game {
  constructor(
    readonly state: GameState,
    private readonly random: RandomInt,
  ) {}

  static create(code: string, random: RandomInt): Game {
    return new Game(
      {
        code,
        phase: 'lobby',
        round: 0,
        config: structuredClone(DEFAULT_CONFIG),
        hostId: '',
        hostGoneAt: null,
        players: [],
        doors: [],
        blocks: [],
        order: [],
        turnIndex: 0,
        turnId: 0,
        turnStartedAt: 0,
        opensAt: 0,
        passCount: 0,
        deadline: null,
        phaseMs: null,
        pausedMs: null,
        trades: [],
        infoOffers: [],
        groups: [],
        log: [],
        bidLog: [],
        history: [],
        nextId: 1,
      },
      random,
    );
  }

  // ───────────── Membership ─────────────

  join(id: string, token: string, nameInput: unknown, avatarInput: unknown): void {
    const s = this.state;
    if (s.phase !== 'lobby') fail('ALREADY_STARTED');
    if (s.players.length >= MAX_PLAYERS) fail('ROOM_FULL');
    const name = cleanName(nameInput);
    if (!isInt(avatarInput) || avatarInput < 0 || avatarInput > 15) fail('BAD_REQUEST');
    if (s.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail('NAME_TAKEN');
    s.players.push({
      id,
      token,
      name,
      avatar: avatarInput,
      connected: true,
      left: false,
      keys: 0,
      score: 0,
      specials: [],
      doorId: null,
      bid: 0,
      done: false,
      autoPass: false,
      idleTurns: 0,
      paidInspectionUsed: false,
      spend: emptySpend(),
    });
    if (!s.hostId) s.hostId = id;
  }

  setConnected(playerId: string, connected: boolean, now: number): void {
    const s = this.state;
    const p = this.player(playerId);
    if (p.connected === connected) return;
    p.connected = connected;
    if (connected) p.left = false;

    if (playerId === s.hostId) s.hostGoneAt = connected ? null : now;

    if (!connected && !s.players.some((x) => x.connected)) {
      if (s.deadline !== null) s.pausedMs = Math.max(0, s.deadline - now);
      s.deadline = null;
      return;
    }
    if (connected && s.pausedMs !== null) {
      // Give the first person back a full turn or phase rather than the last second of it.
      s.pausedMs = null;
      s.turnStartedAt = now;
      s.deadline = s.phaseMs === null ? null : now + s.phaseMs;
      return;
    }
    if (this.isTurnPhase() && s.order[s.turnIndex] === playerId && s.deadline !== null) {
      const full = s.turnStartedAt + this.turnMs();
      s.deadline = connected ? Math.max(s.deadline, full) : Math.min(s.deadline, now + ABSENT_TURN_MS);
    }
    if (!connected) this.maybeFinishEarly(now);
  }

  /** After a server restart nobody is connected: stop the clock until someone returns. */
  suspend(now: number): void {
    const s = this.state;
    for (const p of s.players) p.connected = false;
    if (s.deadline !== null) s.pausedMs = Math.max(0, s.deadline - now);
    s.deadline = null;
    s.hostGoneAt ??= now;
  }

  /** The player chose to leave. In the lobby they are removed; mid-game their seat is auto-played. */
  leave(playerId: string, now: number): void {
    const s = this.state;
    const p = this.player(playerId);
    if (s.phase === 'lobby') {
      s.players = s.players.filter((x) => x.id !== playerId);
      if (s.hostId === playerId) this.migrateHost(now);
      return;
    }
    p.left = true;
    this.setConnected(playerId, false, now);
    if (s.hostId === playerId) this.migrateHost(now);
  }

  private migrateHost(now: number): void {
    const s = this.state;
    const next = s.players.find((p) => p.connected && p.id !== s.hostId);
    if (next) {
      s.hostId = next.id;
      s.hostGoneAt = null;
    } else if (!s.players.some((p) => p.id === s.hostId)) {
      s.hostId = s.players[0]?.id ?? '';
      s.hostGoneAt = s.hostId ? now : null;
    }
  }

  // ───────────── Actions ─────────────

  act(playerId: string, a: Action, now: number): void {
    const p = this.player(playerId);
    if (now < this.state.opensAt) fail('PAUSED');
    switch (a.type) {
      case 'configure':
        return this.configure(p, a.config);
      case 'kick':
        return this.kick(p, a.playerId, now);
      case 'start':
        return this.start(p, now);
      case 'rematch':
        return this.rematch(p);
      case 'done':
        return this.done(p, now);
      case 'inspect':
        return this.inspect(p, a.doorId, a.useKey === true, now);
      case 'block':
        return this.block(p, a.targetId, a.doorId);
      case 'protect':
        return this.protect(p, a.blockId);
      case 'select':
        this.requireTurn(p, 'selection', a.turnId);
        this.enter(p, a.doorId, a.bid, a.useFreeEntry === true, 'enter', false);
        return this.endTurn(p, false, now);
      case 'switch':
        this.requireTurn(p, 'bidding', a.turnId);
        this.switchDoor(p, a.doorId, a.bid, a.useFreeEntry === true);
        return this.endTurn(p, false, now);
      case 'raise':
        this.requireTurn(p, 'bidding', a.turnId);
        this.raise(p, a.amount);
        return this.endTurn(p, false, now);
      case 'pass':
        this.requireTurn(p, 'bidding', a.turnId);
        this.logBid(p, 'pass', false);
        return this.endTurn(p, true, now);
      case 'autoPass':
        return this.setAutoPass(p, a.on === true, now);
      case 'offerTrade':
        return this.offerTrade(p, a.to, a.give, a.want);
      case 'answerTrade':
        return this.answerTrade(p, a.tradeId, a.accept === true);
      case 'cancelTrade':
        return this.cancelTrade(p, a.tradeId);
      case 'offerInfo':
        return this.offerInfo(p, a.to, a.doorId, a.price);
      case 'answerInfo':
        return this.answerInfo(p, a.offerId, a.accept === true);
      case 'cancelInfo':
        return this.cancelInfo(p, a.offerId);
      case 'chat':
        return this.chat(p, a.text);
      case 'decide':
        return this.decide(p, a.decision, now);
      case 'voteKey':
        return this.voteKey(p, a.playerId, now);
      default:
        fail('BAD_REQUEST');
    }
  }

  private requireHost(p: Player): void {
    if (p.id !== this.state.hostId) fail('HOST_ONLY');
  }

  private requirePhase(...phases: Phase[]): void {
    if (!phases.includes(this.state.phase)) fail('WRONG_PHASE');
  }

  private requireTurn(p: Player, phase: Phase, turnId: number): void {
    this.requirePhase(phase);
    if (this.state.order[this.state.turnIndex] !== p.id) fail('NOT_YOUR_TURN');
    if (turnId !== this.state.turnId) fail('STALE_TURN');
  }

  private configure(p: Player, input: unknown): void {
    this.requirePhase('lobby');
    this.requireHost(p);
    this.state.config = parseConfig(input) ?? fail('BAD_CONFIG');
  }

  private kick(p: Player, targetId: string, now: number): void {
    this.requirePhase('lobby');
    this.requireHost(p);
    if (targetId === p.id || !this.state.players.some((x) => x.id === targetId)) fail('BAD_TARGET');
    this.leave(targetId, now);
  }

  private start(p: Player, now: number): void {
    const s = this.state;
    this.requirePhase('lobby');
    this.requireHost(p);
    if (s.players.length < MIN_PLAYERS) fail('NEED_PLAYERS');
    const problem = configProblem(s.config, s.players.length);
    if (problem) fail(problem);
    for (const x of s.players) x.keys = x.score = s.config.startingKeys;
    this.startRound(now);
  }

  private rematch(p: Player): void {
    const s = this.state;
    this.requirePhase('finished');
    this.requireHost(p);
    s.players = s.players.filter((x) => x.connected);
    for (const x of s.players) {
      Object.assign(x, { keys: 0, score: 0, specials: [], doorId: null, bid: 0, done: false, autoPass: false, idleTurns: 0 });
      x.paidInspectionUsed = false;
      x.spend = emptySpend();
    }
    Object.assign(s, { phase: 'lobby', round: 0, doors: [], blocks: [], order: [], trades: [], infoOffers: [], groups: [], log: [], bidLog: [], history: [] });
    s.deadline = null;
    s.phaseMs = null;
  }

  // ───────────── Rounds and phases ─────────────

  private startRound(now: number): void {
    const s = this.state;
    s.round += 1;
    const deck = buildDeck(s.config);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = this.random(i + 1);
      [deck[i], deck[j]] = [deck[j]!, deck[i]!];
    }
    const values = s.config.doorValues;
    s.doors = Array.from({ length: doorCount(s.players.length, s.config.doorRatio) }, (_, i) => ({
      id: i + 1,
      value: values[i % values.length]!,
      card: deck[i]!,
      views: 0,
    }));
    const first = (s.round - 1) % s.players.length;
    s.order = [...s.players.slice(first), ...s.players.slice(0, first)].map((p) => p.id);
    s.blocks = [];
    s.infoOffers = [];
    s.groups = [];
    s.log = [];
    s.bidLog = [];
    for (const p of s.players) {
      p.doorId = null;
      p.bid = 0;
      p.autoPass = false;
      p.paidInspectionUsed = false;
      p.spend = emptySpend();
    }
    // Trading needs at least one special key in circulation.
    if (s.players.some((p) => p.specials.length > 0)) this.enterPhase('trade', now);
    else this.enterPhase('info', now);
  }

  private enterPhase(phase: Phase, now: number): void {
    const s = this.state;
    s.phase = phase;
    s.opensAt = now + (['lobby', 'results', 'finished'].includes(phase) ? 0 : s.config.pause * 1000);
    for (const p of s.players) p.done = false;
    for (const t of s.trades) if (t.status === 'pending') t.status = 'cancelled';
    if (this.isTurnPhase()) {
      s.passCount = 0;
      this.beginTurn(0, now);
      return;
    }
    if (phase === 'negotiation' || phase === 'reveal') {
      for (const o of s.infoOffers) if (o.status === 'pending') o.status = 'cancelled';
    }
    const seconds = phase === 'lobby' || phase === 'finished' ? null : s.config.timers[phase];
    s.phaseMs = seconds === null ? null : seconds * 1000;
    s.deadline = s.phaseMs === null ? null : s.opensAt + s.phaseMs;
  }

  private isTurnPhase(): boolean {
    const { phase, config } = this.state;
    return phase === 'selection' || phase === 'bidding' || (phase === 'info' && config.infoStep > 0);
  }

  private turnMs(): number {
    const { phase, config } = this.state;
    return config.timers[phase === 'info' ? 'infoTurn' : phase === 'selection' ? 'selection' : 'bidding'] * 1000;
  }

  private beginTurn(index: number, now: number): void {
    const s = this.state;
    s.turnIndex = index;
    s.turnId += 1;
    s.turnStartedAt = Math.max(now, s.opensAt);
    const p = this.player(s.order[index]!);
    if (p.left) return this.timeoutTurn(p, now);
    if (s.phase === 'bidding' && p.autoPass) {
      this.logBid(p, 'pass', true);
      return this.endTurn(p, true, now, true);
    }
    const absent = !p.connected || p.idleTurns >= IDLE_AFTER;
    s.phaseMs = absent ? Math.min(ABSENT_TURN_MS, this.turnMs()) : this.turnMs();
    s.deadline = s.turnStartedAt + s.phaseMs;
  }

  private endTurn(p: Player, passed: boolean, now: number, automatic = false): void {
    const s = this.state;
    if (!automatic) p.idleTurns = 0;
    if (s.phase !== 'bidding') {
      if (s.turnIndex + 1 < s.order.length) this.beginTurn(s.turnIndex + 1, now);
      else this.enterPhase(s.phase === 'info' ? 'selection' : 'bidding', now);
      return;
    }
    s.passCount = passed ? s.passCount + 1 : 0;
    if (s.passCount >= s.order.length) this.closeBidding(now);
    else this.beginTurn((s.turnIndex + 1) % s.order.length, now);
  }

  private timeoutTurn(p: Player, now: number): void {
    p.idleTurns += 1;
    if (this.state.phase === 'info') {
      this.endTurn(p, false, now, true);
    } else if (this.state.phase === 'selection') {
      this.autoSelect(p);
      this.endTurn(p, false, now, true);
    } else {
      this.logBid(p, 'pass', true);
      this.endTurn(p, true, now, true);
    }
  }

  /** Everyone must stand at a door: pick one of the least crowded, with a zero bid. */
  private autoSelect(p: Player): void {
    const s = this.state;
    const open = s.doors.filter((d) => !this.isBlocked(p.id, d.id));
    const crowd = (id: number) => s.players.filter((x) => x.doorId === id).length;
    const least = Math.min(...open.map((d) => crowd(d.id)));
    const choices = open.filter((d) => crowd(d.id) === least);
    this.enter(p, choices[this.random(choices.length)]!.id, 0, false, 'enter', true);
  }

  private done(p: Player, now: number): void {
    this.requirePhase('trade', 'info', 'negotiation', 'reveal', 'results');
    if (this.state.phase === 'negotiation' && !this.groupOf(p.id)) fail('NOT_IN_GROUP');
    if (this.isTurnPhase()) {
      this.requireInfoTurn(p);
      return this.endTurn(p, false, now);
    }
    p.done = true;
    this.maybeFinishEarly(now);
  }

  /** Ends an untimed-turn phase once everybody it is waiting for has finished. */
  private maybeFinishEarly(now: number): void {
    const s = this.state;
    if (this.isTurnPhase() || !['trade', 'info', 'negotiation', 'reveal', 'results'].includes(s.phase)) return;
    let waiting = s.players.filter((p) => p.connected);
    if (s.phase === 'negotiation') waiting = waiting.filter((p) => this.groupOf(p.id));
    // With nobody to wait for, let the timer run so absent players keep their chance to return.
    if (waiting.length > 0 && waiting.every((p) => p.done)) this.advance(now);
  }

  private advance(now: number): void {
    const s = this.state;
    switch (s.phase) {
      case 'trade':
        return this.enterPhase('info', now);
      case 'info':
        return this.enterPhase('selection', now);
      case 'negotiation':
        return this.enterPhase('decision', now);
      case 'decision':
        return this.closeDecisions(now);
      case 'keyVote':
        return this.settleRound(now);
      case 'reveal':
        return this.enterPhase('results', now);
      case 'results':
        if (s.round < s.config.rounds) return this.startRound(now);
        return this.enterPhase('finished', now);
    }
  }

  /** Applies every timeout that is due. Returns true if anything changed. */
  tick(now: number): boolean {
    const s = this.state;
    let changed = false;
    if (s.hostGoneAt !== null && now >= s.hostGoneAt + HOST_GRACE_MS && s.players.some((p) => p.connected)) {
      this.migrateHost(now);
      changed = true;
    }
    if (s.deadline !== null && now >= s.deadline) {
      changed = true;
      if (this.isTurnPhase()) this.timeoutTurn(this.player(s.order[s.turnIndex]!), now);
      else this.advance(now);
    }
    return changed;
  }

  /** When tick() next has something to do, or null. */
  nextWake(): number | null {
    const s = this.state;
    const times = [s.deadline];
    if (s.hostGoneAt !== null && s.players.some((p) => p.connected)) times.push(s.hostGoneAt + HOST_GRACE_MS);
    const due = times.filter((t) => t !== null);
    return due.length ? Math.min(...due) : null;
  }

  // ───────────── Keys ─────────────

  /** Keys set aside so the player can always pay the entry fee in every round still to be entered. */
  private reserve(p: Player): number {
    const { rounds, entryFee } = this.state.config;
    const roundsLeft = rounds - this.state.round + (p.doorId === null ? 1 : 0);
    return roundsLeft * entryFee;
  }

  /** Bids are held in escrow only until bidding closes; after that they are paid or refunded. */
  private escrow(p: Player): number {
    return this.isTurnPhase() ? p.bid : 0;
  }

  private spendable(p: Player): number {
    return Math.max(0, p.keys - this.escrow(p) - this.reserve(p));
  }

  private hasSpecial(p: Player, kind: SpecialKind): boolean {
    return p.specials.some((k) => k.kind === kind && k.earnedRound < this.state.round);
  }

  private consumeSpecial(p: Player, kind: SpecialKind): void {
    const i = p.specials.findIndex((k) => k.kind === kind && k.earnedRound < this.state.round);
    if (i < 0) fail('NO_SPECIAL');
    p.specials.splice(i, 1);
  }

  // ───────────── Phase 1: information, block, protection ─────────────

  private requireInfoTurn(p: Player): void {
    if (this.state.order[this.state.turnIndex] !== p.id) fail('NOT_YOUR_TURN');
  }

  /** The price of the next look at a card. Demand raises it. */
  private infoPrice(door: Door): number {
    const { infoCost, infoStep } = this.state.config;
    return infoCost + infoStep * door.views;
  }

  private inspect(p: Player, doorId: number, useKey: boolean, now: number): void {
    this.requirePhase('info');
    const door = this.door(doorId);
    if (this.isTurnPhase()) this.requireInfoTurn(p);
    if (p.spend.inspected.includes(doorId)) fail('ALREADY_INSPECTED');
    if (useKey) {
      this.consumeSpecial(p, 'info');
    } else {
      const cost = this.infoPrice(door);
      if (p.paidInspectionUsed) fail('INSPECTION_USED');
      if (this.spendable(p) < cost) fail('NOT_ENOUGH_KEYS');
      p.keys -= cost;
      p.spend.info += cost;
      p.paidInspectionUsed = true;
    }
    p.spend.inspected.push(doorId);
    door.views += 1;
    // Keep the turn open for anyone who still holds a key that belongs to this phase.
    if (this.isTurnPhase() && p.paidInspectionUsed && !this.hasSpecial(p, 'info') && !this.hasSpecial(p, 'block')) {
      this.endTurn(p, false, now);
    }
  }

  // ───────────── Selling information ─────────────

  private requireInfoMarket(): void {
    this.requirePhase('info', 'selection', 'bidding');
    if (this.state.config.infoStep === 0) fail('WRONG_PHASE');
  }

  /** The buyer may already know the card. The seller is not told, so nothing leaks. */
  private offerInfo(p: Player, to: string, doorId: number, price: number): void {
    const s = this.state;
    this.requireInfoMarket();
    if (to === p.id || !s.players.some((x) => x.id === to)) fail('BAD_TARGET');
    this.door(doorId);
    if (!p.spend.inspected.includes(doorId)) fail('NOT_SEEN');
    if (!isInt(price) || price < 0 || price > MAX_INFO_PRICE) fail('BAD_REQUEST');
    if (s.infoOffers.filter((o) => o.from === p.id && o.status === 'pending').length >= MAX_PENDING_TRADES) fail('TOO_MANY_TRADES');
    s.infoOffers.push({ id: s.nextId++, from: p.id, to, doorId, price, status: 'pending' });
  }

  private answerInfo(p: Player, offerId: number, accept: boolean): void {
    this.requireInfoMarket();
    const o = this.state.infoOffers.find((x) => x.id === offerId && x.to === p.id && x.status === 'pending');
    if (!o) fail('TRADE_GONE');
    if (!accept) {
      o.status = 'declined';
      return;
    }
    if (p.spend.inspected.includes(o.doorId)) fail('ALREADY_INSPECTED');
    if (this.spendable(p) < o.price) fail('NOT_ENOUGH_KEYS');
    this.transfer(p, this.player(o.from), { specials: [], keys: o.price });
    p.spend.inspected.push(o.doorId);
    o.status = 'accepted';
  }

  private cancelInfo(p: Player, offerId: number): void {
    const o = this.state.infoOffers.find((x) => x.id === offerId && x.from === p.id && x.status === 'pending');
    if (!o) fail('TRADE_GONE');
    o.status = 'cancelled';
  }

  private isBlocked(playerId: string, doorId: number): boolean {
    return this.state.blocks.some((b) => b.target === playerId && b.doorId === doorId && !b.cancelled);
  }

  private block(p: Player, targetId: string, doorId: number): void {
    const s = this.state;
    this.requirePhase('info');
    this.door(doorId);
    if (targetId === p.id || !s.players.some((x) => x.id === targetId)) fail('BAD_TARGET');
    if (!this.hasSpecial(p, 'block')) fail('NO_SPECIAL');
    if (this.isBlocked(targetId, doorId)) fail('ALREADY_BLOCKED');
    if (s.doors.filter((d) => !this.isBlocked(targetId, d.id)).length <= 1) fail('BLOCK_LAST_DOOR');
    this.consumeSpecial(p, 'block');
    s.blocks.push({ id: s.nextId++, by: p.id, target: targetId, doorId, cancelled: false });
    s.log.push({ id: s.nextId++, kind: 'block', by: p.id, target: targetId, doorId });
  }

  private protect(p: Player, blockId: number): void {
    const s = this.state;
    this.requirePhase('info', 'selection', 'bidding');
    const block = s.blocks.find((b) => b.id === blockId && b.target === p.id && !b.cancelled);
    if (!block) fail('NO_BLOCK');
    this.consumeSpecial(p, 'protection');
    block.cancelled = true;
    s.log.push({ id: s.nextId++, kind: 'protect', by: p.id, doorId: block.doorId });
  }

  // ───────────── Phases 2 and 3: doors and bids ─────────────

  private topBid(doorId: number): number {
    return Math.max(-1, ...this.state.players.filter((p) => p.doorId === doorId).map((p) => p.bid));
  }

  private logBid(p: Player, kind: BidEntry['kind'], auto: boolean): void {
    const entry: BidEntry = { playerId: p.id, kind, doorId: p.doorId!, amount: p.bid, auto };
    this.state.bidLog.push(entry);
    this.state.log.push({ id: this.state.nextId++, kind: 'bid', entry });
  }

  /** Validates everything before changing anything. Any previous bid is refunded. */
  private enter(p: Player, doorId: number, bid: number, useFreeEntry: boolean, kind: 'enter' | 'switch', auto: boolean): void {
    const { config, round } = this.state;
    this.door(doorId);
    if (this.isBlocked(p.id, doorId)) fail('DOOR_BLOCKED');
    if (!isInt(bid) || bid < 0) fail('BAD_REQUEST');
    if (bid % config.bidStep !== 0) fail('BID_STEP');
    if (useFreeEntry && !this.hasSpecial(p, 'freeEntry')) fail('NO_SPECIAL');
    const fee = useFreeEntry ? 0 : config.entryFee;
    if (p.keys - fee - bid < (config.rounds - round) * config.entryFee) fail('NOT_ENOUGH_KEYS');
    if (useFreeEntry) {
      this.consumeSpecial(p, 'freeEntry');
      this.state.log.push({ id: this.state.nextId++, kind: 'freeEntry', by: p.id });
    }
    p.keys -= fee;
    p.spend.entry += fee;
    p.doorId = doorId;
    this.setBid(p, bid);
    this.logBid(p, kind, auto);
  }

  private switchDoor(p: Player, doorId: number, bid: number, useFreeEntry: boolean): void {
    if (doorId === p.doorId) fail('SAME_DOOR');
    if (p.bid >= this.topBid(p.doorId!)) fail('LEADER_LOCKED');
    this.enter(p, doorId, bid, useFreeEntry, 'switch', false);
  }

  private raise(p: Player, amount: number): void {
    if (!isInt(amount)) fail('BAD_REQUEST');
    if (amount <= p.bid) fail('BID_TOO_LOW');
    if (amount % this.state.config.bidStep !== 0) fail('BID_STEP');
    if (amount - p.bid > this.spendable(p)) fail('NOT_ENOUGH_KEYS');
    this.setBid(p, amount);
    this.logBid(p, 'raise', false);
  }

  /** Sets a bid and wakes up auto-passing leaders who were just matched or outbid. */
  private setBid(p: Player, bid: number): void {
    const rivals = this.state.players.filter((x) => x.id !== p.id && x.doorId === p.doorId);
    const lead = Math.max(-1, ...rivals.map((x) => x.bid));
    p.bid = bid;
    if (bid >= lead) for (const x of rivals) if (x.bid === lead) x.autoPass = false;
  }

  private setAutoPass(p: Player, on: boolean, now: number): void {
    const s = this.state;
    this.requirePhase('bidding');
    p.autoPass = on;
    if (on && s.order[s.turnIndex] === p.id) {
      this.logBid(p, 'pass', false);
      this.endTurn(p, true, now);
    }
  }

  /** Highest bidders at a door. A zero bid puts nothing in, so it leads nothing. */
  private leaders(doorId: number): Player[] {
    const top = this.topBid(doorId);
    return this.state.players.filter((p) => p.doorId === doorId && p.bid === top && top > 0);
  }

  private closeBidding(now: number): void {
    const s = this.state;
    for (const door of s.doors) {
      const winners = this.leaders(door.id);
      for (const p of winners) {
        p.keys -= p.bid;
        p.spend.bid = p.bid;
      }
      if (winners.length > 1) {
        s.groups.push({ doorId: door.id, playerIds: winners.map((p) => p.id), messages: [], decisions: {}, outcome: null, votes: {} });
      }
    }
    if (s.groups.length > 0) this.enterPhase('negotiation', now);
    else this.settleRound(now);
  }

  // ───────────── Trading ─────────────

  private parseSide(side: unknown): TradeSide {
    const v = side as Partial<TradeSide> | null;
    if (typeof v !== 'object' || v === null || !Array.isArray(v.specials) || !isInt(v.keys) || v.keys < 0) fail('BAD_REQUEST');
    if (v.specials.length > MAX_TRADE_SPECIALS || !v.specials.every((k) => SPECIAL_KINDS.includes(k))) fail('BAD_REQUEST');
    return { specials: [...v.specials], keys: v.keys };
  }

  private canGive(p: Player, side: TradeSide): ErrorCode | null {
    for (const kind of SPECIAL_KINDS) {
      const needed = side.specials.filter((k) => k === kind).length;
      if (p.specials.filter((k) => k.kind === kind).length < needed) return 'NO_SPECIAL';
    }
    return this.spendable(p) < side.keys ? 'NOT_ENOUGH_KEYS' : null;
  }

  private offerTrade(p: Player, to: string, giveInput: unknown, wantInput: unknown): void {
    const s = this.state;
    this.requirePhase('trade', 'negotiation');
    if (to === p.id || !s.players.some((x) => x.id === to)) fail('BAD_TARGET');
    const give = this.parseSide(giveInput);
    const want = this.parseSide(wantInput);
    if (give.specials.length + want.specials.length === 0) fail('BAD_TRADE');
    const problem = this.canGive(p, give);
    if (problem) fail(problem);
    if (s.trades.filter((t) => t.from === p.id && t.status === 'pending').length >= MAX_PENDING_TRADES) fail('TOO_MANY_TRADES');
    // Whether the other side holds what is asked for stays secret, so it is not checked here.
    s.trades.push({ id: s.nextId++, from: p.id, to, give, want, status: 'pending', round: s.round });
  }

  private answerTrade(p: Player, tradeId: number, accept: boolean): void {
    this.requirePhase('trade', 'negotiation');
    const t = this.state.trades.find((x) => x.id === tradeId && x.to === p.id && x.status === 'pending');
    if (!t) fail('TRADE_GONE');
    if (!accept) {
      t.status = 'declined';
      return;
    }
    const problem = this.canGive(p, t.want);
    if (problem) fail(problem);
    const from = this.player(t.from);
    if (this.canGive(from, t.give)) {
      t.status = 'cancelled';
      fail('TRADE_GONE');
    }
    this.transfer(from, p, t.give);
    this.transfer(p, from, t.want);
    t.status = 'accepted';
  }

  private transfer(from: Player, to: Player, side: TradeSide): void {
    from.keys -= side.keys;
    from.spend.tradeNet -= side.keys;
    to.keys += side.keys;
    to.spend.tradeNet += side.keys;
    for (const kind of side.specials) {
      const [key] = from.specials.splice(from.specials.findIndex((k) => k.kind === kind), 1);
      to.specials.push(key!);
    }
  }

  private cancelTrade(p: Player, tradeId: number): void {
    const t = this.state.trades.find((x) => x.id === tradeId && x.from === p.id && x.status === 'pending');
    if (!t) fail('TRADE_GONE');
    t.status = 'cancelled';
  }

  // ───────────── Phase 4: negotiation ─────────────

  private groupOf(playerId: string): Group | undefined {
    return this.state.groups.find((g) => g.playerIds.includes(playerId));
  }

  private chat(p: Player, input: unknown): void {
    this.requirePhase('negotiation');
    const group = this.groupOf(p.id) ?? fail('NOT_IN_GROUP');
    if (typeof input !== 'string') fail('BAD_REQUEST');
    const text = input.replace(/\p{Cc}/gu, ' ').trim().slice(0, 200);
    if (!text) fail('BAD_REQUEST');
    group.messages.push({ id: this.state.nextId++, playerId: p.id, text });
    if (group.messages.length > 100) group.messages.shift();
  }

  private decide(p: Player, decision: unknown, now: number): void {
    this.requirePhase('decision');
    const group = this.groupOf(p.id) ?? fail('NOT_IN_GROUP');
    if (decision !== 'split' && decision !== 'take') fail('BAD_REQUEST');
    if (group.decisions[p.id]) fail('ALREADY_DECIDED');
    group.decisions[p.id] = decision;
    if (this.state.groups.every((g) => g.playerIds.every((id) => g.decisions[id]))) this.closeDecisions(now);
  }

  private closeDecisions(now: number): void {
    const s = this.state;
    for (const g of s.groups) {
      // Someone who never answered is treated as sharing, the choice that takes nothing from others.
      for (const id of g.playerIds) g.decisions[id] ??= 'split';
      const takers = g.playerIds.filter((id) => g.decisions[id] === 'take').length;
      g.outcome = takers === 0 ? 'split' : takers === 1 ? 'takeOne' : 'bust';
    }
    // Asked for every shared door, so the question itself does not reveal which doors hold a key.
    if (s.config.specialKeys && s.groups.some((g) => g.outcome === 'split')) this.enterPhase('keyVote', now);
    else this.settleRound(now);
  }

  private voteKey(p: Player, choice: string, now: number): void {
    this.requirePhase('keyVote');
    const group = this.groupOf(p.id);
    if (!group || group.outcome !== 'split') fail('NOT_IN_GROUP');
    if (!group.playerIds.includes(choice)) fail('BAD_TARGET');
    group.votes[p.id] = choice;
    if (this.state.groups.every((g) => g.outcome !== 'split' || this.agreedRecipient(g))) this.settleRound(now);
  }

  private agreedRecipient(g: Group): string | null {
    const votes = g.playerIds.map((id) => g.votes[id]);
    return votes[0] && votes.every((v) => v === votes[0]) ? votes[0] : null;
  }

  // ───────────── Phase 5: reveal and scoring ─────────────

  private settleRound(now: number): void {
    const s = this.state;
    const awards: { p: Player; kind: SpecialKind }[] = [];

    const doors = s.doors.map((door): DoorResult => {
      const here = s.players.filter((p) => p.doorId === door.id);
      const winners = this.leaders(door.id);
      const group = s.groups.find((g) => g.doorId === door.id);
      const outcome: Outcome = group?.outcome ?? (winners.length === 1 ? 'single' : 'empty');
      const finalValue = applyEvent(door.value, door.card.event);

      const paid =
        outcome === 'single' || outcome === 'split'
          ? winners
          : outcome === 'takeOne'
            ? winners.filter((p) => group!.decisions[p.id] === 'take')
            : [];
      const payouts: Record<string, number> = {};
      for (const p of winners) {
        const took = group?.decisions[p.id] === 'take';
        payouts[p.id] =
          outcome === 'takeOne'
            ? took ? gain(p.bid, finalValue, winners.length) : 0
            : outcome === 'bust'
              ? took ? -p.bid : 0
              : gain(p.bid, finalValue);
        p.spend.gain = payouts[p.id]!;
        p.keys += p.bid + p.spend.gain;
      }

      let keyTo: Player | null = null;
      let keyAgreed = false;
      if (door.card.special && paid.length > 0) {
        const agreed = group && outcome === 'split' ? this.agreedRecipient(group) : null;
        keyAgreed = agreed !== null;
        keyTo = agreed ? this.player(agreed) : this.neediest(paid);
        awards.push({ p: keyTo, kind: door.card.special });
      }
      return {
        doorId: door.id,
        base: door.value,
        card: { ...door.card },
        finalValue,
        bids: here.map((p) => ({ playerId: p.id, bid: p.bid })),
        winners: paid.map((p) => p.id),
        outcome,
        decisions: { ...group?.decisions },
        payouts,
        keyTo: keyTo?.id ?? null,
        keyAgreed,
      };
    });

    for (const { p, kind } of awards) p.specials.push({ kind, earnedRound: s.round });
    const net: Record<string, number> = {};
    for (const p of s.players) {
      net[p.id] = p.keys - p.score;
      p.score = p.keys;
      p.bid = 0;
      p.spend.keysAfter = p.keys;
    }
    s.history.push({
      round: s.round,
      doors,
      bidLog: s.bidLog,
      net,
      spend: Object.fromEntries(s.players.map((p) => [p.id, p.spend])),
      trades: s.trades.filter((t) => t.round === s.round && t.status === 'accepted'),
      infoSales: s.infoOffers.filter((o) => o.status === 'accepted'),
    });
    this.enterPhase('reveal', now);
  }

  /** Lowest score before this round, then earliest in the turn order. */
  private neediest(players: Player[]): Player {
    const { order } = this.state;
    return [...players].sort((a, b) => a.score - b.score || order.indexOf(a.id) - order.indexOf(b.id))[0]!;
  }

  // ───────────── Lookups and views ─────────────

  private player(id: string): Player {
    return this.state.players.find((p) => p.id === id) ?? fail('BAD_TARGET');
  }

  private door(id: number): Door {
    return this.state.doors.find((d) => d.id === id) ?? fail('BAD_DOOR');
  }

  /** Everything one player may know. Hidden cards, other wallets and secret choices are never included. */
  viewFor(playerId: string, now: number): GameView {
    const s = this.state;
    const me = this.player(playerId);
    const over = s.phase === 'finished';
    const group = this.groupOf(playerId);
    const best = Math.max(...s.players.map((p) => p.score));
    return {
      code: s.code,
      phase: s.phase,
      round: s.round,
      config: s.config,
      players: s.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        connected: p.connected,
        left: p.left,
        isHost: p.id === s.hostId,
        score: p.score,
        doorId: p.doorId,
        bid: p.bid,
        done: s.phase === 'decision' ? Boolean(this.groupOf(p.id)?.decisions[p.id]) : p.done,
      })),
      doors: s.doors.map((d) => ({ id: d.id, value: d.value, infoPrice: this.infoPrice(d), views: s.config.infoStep > 0 ? d.views : null })),
      blocks: s.blocks,
      order: s.order,
      turnPlayerId: this.isTurnPhase() ? s.order[s.turnIndex]! : null,
      turnId: s.turnId,
      passCount: s.passCount,
      remainingMs: s.deadline === null ? null : Math.max(0, s.deadline - now),
      phaseMs: s.phaseMs,
      pauseMs: Math.max(0, s.opensAt - now),
      paused: s.pausedMs !== null,
      groups: s.groups.map((g) => ({
        doorId: g.doorId,
        playerIds: g.playerIds,
        decisions: g.outcome ? g.decisions : null,
        outcome: g.outcome,
      })),
      log: s.log.slice(-30),
      history: s.history.map((r) => ({
        ...r,
        spend: over ? r.spend : { [playerId]: r.spend[playerId]! },
        trades: over ? r.trades : [],
        infoSales: over ? r.infoSales : [],
      })),
      winners: over ? s.players.filter((p) => p.score === best).map((p) => p.id) : [],
      me: {
        id: me.id,
        keys: me.keys,
        escrow: this.escrow(me),
        invested: ['negotiation', 'decision', 'keyVote'].includes(s.phase) ? me.spend.bid : 0,
        reserve: s.phase === 'lobby' ? 0 : this.reserve(me),
        spendable: s.phase === 'lobby' ? 0 : this.spendable(me),
        specials: me.specials.map((k) => k.kind),
        inspected: s.doors.filter((d) => me.spend.inspected.includes(d.id)).map((d) => ({ doorId: d.id, card: d.card })),
        paidInspectionUsed: me.paidInspectionUsed,
        autoPass: me.autoPass,
        trades: s.trades.filter((t) => t.round === s.round && (t.from === playerId || t.to === playerId)),
        infoOffers: s.infoOffers.filter((o) => o.from === playerId || o.to === playerId),
        group: group
          ? {
              doorId: group.doorId,
              messages: group.messages,
              decision: group.outcome ? group.decisions[playerId]! : (group.decisions[playerId] ?? null),
              votes: group.votes,
            }
          : null,
      },
    };
  }
}
