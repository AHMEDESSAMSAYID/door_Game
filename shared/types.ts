export const EVENT_KINDS = ['stability', 'boom', 'recession', 'subsidy', 'tax', 'collapse'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const SPECIAL_KINDS = ['block', 'protection', 'info', 'freeEntry'] as const;
export type SpecialKind = (typeof SPECIAL_KINDS)[number];

export interface Card {
  event: EventKind;
  special: SpecialKind | null;
}

export type Phase =
  | 'lobby'
  | 'trade'
  | 'info'
  | 'selection'
  | 'bidding'
  | 'negotiation'
  | 'decision'
  | 'keyVote'
  | 'reveal'
  | 'results'
  | 'finished';

export type Decision = 'split' | 'take';
export type Outcome = 'empty' | 'single' | 'split' | 'takeOne' | 'bust';

export interface TradeSide {
  specials: SpecialKind[];
  keys: number;
}

export interface Trade {
  id: number;
  from: string;
  to: string;
  give: TradeSide;
  want: TradeSide;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  round: number;
}

/** A guaranteed look at a card the seller has already seen. */
export interface InfoOffer {
  id: number;
  from: string;
  to: string;
  doorId: number;
  price: number;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
}

export interface ChatMessage {
  id: number;
  playerId: string;
  text: string;
}

export interface BidEntry {
  playerId: string;
  kind: 'enter' | 'raise' | 'switch' | 'pass';
  doorId: number;
  amount: number;
  auto: boolean;
}

export interface DoorResult {
  doorId: number;
  /** Percentage written on the door. */
  base: number;
  card: Card;
  /** Percentage after the event; negative is a loss. */
  finalValue: number;
  bids: { playerId: string; bid: number }[];
  winners: string[];
  outcome: Outcome;
  decisions: Record<string, Decision>;
  /** Keys gained or lost by each leading bidder, on top of getting the bid back. */
  payouts: Record<string, number>;
  keyTo: string | null;
  keyAgreed: boolean;
}

/** Spending detail. Private to its owner until the game is over. */
export interface RoundSpend {
  info: number;
  entry: number;
  /** Put into the door. It comes back at the reveal together with `gain`. */
  bid: number;
  gain: number;
  tradeNet: number;
  inspected: number[];
  keysAfter: number;
}

export interface RoundRecord {
  round: number;
  doors: DoorResult[];
  bidLog: BidEntry[];
  /** How each player's keys changed over the whole round. */
  net: Record<string, number>;
  /** Only the viewer's own entry is present while the game is running. */
  spend: Record<string, RoundSpend>;
  /** Only present after the game ends. */
  trades: Trade[];
  /** Only present after the game ends. */
  infoSales: InfoOffer[];
}

export type LogEntry =
  | { id: number; kind: 'block'; by: string; target: string; doorId: number }
  | { id: number; kind: 'protect'; by: string; doorId: number }
  | { id: number; kind: 'bid'; entry: BidEntry }
  | { id: number; kind: 'freeEntry'; by: string };

export type Action =
  | { type: 'configure'; config: unknown }
  | { type: 'kick'; playerId: string }
  | { type: 'start' }
  | { type: 'rematch' }
  | { type: 'done' }
  | { type: 'inspect'; doorId: number; useKey: boolean }
  | { type: 'block'; targetId: string; doorId: number }
  | { type: 'protect'; blockId: number }
  | { type: 'select'; doorId: number; bid: number; useFreeEntry: boolean; turnId: number }
  | { type: 'raise'; amount: number; turnId: number }
  | { type: 'switch'; doorId: number; bid: number; useFreeEntry: boolean; turnId: number }
  | { type: 'pass'; turnId: number }
  | { type: 'autoPass'; on: boolean }
  | { type: 'offerTrade'; to: string; give: TradeSide; want: TradeSide }
  | { type: 'answerTrade'; tradeId: number; accept: boolean }
  | { type: 'cancelTrade'; tradeId: number }
  | { type: 'offerInfo'; to: string; doorId: number; price: number }
  | { type: 'answerInfo'; offerId: number; accept: boolean }
  | { type: 'cancelInfo'; offerId: number }
  | { type: 'chat'; text: string }
  | { type: 'decide'; decision: Decision }
  | { type: 'voteKey'; playerId: string };

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: number;
  connected: boolean;
  left: boolean;
  isHost: boolean;
  /** Keys held when the last round ended. The most keys win. */
  score: number;
  doorId: number | null;
  bid: number;
  done: boolean;
}

export interface PublicDoor {
  id: number;
  /** Percentage written on the door. */
  value: number;
  /** What the next look at this card costs. */
  infoPrice: number;
  /** How many looks were taken from the market; null when prices are fixed, as it is then secret. */
  views: number | null;
}

export interface PublicBlock {
  id: number;
  by: string;
  target: string;
  doorId: number;
  cancelled: boolean;
}

export interface PublicGroup {
  doorId: number;
  playerIds: string[];
  /** Filled once every decision has been collected. */
  decisions: Record<string, Decision> | null;
  outcome: Outcome | null;
}

export interface MyGroup {
  doorId: number;
  messages: ChatMessage[];
  decision: Decision | null;
  votes: Record<string, string>;
}

export interface MyState {
  id: string;
  keys: number;
  escrow: number;
  /** Keys inside a door between the end of bidding and the reveal; not counted in `keys`. */
  invested: number;
  reserve: number;
  spendable: number;
  specials: SpecialKind[];
  inspected: { doorId: number; card: Card }[];
  paidInspectionUsed: boolean;
  autoPass: boolean;
  trades: Trade[];
  infoOffers: InfoOffer[];
  group: MyGroup | null;
}

export interface GameView {
  code: string;
  phase: Phase;
  round: number;
  config: import('./config').GameConfig;
  players: PublicPlayer[];
  doors: PublicDoor[];
  blocks: PublicBlock[];
  /** Player ids in this round's turn order. */
  order: string[];
  turnPlayerId: string | null;
  turnId: number;
  passCount: number;
  /** Milliseconds left in the phase or turn; null when untimed. */
  remainingMs: number | null;
  phaseMs: number | null;
  /** Milliseconds until the phase opens for play; 0 once it has. */
  pauseMs: number;
  paused: boolean;
  groups: PublicGroup[];
  log: LogEntry[];
  history: RoundRecord[];
  winners: string[];
  me: MyState;
}
