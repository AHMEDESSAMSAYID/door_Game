import { describe, expect, it } from 'vitest';
import { applyEvent, buildDeck } from '../shared/economy';
import { DEFAULT_CONFIG, doorCount, parseConfig } from '../shared/config';
import { ABSENT_TURN_MS } from '../server/engine';
import type { Card } from '../shared/types';
import { card, Table } from './helpers';

const plain = [card('stability'), card('stability'), card('stability')];

describe('setup', () => {
  it('uses the specified number of doors and values', () => {
    expect([4, 5, 6, 8, 12, 15, 16].map((n) => doorCount(n, 2 / 3))).toEqual([3, 4, 4, 6, 8, 10, 11]);
    const t = new Table(16).start();
    expect(t.s.doors.map((d) => d.value)).toEqual([20, 30, 40, 20, 30, 40, 50, 50, 30, 40, 50]);
    expect(t.s.players.every((p) => p.keys === 30 && p.score === 30)).toBe(true);
  });

  it('builds the 24-card deck with two of each special key', () => {
    const deck = buildDeck({ ...DEFAULT_CONFIG, specialKeys: true });
    expect(deck).toHaveLength(24);
    const count = (key: 'event' | 'special', v: string) => deck.filter((c) => c[key] === v).length;
    expect(['stability', 'boom', 'recession', 'subsidy', 'tax', 'collapse'].map((e) => count('event', e))).toEqual([6, 4, 8, 2, 2, 2]);
    expect(['block', 'protection', 'info', 'freeEntry'].map((k) => count('special', k))).toEqual([2, 2, 2, 2]);
    expect(buildDeck({ ...DEFAULT_CONFIG, specialKeys: false }).every((c) => c.special === null)).toBe(true);
  });

  it('applies each event', () => {
    expect((['stability', 'boom', 'recession', 'subsidy', 'tax', 'collapse'] as const).map((e) => applyEvent(50, e))).toEqual([50, 100, -50, 60, 40, -100]);
    expect(applyEvent(60, 'collapse')).toBe(-100); // a bid can be lost only once
  });

  it('limits start and settings to the host, and to valid values', () => {
    const t = new Table(3);
    expect(t.code('b', { type: 'configure', config: DEFAULT_CONFIG })).toBe('HOST_ONLY');
    expect(t.code('b', { type: 'start' })).toBe('HOST_ONLY');
    expect(t.code('a', { type: 'start' })).toBe('NEED_PLAYERS');
    expect(t.code('a', { type: 'configure', config: { ...DEFAULT_CONFIG, rounds: 99 } })).toBe('BAD_CONFIG');
    expect(parseConfig({ ...DEFAULT_CONFIG, entryFee: 0.5 })).toBeNull();
    expect(parseConfig({ ...DEFAULT_CONFIG, timers: { info: NaN } })).toBeNull();
    const poor = new Table(4, { startingKeys: 10, entryFee: 3 });
    expect(poor.code('a', { type: 'start' })).toBe('CONFIG_KEYS');
    const noCards = { stability: 1, boom: 0, recession: 0, subsidy: 0, tax: 0, collapse: 0 };
    expect(new Table(4, { eventCounts: noCards }).code('a', { type: 'start' })).toBe('CONFIG_DECK');
  });

  it('rejects duplicate names and players after the start', () => {
    const t = new Table(4);
    expect(() => t.game.join('z', 't', 'لاعب a', 0)).toThrow('NAME_TAKEN');
    expect(() => t.game.join('z', 't', '\u202e ', 0)).toThrow('BAD_NAME');
    t.start();
    expect(() => t.game.join('z', 't', 'جديد', 0)).toThrow('ALREADY_STARTED');
  });
});

describe('information', () => {
  it('sells one inspection per round and shows it only to the buyer', () => {
    const t = new Table(4, {}, [card('boom', 'block'), card('tax'), card('collapse')]).start();
    t.act('b', { type: 'inspect', doorId: 1, useKey: false });
    expect(t.view('b').me).toMatchObject({ keys: 29, inspected: [{ doorId: 1, card: { event: 'boom', special: 'block' } }] });
    expect(t.code('b', { type: 'inspect', doorId: 2, useKey: false })).toBe('INSPECTION_USED');
    expect(t.code('b', { type: 'inspect', doorId: 1, useKey: false })).toBe('ALREADY_INSPECTED');
    t.act('c', { type: 'inspect', doorId: 1, useKey: false }); // several players may see the same card
    for (const id of ['a', 'd']) {
      const seen = JSON.stringify(t.view(id));
      expect(seen).not.toContain('"card"');
      expect(seen).not.toContain('token');
    }
  });

  it('gives a free inspection with an information key', () => {
    const t = new Table(4).start().give('a', 'info');
    t.act('a', { type: 'inspect', doorId: 1, useKey: true });
    expect(t.p('a').keys).toBe(30);
    t.act('a', { type: 'inspect', doorId: 2, useKey: false });
    expect(t.p('a').keys).toBe(29);
    expect(t.code('a', { type: 'inspect', doorId: 3, useKey: true })).toBe('NO_SPECIAL');
  });
});

describe('information market', () => {
  const rising = (step = 2, cards = plain) => new Table(4, { infoStep: step }, cards).start();
  const look = (doorId: number) => ({ type: 'inspect', doorId, useKey: false }) as const;

  it.each([[2, [1, 3, 5]], [3, [1, 4, 7]]])('raises the price by %i per look, taken in turns', (step, prices) => {
    const t = rising(step);
    expect(t.code('b', look(1))).toBe('NOT_YOUR_TURN');
    const paid: number[] = [];
    for (const id of ['a', 'b', 'c']) {
      expect(t.view(id).doors.map((d) => d.infoPrice).slice(1)).toEqual([1, 1]); // other doors stay cheap
      t.act(id, look(1)); // buying ends the turn
      paid.push(30 - t.p(id).keys);
    }
    expect(paid).toEqual(prices);
    expect(t.view('d').doors[0]).toMatchObject({ views: 3 });
    expect(JSON.stringify(t.view('d'))).not.toContain('"card"');
    t.act('d', { type: 'done' });
    expect(t.s.phase).toBe('selection');
  });

  it('keeps the number of looks secret when the price is fixed', () => {
    const t = new Table(4).start();
    t.act('b', look(1));
    expect(t.view('a').doors[0]).toMatchObject({ infoPrice: 1, views: null });
    expect(t.code('b', { type: 'offerInfo', to: 'a', doorId: 1, price: 1 })).toBe('WRONG_PHASE');
  });

  it('sells a guaranteed look, privately and without moving the market price', () => {
    const t = rising(2, [card('collapse'), card('boom'), card('tax')]);
    t.act('a', look(1));
    expect(t.code('a', { type: 'offerInfo', to: 'c', doorId: 2, price: 2 })).toBe('NOT_SEEN');
    expect(t.code('a', { type: 'offerInfo', to: 'c', doorId: 1, price: -2 })).toBe('BAD_REQUEST');
    t.act('a', { type: 'offerInfo', to: 'c', doorId: 1, price: 2 });
    const offerId = t.s.infoOffers[0]!.id;
    expect(t.view('b').me.infoOffers).toEqual([]);
    expect(t.code('b', { type: 'answerInfo', offerId, accept: true })).toBe('TRADE_GONE');
    expect(JSON.stringify(t.view('c'))).not.toContain('collapse"}'); // the offer does not show the card
    t.act('c', { type: 'answerInfo', offerId, accept: true });
    expect(t.view('c').me).toMatchObject({ keys: 28, inspected: [{ doorId: 1, card: { event: 'collapse' } }] });
    expect(t.p('a').keys).toBe(31);
    expect(t.view('b').doors[0]).toMatchObject({ infoPrice: 3, views: 1 });
    t.act('c', { type: 'offerInfo', to: 'd', doorId: 1, price: 1 }); // what was bought can be sold on
  });

  it('never lets a buyer spend reserved or escrowed keys, and closes with the bidding', () => {
    const t = rising();
    t.act('a', look(1));
    for (const id of ['b', 'c', 'd']) t.act(id, { type: 'done' });
    t.choose({ a: [1, 0], b: [2, 24], c: [3, 0], d: [3, 1] });
    t.act('a', { type: 'offerInfo', to: 'b', doorId: 1, price: 2 }); // b has one spendable key
    expect(t.code('b', { type: 'answerInfo', offerId: t.s.infoOffers[0]!.id, accept: true })).toBe('NOT_ENOUGH_KEYS');
    t.passAll();
    expect(t.s.infoOffers[0]!.status).toBe('cancelled');
  });

  it('moves on when an information turn times out, and waits for a block key', () => {
    const t = rising().give('b', 'block');
    t.expire();
    expect(t.turn).toBe('b');
    t.act('b', look(1));
    expect(t.turn).toBe('b');
    t.act('b', { type: 'done' });
    expect(t.turn).toBe('c');
  });
});

describe('pause between phases', () => {
  it('holds every move, then gives the first player a full turn', () => {
    const t = new Table(4, { pause: 3, infoStep: 2 }).start();
    expect(t.view('a')).toMatchObject({ phase: 'info', pauseMs: 3000, remainingMs: 23_000 });
    expect(t.code('a', { type: 'done' })).toBe('PAUSED');
    t.now += 3000;
    expect(t.view('a')).toMatchObject({ pauseMs: 0, remainingMs: 20_000 });
    for (const id of ['a', 'b', 'c', 'd']) t.act(id, { type: 'done' });
    expect(t.view('a')).toMatchObject({ phase: 'selection', pauseMs: 3000 });
  });

  it('gives the next player a full turn when the first one has left', () => {
    const t = new Table(4, { pause: 3, infoStep: 2 }).start();
    t.game.leave('a', t.now);
    t.now += 3000;
    for (const id of ['b', 'c', 'd']) {
      while (t.turn !== id) t.expire();
      t.act(id, { type: 'done' });
    }
    expect(t.s.phase).toBe('selection');
    expect(t.turn).toBe('b'); // the empty seat was played at once
    expect(t.view('b')).toMatchObject({ pauseMs: 3000, remainingMs: 33_000 });
  });
});

describe('doors and bidding', () => {
  it('charges a non-refundable fee and keeps one key per remaining round', () => {
    const t = new Table(4).start().allDone();
    expect(t.play('a', { type: 'select', doorId: 1, bid: 26 })).toBe('NOT_ENOUGH_KEYS');
    expect(t.play('a', { type: 'select', doorId: 1, bid: -1 })).toBe('BAD_REQUEST');
    expect(t.play('a', { type: 'select', doorId: 9, bid: 1 })).toBe('BAD_DOOR');
    expect(t.play('a', { type: 'select', doorId: 1, bid: 25 })).toBeNull(); // 30 - 1 fee - 4 reserved
    expect(t.view('a').me).toMatchObject({ keys: 29, escrow: 25, reserve: 4, spendable: 0 });
    expect(t.view('b').players[0]).toMatchObject({ doorId: 1, bid: 25 });
  });

  it('accepts bids only from the player whose turn it is, once', () => {
    const t = new Table(4).start().allDone();
    const turnId = t.s.turnId;
    const select = { type: 'select', doorId: 1, bid: 1, useFreeEntry: false, turnId } as const;
    expect(t.code('b', select)).toBe('NOT_YOUR_TURN');
    t.act('a', select);
    expect(t.code('a', select)).toBe('NOT_YOUR_TURN');
    expect(t.code('b', select)).toBe('STALE_TURN');
  });

  it('locks leaders, lets outbid players switch, and refunds their bid', () => {
    const t = new Table(4, {}, plain).start().choose({ a: [1, 5], b: [1, 5], c: [2, 3], d: [3, 0] });
    expect(t.play('a', { type: 'switch', doorId: 2, bid: 1 })).toBe('LEADER_LOCKED'); // shares the top bid
    expect(t.play('a', { type: 'raise', amount: 5 })).toBe('BID_TOO_LOW');
    expect(t.play('a', { type: 'raise', amount: 8 })).toBeNull();
    expect(t.play('b', { type: 'switch', doorId: 1, bid: 9 })).toBe('SAME_DOOR');
    expect(t.play('b', { type: 'switch', doorId: 2, bid: 4 })).toBeNull();
    expect(t.p('b')).toMatchObject({ keys: 28, bid: 4, doorId: 2 }); // two entry fees, old bid returned
    t.passAll();
    expect(t.s.phase).toBe('reveal');
    // a gains 20% of 8 and b 30% of 4, rounded towards zero; c was outbid and d put nothing in.
    expect(['a', 'b', 'c', 'd'].map((id) => t.p(id).keys)).toEqual([30, 29, 29, 29]);
    expect(t.s.history[0]!.net).toEqual({ a: 0, b: -1, c: -1, d: -1 });
  });

  it('ends only when every player passes in a row', () => {
    const t = new Table(4).start().choose({ a: [1, 1], b: [2, 1], c: [3, 1], d: [3, 0] });
    for (const id of ['a', 'b', 'c']) t.play(id, { type: 'pass' });
    t.play('d', { type: 'raise', amount: 2 });
    for (const id of ['a', 'b', 'c']) t.play(id, { type: 'pass' });
    expect(t.s.phase).toBe('bidding');
    t.play('d', { type: 'pass' });
    expect(t.s.phase).toBe('reveal');
  });

  it('auto-pass skips turns until the player is matched or outbid', () => {
    const t = new Table(4).start().choose({ a: [1, 3], b: [1, 1], c: [2, 0], d: [3, 0] });
    t.act('a', { type: 'autoPass', on: true });
    expect(t.turn).toBe('b');
    t.play('b', { type: 'raise', amount: 4 });
    expect(t.p('a').autoPass).toBe(false);
    t.play('c', { type: 'pass' });
    t.play('d', { type: 'pass' });
    expect(t.turn).toBe('a');
  });

  it('rotates the starting player', () => {
    const t = new Table(4, { specialKeys: false }).start();
    expect(t.s.order).toEqual(['a', 'b', 'c', 'd']);
    t.choose({ a: [1, 0], b: [2, 0], c: [3, 1], d: [3, 0] }).passAll().allDone().allDone();
    expect(t.s.round).toBe(2);
    expect(t.s.order).toEqual(['b', 'c', 'd', 'a']);
  });
});

/** a, b and c tie on door 1 (20%); d is alone on door 3. */
function tied(cards = plain, config = {}) {
  return new Table(4, config, cards).start().choose({ a: [1, 2], b: [1, 2], c: [1, 2], d: [3, 1] }).passAll();
}

describe('negotiation', () => {
  it('is open only to tied leaders, and their chat stays private', () => {
    const t = tied();
    expect(t.s.phase).toBe('negotiation');
    t.act('a', { type: 'chat', text: 'نتقاسم؟' });
    expect(t.view('b').me.group!.messages).toHaveLength(1);
    expect(t.code('d', { type: 'chat', text: 'مرحبا' })).toBe('NOT_IN_GROUP');
    expect(JSON.stringify(t.view('d'))).not.toContain('نتقاسم');
  });

  it('keeps decisions secret until all are in, and final', () => {
    const t = tied().allDoneTied();
    t.act('a', { type: 'decide', decision: 'take' });
    expect(t.view('b').groups[0]!.decisions).toBeNull();
    expect(t.view('b').me.group!.decision).toBeNull();
    expect(JSON.stringify(t.view('b'))).not.toContain('"take"');
    expect(t.code('a', { type: 'decide', decision: 'split' })).toBe('ALREADY_DECIDED');
    expect(t.code('d', { type: 'decide', decision: 'split' })).toBe('NOT_IN_GROUP');
  });

  /** a, b and c each put 10 of 100 keys into door 1. */
  const pact = (event: Card['event'], doorValues = [20]) =>
    new Table(4, { startingKeys: 100, specialKeys: false, doorValues }, [card(event)])
      .start().choose({ a: [1, 10], b: [1, 10], c: [1, 10], d: [3, 0] }).passAll().allDoneTied();

  it.each([
    ['stability', ['split', 'split', 'split'], [2, 2, 2], 'split'],
    ['recession', ['split', 'split', 'split'], [-2, -2, -2], 'split'],
    ['stability', ['split', 'take', 'split'], [0, 6, 0], 'takeOne'],
    ['recession', ['split', 'take', 'split'], [0, -6, 0], 'takeOne'],
    ['boom', ['take', 'take', 'split'], [-10, -10, 0], 'bust'],
    ['recession', ['take', 'take', 'take'], [-10, -10, -10], 'bust'],
  ] as const)('%s with %j changes keys by %j', (event, choices, gains, outcome) => {
    const t = pact(event);
    expect(t.view('a').me).toMatchObject({ keys: 89, invested: 10 });
    (['a', 'b', 'c'] as const).forEach((id, i) => t.act(id, { type: 'decide', decision: choices[i]! }));
    expect(t.s.phase).toBe('reveal');
    expect(['a', 'b', 'c'].map((id) => t.p(id).keys - 99)).toEqual(gains);
    expect(t.s.history[0]!.doors[0]!.outcome).toBe(outcome);
  });

  it('never costs more than the bid', () => {
    const t = pact('collapse', [40]); // -80% of three bids would be -24
    t.act('a', { type: 'decide', decision: 'take' });
    t.expire();
    expect(t.s.history[0]!.doors[0]!.payouts).toEqual({ a: -10, b: 0, c: 0 });
  });

  it('counts a missing decision as a split', () => {
    const t = pact('stability');
    t.act('a', { type: 'decide', decision: 'take' });
    t.expire();
    expect(t.p('a').score).toBe(105);
  });

  it('is skipped when the tie is at zero', () => {
    const t = new Table(4, {}, plain).start().choose({ a: [1, 0], b: [1, 0], c: [2, 1], d: [3, 1] }).passAll();
    expect(t.s.phase).toBe('reveal');
    expect(t.s.history[0]!.doors[0]).toMatchObject({ outcome: 'empty', payouts: {}, winners: [] });
  });
});

describe('one currency', () => {
  it('pays 40% of the bid, or takes it, with the default settings', () => {
    for (const [event, keys] of [['stability', 99], ['boom', 103], ['recession', 91], ['collapse', 87]] as const) {
      const t = new Table(4, { ...DEFAULT_CONFIG, pause: 0 }, [card(event), card(event), card(event)]).start();
      expect(t.view('a').me).toMatchObject({ keys: 100, reserve: 25, spendable: 75 });
      t.choose({ a: [1, 0], b: [2, 0], c: [3, 10], d: [2, 0] }).passAll();
      expect(t.p('c')).toMatchObject({ keys, score: keys }); // 100, less an entry fee of 5
      expect(t.view('a').players[2]!.score).toBe(keys);
    }
  });

  it('takes bids only in steps', () => {
    const t = new Table(4, { ...DEFAULT_CONFIG, pause: 0 }).start().allDone();
    expect(t.play('a', { type: 'select', doorId: 1, bid: 15 })).toBe('BID_STEP');
    for (const id of ['a', 'b', 'c', 'd']) t.play(id, { type: 'select', doorId: 1, bid: 10 });
    expect(t.play('a', { type: 'raise', amount: 25 })).toBe('BID_STEP');
    expect(t.play('a', { type: 'raise', amount: 80 })).toBe('NOT_ENOUGH_KEYS');
    expect(t.play('a', { type: 'raise', amount: 70 })).toBeNull();
  });
});

describe('special keys', () => {
  const rich = [card('boom', 'block'), card('stability'), card('stability', 'info')];

  it('gives the key to the unanimous choice', () => {
    const t = tied(rich).allDoneTied();
    for (const id of ['a', 'b', 'c']) t.act(id, { type: 'decide', decision: 'split' });
    expect(t.s.phase).toBe('keyVote');
    expect(JSON.stringify(t.view('a'))).not.toContain('"special":'); // whether a key exists is still hidden
    t.act('a', { type: 'voteKey', playerId: 'c' });
    t.act('b', { type: 'voteKey', playerId: 'a' });
    t.act('c', { type: 'voteKey', playerId: 'c' });
    expect(t.s.phase).toBe('keyVote');
    t.act('b', { type: 'voteKey', playerId: 'c' });
    expect(t.s.phase).toBe('reveal');
    expect(t.view('c').me.specials).toEqual(['block']);
    expect(t.view('d').me.specials).toEqual(['info']);
    expect(t.s.history[0]!.doors[0]).toMatchObject({ keyTo: 'c', keyAgreed: true, finalValue: 40 });
  });

  it('otherwise gives it to the lowest score, then the earliest in turn order', () => {
    const t = tied(rich).allDoneTied();
    Object.assign(t.p('a'), { score: 40 });
    for (const id of ['a', 'b', 'c']) t.act(id, { type: 'decide', decision: 'split' });
    t.expire();
    expect(t.s.history[0]!.doors[0]).toMatchObject({ keyTo: 'b', keyAgreed: false });
  });

  it('gives no key when nobody wins the door', () => {
    const t = tied(rich).allDoneTied();
    for (const id of ['a', 'b', 'c']) t.act(id, { type: 'decide', decision: 'take' });
    expect(t.s.history[0]!.doors[0]!.keyTo).toBeNull();
  });

  it('cannot be used in the round it was earned', () => {
    const t = new Table(4).start();
    t.p('a').specials.push({ kind: 'info', earnedRound: 1 });
    expect(t.code('a', { type: 'inspect', doorId: 1, useKey: true })).toBe('NO_SPECIAL');
  });

  it('blocks a door, unless protection cancels it', () => {
    const t = new Table(4).start().give('a', 'block', 'block', 'block').give('b', 'protection');
    t.act('a', { type: 'block', targetId: 'b', doorId: 3 });
    expect(t.code('a', { type: 'block', targetId: 'b', doorId: 3 })).toBe('ALREADY_BLOCKED');
    t.act('a', { type: 'block', targetId: 'b', doorId: 2 });
    expect(t.code('a', { type: 'block', targetId: 'b', doorId: 1 })).toBe('BLOCK_LAST_DOOR');
    t.allDone();
    t.play('a', { type: 'select', doorId: 1, bid: 0 });
    expect(t.play('b', { type: 'select', doorId: 3, bid: 0 })).toBe('DOOR_BLOCKED');
    t.act('b', { type: 'protect', blockId: t.s.blocks[0]!.id });
    expect(t.play('b', { type: 'select', doorId: 3, bid: 0 })).toBeNull();
    expect(t.code('b', { type: 'protect', blockId: t.s.blocks[1]!.id })).toBe('NO_SPECIAL');
  });

  it('waives one entry fee', () => {
    const t = new Table(4).start().give('a', 'freeEntry').allDone();
    t.play('a', { type: 'select', doorId: 1, bid: 0, free: true });
    expect(t.p('a').keys).toBe(30);
    expect(t.p('a').specials).toEqual([]);
  });
});

describe('trading', () => {
  const none = { specials: [], keys: 0 };

  it('needs both sides to agree and moves both sides at once', () => {
    const t = tied().give('a', 'block').give('d', 'info');
    t.act('a', { type: 'offerTrade', to: 'd', give: { specials: ['block'], keys: 0 }, want: { specials: ['info'], keys: 3 } });
    const { id } = t.s.trades[0]!;
    expect(t.view('b').me.trades).toEqual([]);
    expect(t.code('b', { type: 'answerTrade', tradeId: id, accept: true })).toBe('TRADE_GONE');
    t.act('d', { type: 'answerTrade', tradeId: id, accept: true });
    expect(t.view('a').me).toMatchObject({ specials: ['info'], keys: 30 });
    expect(t.view('d').me).toMatchObject({ specials: ['block'], keys: 25 });
    expect(t.code('d', { type: 'answerTrade', tradeId: id, accept: true })).toBe('TRADE_GONE');
  });

  it('never touches reserved keys', () => {
    const t = tied().give('a', 'block');
    t.p('d').keys = 6; // 4 of them are reserved
    t.act('a', { type: 'offerTrade', to: 'd', give: { specials: ['block'], keys: 0 }, want: { specials: [], keys: 3 } });
    expect(t.code('d', { type: 'answerTrade', tradeId: t.s.trades[0]!.id, accept: true })).toBe('NOT_ENOUGH_KEYS');
    expect(t.code('d', { type: 'offerTrade', to: 'a', give: { specials: [], keys: 3 }, want: { specials: ['block'], keys: 0 } })).toBe('NOT_ENOUGH_KEYS');
  });

  it('fails cleanly when the seller no longer has the key', () => {
    const t = tied().give('a', 'block');
    for (const to of ['b', 'c']) t.act('a', { type: 'offerTrade', to, give: { specials: ['block'], keys: 0 }, want: { specials: [], keys: 1 } });
    t.act('b', { type: 'answerTrade', tradeId: t.s.trades[0]!.id, accept: true });
    expect(t.code('c', { type: 'answerTrade', tradeId: t.s.trades[1]!.id, accept: true })).toBe('TRADE_GONE');
    expect(t.p('c').keys).toBe(27);
  });

  it('must include a special key and rejects malformed offers', () => {
    const t = tied().give('a', 'block');
    const offer = (give: unknown, want: unknown) => t.code('a', { type: 'offerTrade', to: 'b', give, want } as never);
    expect(offer({ specials: [], keys: 1 }, none)).toBe('BAD_TRADE');
    expect(offer({ specials: ['info'], keys: 0 }, none)).toBe('NO_SPECIAL');
    expect(offer({ specials: ['block'], keys: -5 }, none)).toBe('BAD_REQUEST');
    expect(offer({ specials: ['gold'], keys: 0 }, none)).toBe('BAD_REQUEST');
    expect(offer(null, none)).toBe('BAD_REQUEST');
  });

  it('is closed outside the trading and negotiation phases', () => {
    const t = new Table(4).start().give('a', 'block');
    expect(t.code('a', { type: 'offerTrade', to: 'b', give: { specials: ['block'], keys: 0 }, want: none })).toBe('WRONG_PHASE');
  });

  it('opens before information once someone holds a key', () => {
    const t = new Table(4, {}, [card('stability', 'info')]).start();
    t.choose({ a: [1, 1], b: [2, 0], c: [3, 1], d: [3, 0] }).passAll().allDone().allDone();
    expect(t.s.phase).toBe('trade');
  });
});

describe('absent players', () => {
  it('picks a permitted door with no bid when selection times out', () => {
    const t = new Table(4).start().allDone();
    while (t.s.phase === 'selection') t.expire();
    expect(t.s.players.every((p) => p.doorId !== null && p.bid === 0 && p.keys === 29)).toBe(true);
    while (t.s.phase === 'bidding') t.expire();
    expect(t.s.phase).not.toBe('bidding');
  });

  it('shortens the turn of a disconnected player and restores it on return', () => {
    const t = new Table(4).start().allDone();
    const full = t.s.deadline!;
    t.game.setConnected('a', false, t.now);
    expect(t.s.deadline).toBe(t.now + ABSENT_TURN_MS);
    t.game.setConnected('a', true, t.now + 1000);
    expect(t.s.deadline).toBe(full);
  });

  it('stops the clock when everyone is gone', () => {
    const t = new Table(4).start().allDone();
    for (const id of ['a', 'b', 'c', 'd']) t.game.setConnected(id, false, t.now);
    expect(t.game.nextWake()).toBeNull();
    expect(t.game.tick(t.now + 1e9)).toBe(false);
    t.now += 1e9;
    t.game.setConnected('b', true, t.now);
    expect(t.s.deadline).toBeGreaterThan(t.now);
  });

  it('plays on without someone who left, and moves the host role', () => {
    const t = new Table(4).start().allDone();
    t.game.leave('a', t.now);
    expect(t.s.hostId).toBe('b');
    t.expire();
    expect(t.turn).toBe('b');
    t.play('b', { type: 'select', doorId: 1, bid: 0 });
    t.play('c', { type: 'select', doorId: 2, bid: 0 });
    t.play('d', { type: 'select', doorId: 3, bid: 0 });
    expect(t.turn).toBe('b'); // a's pass was automatic and immediate
  });
});
