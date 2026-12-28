import { describe, expect, it } from 'vitest';
import { applyEvent } from '../shared/economy';
import { DEFAULT_CONFIG, doorCount } from '../shared/config';
import { botAction } from '../scripts/bot';
import { seeded, Table } from './helpers';

/** Rules that must hold after every single action, whatever the players do. */
function checkInvariants(t: Table) {
  const { players, round, config, phase, doors, history } = t.s;
  const spent = { info: 0, entry: 0, gain: 0 };
  const settled = history.at(-1)?.round === round;
  for (const r of history) for (const x of Object.values(r.spend)) for (const k of ['info', 'entry', 'gain'] as const) spent[k] += x[k];
  if (!settled) for (const p of players) for (const k of ['info', 'entry', 'gain'] as const) spent[k] += p.spend[k];

  let total = 0;
  for (const p of players) {
    const v = t.view(p.id);
    total += p.keys + v.me.invested;
    expect(p.bid % config.bidStep).toBe(0);
    expect(v.me.keys).toBeGreaterThanOrEqual(v.me.escrow + (phase === 'finished' ? 0 : v.me.reserve));
    if (['bidding', 'negotiation', 'decision', 'keyVote'].includes(phase)) expect(p.doorId).not.toBeNull();
    // Privacy: no session tokens, and before the reveal only cards this player paid to see.
    const text = JSON.stringify(v);
    expect(text).not.toContain('token');
    if (!settled) expect((JSON.stringify({ ...v, history: [] }).match(/"event":/g) ?? []).length).toBe(p.spend.inspected.length);
    if (phase !== 'finished') for (const r of v.history) expect(Object.keys(r.spend)).toEqual([p.id]);
  }
  expect(total).toBe(players.length * config.startingKeys - spent.info - spent.entry + spent.gain);
  expect(doors).toHaveLength(doorCount(players.length, config.doorRatio));
}

describe.each([4, 6, 8, 16])('complete games with %i players', (count) => {
  it('finish with consistent keys, scores and winners', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 15; seed++) {
      const random = seeded(seed * 1000 + count);
      const t = new Table(count, { ...(seed % 2 ? DEFAULT_CONFIG : {}), infoStep: seed % 5 === 0 ? 0 : 2, specialKeys: seed % 3 !== 0, pause: seed % 4 }, [], seed);
      t.act('a', { type: 'start' });
      t.now = t.s.opensAt;
      const over = () => t.s.phase === 'finished';
      for (let steps = 0; !over(); steps++) {
        expect(steps).toBeLessThan(20_000);
        const before = t.s.nextId + t.s.turnId;
        let acted = false;
        for (const p of [...t.s.players]) {
          t.now = Math.max(t.now, t.s.opensAt);
          if (random() < 0.03) t.game.setConnected(p.id, !p.connected, t.now);
          if (!p.connected) continue;
          const action = botAction(t.view(p.id), random);
          if (!action) continue;
          acted = true;
          const code = t.code(p.id, action);
          if (code) expect(['NO_SPECIAL', 'NOT_ENOUGH_KEYS', 'TRADE_GONE']).toContain(code);
          seen.add(code ?? action.type);
          checkInvariants(t);
          if (over()) break;
        }
        t.now += 100;
        if (over()) break;
        if (!t.s.players.some((p) => p.connected)) t.game.setConnected('a', true, t.now);
        else if (!acted && before === t.s.nextId + t.s.turnId && t.s.deadline !== null) t.expire();
      }

      const { history, players } = t.s;
      expect(history).toHaveLength(5);
      for (const p of players) expect([p.score, p.keys]).toEqual(Array(2).fill(history.reduce((sum, r) => sum + r.net[p.id]!, t.s.config.startingKeys)));
      for (const r of history) {
        for (const d of r.doors) {
          expect(d.finalValue).toBe(applyEvent(d.base, d.card.event));
          for (const [id, won] of Object.entries(d.payouts)) expect(won).toBeGreaterThanOrEqual(-d.bids.find((b) => b.playerId === id)!.bid);
          const top = Math.max(...d.bids.map((b) => b.bid), 0);
          for (const id of d.winners) expect(d.bids.find((b) => b.playerId === id)!.bid).toBe(top);
        }
      }
      const best = Math.max(...players.map((p) => p.score));
      expect(t.view('a').winners).toEqual(players.filter((p) => p.score === best).map((p) => p.id));
    }
    for (const used of ['inspect', 'select', 'raise', 'switch', 'pass', 'decide', 'voteKey', 'offerTrade', 'answerTrade', 'block', 'chat', 'offerInfo', 'answerInfo']) {
      expect(seen, `${used} was never exercised`).toContain(used);
    }
  });
});
