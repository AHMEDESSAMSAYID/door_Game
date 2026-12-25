import { SPECIAL_KINDS, type Action, type GameView } from '../shared/types';

/**
 * A simple simulated player. It sees only its own view, exactly like a person,
 * and returns its next action or null when it has nothing to do.
 */
export function botAction(v: GameView, random: () => number): Action | null {
  const me = v.me;
  const self = v.players.find((p) => p.id === me.id)!;
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const upTo = (max: number) => Math.floor(random() * (max + 1));
  const others = v.players.filter((p) => p.id !== me.id);
  const blocked = (playerId: string) => v.blocks.filter((b) => b.target === playerId && !b.cancelled).map((b) => b.doorId);
  const roundsLeft = v.config.rounds - v.round + 1;

  const trade = (): Action | null => {
    const incoming = me.trades.find((t) => t.to === me.id && t.status === 'pending');
    if (incoming) return { type: 'answerTrade', tradeId: incoming.id, accept: random() < 0.7 };
    if (me.specials.length && !me.trades.some((t) => t.from === me.id) && random() < 0.6) {
      const give = { specials: [pick(me.specials)], keys: 0 };
      const want = random() < 0.7 ? { specials: [], keys: 1 + upTo(2) } : { specials: [pick(SPECIAL_KINDS)], keys: 0 };
      return { type: 'offerTrade', to: pick(others).id, give, want };
    }
    return null;
  };

  if (v.config.infoStep > 0 && ['info', 'selection', 'bidding'].includes(v.phase)) {
    const offer = me.infoOffers.find((o) => o.to === me.id && o.status === 'pending');
    if (offer) {
      const worthIt = !me.inspected.some((i) => i.doorId === offer.doorId) && offer.price <= Math.min(me.spendable, 4);
      return { type: 'answerInfo', offerId: offer.id, accept: worthIt && random() < 0.7 };
    }
    if (me.inspected.length && !me.infoOffers.some((o) => o.from === me.id) && random() < 0.4) {
      return { type: 'offerInfo', to: pick(others).id, doorId: pick(me.inspected).doorId, price: 1 + upTo(3) };
    }
  }

  switch (v.phase) {
    case 'trade':
      return trade() ?? (self.done ? null : { type: 'done' });
    case 'info': {
      if (self.done || (v.turnPlayerId && v.turnPlayerId !== me.id)) return null;
      const unseen = v.doors.filter((d) => !me.inspected.some((i) => i.doorId === d.id));
      if (unseen.length && me.specials.includes('info')) return { type: 'inspect', doorId: pick(unseen).id, useKey: true };
      const affordable = unseen.filter((d) => d.infoPrice <= Math.min(me.spendable, 5));
      if (affordable.length && !me.paidInspectionUsed && random() < 0.6) {
        return { type: 'inspect', doorId: pick(affordable).id, useKey: false };
      }
      if (me.specials.includes('block')) {
        const target = pick(others);
        const open = v.doors.filter((d) => !blocked(target.id).includes(d.id));
        if (open.length > 1) return { type: 'block', targetId: target.id, doorId: pick(open).id };
      }
      return { type: 'done' };
    }
    case 'selection':
    case 'bidding': {
      const mine = v.blocks.find((b) => b.target === me.id && !b.cancelled);
      if (mine && me.specials.includes('protection')) return { type: 'protect', blockId: mine.id };
      if (v.turnPlayerId !== me.id) return null;
      const { turnId } = v;
      const open = v.doors.filter((d) => !blocked(me.id).includes(d.id) && d.id !== self.doorId);
      const useFreeEntry = me.specials.includes('freeEntry');
      const budget = Math.ceil(me.spendable / roundsLeft);
      if (v.phase === 'selection') return { type: 'select', doorId: pick(open).id, bid: upTo(budget), useFreeEntry, turnId };
      const top = Math.max(...v.players.filter((p) => p.doorId === self.doorId).map((p) => p.bid));
      if (self.bid < top) {
        const match = top - self.bid;
        if (match <= Math.min(budget, me.spendable)) return { type: 'raise', amount: random() < 0.5 && match < me.spendable ? top + 1 : top, turnId };
        const refunded = me.spendable + self.bid - (useFreeEntry ? 0 : v.config.entryFee);
        if (open.length && refunded >= 0 && random() < 0.6) {
          return { type: 'switch', doorId: pick(open).id, bid: upTo(Math.min(refunded, budget)), useFreeEntry, turnId };
        }
      }
      return { type: 'pass', turnId };
    }
    case 'negotiation': {
      const t = trade();
      if (t) return t;
      if (!me.group || self.done) return null;
      if (!me.group.messages.some((m) => m.playerId === me.id)) return { type: 'chat', text: 'نتقاسم؟' };
      return { type: 'done' };
    }
    case 'decision':
      return me.group && !me.group.decision ? { type: 'decide', decision: random() < 0.65 ? 'split' : 'take' } : null;
    case 'keyVote': {
      const group = v.groups.find((g) => g.playerIds.includes(me.id));
      if (group?.outcome !== 'split' || me.group!.votes[me.id]) return null;
      return { type: 'voteKey', playerId: random() < 0.8 ? group.playerIds[0]! : me.id };
    }
    case 'reveal':
    case 'results':
      return self.done ? null : { type: 'done' };
    default:
      return null;
  }
}
