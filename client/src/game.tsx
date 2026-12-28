import { useEffect, useRef, useState } from 'react';
import { applyEvent } from '../../shared/economy';
import type { GameView, LogEntry } from '../../shared/types';
import { Avatar, KeyIcon, SpecialIcon } from './art';
import { BiddingDock, InfoDock, SelectionDock, useSender } from './dock';
import { InfoOffers, offersToMe, SellSheet } from './info';
import { Market } from './market';
import { Negotiation } from './negotiation';
import { leave, notify } from './net';
import { Curtain, WaitingFor } from './pace';
import { EVENTS, num, OUTCOMES, pct, PHASES, signedPct, SPECIALS } from './text';
import { incoming, TradeSheet } from './trade';
import { Tutorial } from './tutorial';
import { byId, Name, rankOf, Sheet, useSecondsLeft } from './ui';
import { Leaderboard, Results, RoundDoors } from './results';

export function Game({ view, endsAt, opensAt }: { view: GameView; endsAt: number | null; opensAt: number }) {
  const { me, phase } = view;
  const [selected, setSelected] = useState<number | null>(null);
  const [sheet, setSheet] = useState<'trade' | 'board' | 'learn' | null>(null);
  const [selling, setSelling] = useState<number | null>(null);
  const paused = (useSecondsLeft(opensAt) ?? 0) > 0;
  const left = useSecondsLeft(endsAt);
  // While the curtain is down the clock still shows the full time.
  const seconds = left === null ? null : Math.min(left, Math.ceil((view.phaseMs ?? Infinity) / 1000));
  const myTurn = view.turnPlayerId === me.id;
  const canTrade = view.config.specialKeys && (phase === 'trade' || phase === 'negotiation');
  const offers = incoming(view);
  const newestOffer = offers.at(-1)?.id;
  const newestInfo = offersToMe(view).at(-1)?.id;
  const market = phase === 'info' || phase === 'selection' || phase === 'bidding';
  const clear = () => setSelected(null);

  useEffect(clear, [phase, view.turnId]);
  useEffect(() => { if (sheet === 'trade' && !canTrade) setSheet(null); }, [canTrade, sheet]);
  useEffect(() => { if (!market) setSelling(null); }, [market]);
  useEffect(() => { if (newestInfo) notify('وصلك عرض لشراء معلومة.'); }, [newestInfo]);
  // Announce a card the moment it is seen, but not again after a reload.
  const seen = useRef(me.inspected.map((i) => `${view.round}-${i.doorId}`));
  useEffect(() => {
    const fresh = me.inspected.find((i) => !seen.current.includes(`${view.round}-${i.doorId}`));
    seen.current = me.inspected.map((i) => `${view.round}-${i.doorId}`);
    if (fresh) notify(`الباب ${num(fresh.doorId)}: ${EVENTS[fresh.card.event].name}. نتيجته ${signedPct(applyEvent(view.doors.find((d) => d.id === fresh.doorId)!.value, fresh.card.event))}.`);
  }, [view.round, me.inspected.length]);
  useEffect(() => { if (myTurn) navigator.vibrate?.(80); }, [myTurn, view.turnId]);
  useEffect(() => { if (newestOffer) notify('وصلك عرض تبادل.'); }, [newestOffer]);
  // Braces matter: newer browsers return a promise here, which React would treat as a cleanup function.
  useEffect(() => { window.scrollTo({ top: 0 }); }, [phase]);

  // Scores are settled when the doors start opening; hide them until every door is open.
  const last = view.history.at(-1);
  const finalBid = (id: string) => last!.doors.flatMap((d) => d.bids).find((b) => b.playerId === id)?.bid ?? 0;
  const shown = phase === 'reveal' ? { ...view, players: view.players.map((p) => ({ ...p, bid: finalBid(p.id), score: p.score - last!.net[p.id]! })) } : view;
  const names = PHASES[phase as keyof typeof PHASES];

  return (
    <div className="game">
      <header className="top">
        <div className="top-line">
          <span>الجولة {num(view.round)} من {num(view.config.rounds)}</span>
          <button className="quiet" onClick={() => setSheet('board')}>ترتيبك: {num(rankOf(shown, byId(shown, me.id)))} من {num(view.players.length)}</button>
        </div>
        <div className="phase">
          <div><h1>{names.name}</h1><p>{names.hint}</p></div>
          {seconds !== null && <span className={`timer${seconds <= 10 ? ' hurry' : ''}`} role="timer" aria-label={`الوقت المتبقي ${num(seconds)} ثانية`}>{num(seconds)}</span>}
        </div>
        <WaitingFor view={view} />
        {view.turnPlayerId && <Turns view={view} />}
      </header>

      <main className={`stage${phase === 'reveal' ? ' dusk' : ''}`}>
        {market && <><Ticker view={view} /><Market view={view} selected={selected} onSelect={setSelected} onSell={view.config.infoStep > 0 ? setSelling : undefined} /></>}
        {phase === 'trade' && <TradeIntro view={view} open={() => setSheet('trade')} />}
        {(phase === 'negotiation' || phase === 'decision' || phase === 'keyVote') && <Negotiation view={view} />}
        {phase === 'reveal' && <Reveal view={shown} endsAt={endsAt} />}
        {phase === 'results' && <Results view={view} />}
      </main>

      <footer className="dock">
        {market && (
          <div className="controls">
            <InfoOffers view={view} />
            <Blocked view={view} />
            {phase === 'info' && <InfoDock view={view} selected={selected} clear={clear} />}
            {phase === 'selection' && <SelectionDock view={view} selected={selected} clear={clear} />}
            {phase === 'bidding' && <BiddingDock view={view} selected={selected} clear={clear} />}
          </div>
        )}
        <div className="wallet">
          {phase === 'reveal' ? (
            <span className="keys"><KeyIcon /> نتيجتك تظهر بعد فتح الأبواب</span>
          ) : (
            <>
              <span className="keys"><KeyIcon /> <b>{num(me.keys + me.invested)}</b></span>
              <span>{num(me.spendable)} متاح</span>
              {me.escrow + me.invested > 0 && <span>{num(me.escrow + me.invested)} في الباب</span>}
              {me.reserve > 0 && <span>{num(me.reserve)} محجوز</span>}
            </>
          )}
          {me.specials.map((k, i) => <span key={i} className="special-tag" title={SPECIALS[k].effect}><SpecialIcon kind={k} size={16} /> {SPECIALS[k].name}</span>)}
          {canTrade && <button className="secondary" onClick={() => setSheet('trade')}>تبادل{offers.length > 0 && <b className="badge">{num(offers.length)}</b>}</button>}
        </div>
      </footer>

      {paused && <Curtain view={shown} />}
      {market && selling !== null && me.inspected.some((i) => i.doorId === selling) && <SellSheet view={view} doorId={selling} onClose={() => setSelling(null)} />}
      {sheet === 'trade' && <TradeSheet view={view} onClose={() => setSheet(null)} />}
      {sheet === 'learn' && <Tutorial config={view.config} onClose={() => setSheet(null)} />}
      {sheet === 'board' && (
        <Sheet title="الترتيب" onClose={() => setSheet(null)}>
          <p className="hint">{view.history.length > (phase === 'reveal' ? 1 : 0) ? 'مفاتيح كل لاعب في نهاية آخر جولة.' : 'يبدأ الجميع بنفس عدد المفاتيح.'}</p>
          <Leaderboard view={shown} />
          {(phase === 'reveal' ? view.history.slice(0, -1) : view.history).map((r) => <details key={r.round}><summary>الجولة {num(r.round)}</summary><RoundDoors view={view} record={r} /></details>)}
          <div className="row">
            <button className="secondary" onClick={() => setSheet('learn')}>شرح اللعبة</button>
            <button className="quiet" onClick={() => confirm('إن غادرت فسيُلعب دورك تلقائيًا. هل تريد المغادرة؟') && leave()}>مغادرة اللعبة</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Turns({ view }: { view: GameView }) {
  return (
    <ol className="turns" aria-label="ترتيب الأدوار">
      {view.order.map((id) => {
        const p = byId(view, id);
        return <li key={id} className={`${id === view.turnPlayerId ? 'now' : ''}${p.connected ? '' : ' away'}`} title={p.name}><Avatar id={p.avatar} size={30} /></li>;
      })}
    </ol>
  );
}

/** Special keys just played, in one line. Bids show on the doors themselves. */
function Ticker({ view }: { view: GameView }) {
  const e = view.log.findLast((x) => x.kind !== 'bid');
  return e ? <p className="ticker" aria-live="polite"><Event e={e} view={view} /></p> : null;
}

function Event({ e, view }: { e: Exclude<LogEntry, { kind: 'bid' }>; view: GameView }) {
  const who = (id: string) => <b><Name player={byId(view, id)} me={view.me.id} /></b>;
  switch (e.kind) {
    case 'block':
      return <>{who(e.by)}: حظر الباب {num(e.doorId)} على {who(e.target)}.</>;
    case 'protect':
      return <>{who(e.by)}: إلغاء حظر الباب {num(e.doorId)} بمفتاح حماية.</>;
    case 'freeEntry':
      return <>{who(e.by)}: استعمال دخول مجاني.</>;
  }
}

function Blocked({ view }: { view: GameView }) {
  const { run, busy } = useSender();
  const mine = view.blocks.filter((b) => b.target === view.me.id && !b.cancelled);
  if (!mine.length) return null;
  return (
    <>
      {mine.map((b) => (
        <div key={b.id} className="row alert">
          <span>الباب {num(b.doorId)} محظور عليك بمفتاح <Name player={byId(view, b.by)} me={view.me.id} />.</span>
          {view.me.specials.includes('protection') && <button className="secondary" disabled={busy} onClick={() => run({ type: 'protect', blockId: b.id })}><SpecialIcon kind="protection" size={18} /> ألغِ الحظر</button>}
        </div>
      ))}
    </>
  );
}

function TradeIntro({ view, open }: { view: GameView; open: () => void }) {
  const { run } = useSender();
  return (
    <section className="panel">
      <h2>هل تريد بيع مفتاح أو شراءه؟</h2>
      <p>{view.me.specials.length ? 'معك مفاتيح خاصة يمكنك بيعها أو مبادلتها أو الاحتفاظ بها لهذه الجولة.' : 'ليس معك مفاتيح خاصة، لكن يمكنك أن تعرض شراء مفتاح من لاعب آخر.'}</p>
      <div className="row">
        <button className="primary" onClick={open}>افتح التبادل</button>
        {byId(view, view.me.id).done ? <p className="hint">أنت جاهز.</p> : <button className="secondary" onClick={() => run({ type: 'done' })}>انتهيت من التبادل</button>}
      </div>
    </section>
  );
}

/** Opens the doors one by one. Progress follows the server clock, so late arrivals are in step. */
function Reveal({ view, endsAt }: { view: GameView; endsAt: number | null }) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const t = setInterval(() => redraw((n) => n + 1), 150);
    return () => clearInterval(t);
  }, []);
  const { run } = useSender();
  const { doors } = view.history.at(-1)!;
  const total = view.phaseMs ?? 0;
  const elapsed = endsAt === null ? total : total - (endsAt - performance.now());
  const pace = Math.min(1900, (total * 0.8) / doors.length);
  const count = Math.max(0, Math.min(doors.length, Math.floor(elapsed / pace)));
  const latest = count > 0 ? doors[count - 1]! : null;
  return (
    <>
      <p className="ticker big" aria-live="polite">
        {latest ? <>الباب {num(latest.doorId)}: <b>{EVENTS[latest.card.event].name}</b>، من {pct(latest.base)} إلى {signedPct(latest.finalValue)}. {OUTCOMES[latest.outcome]}.</> : 'لحظة الحقيقة…'}
      </p>
      <Market view={view} opened={doors.slice(0, count)} current={latest?.doorId ?? null} />
      {count === doors.length && !byId(view, view.me.id).done && <button className="primary" onClick={() => run({ type: 'done' })}>إلى النتائج</button>}
    </>
  );
}
