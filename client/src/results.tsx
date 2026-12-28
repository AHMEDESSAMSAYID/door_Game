import type { GameView, RoundRecord } from '../../shared/types';
import { Avatar, EventIcon, SpecialIcon } from './art';
import { useSender } from './dock';
import { EVENTS, keysText, num, OUTCOMES, pct, signed, signedPct, SPECIALS } from './text';
import { byId, Name, Person, ranked, rankOf } from './ui';

export function Leaderboard({ view, delta }: { view: GameView; delta?: Record<string, number> }) {
  return (
    <ol className="board">
      {ranked(view).map((p) => (
        <li key={p.id} className={p.id === view.me.id ? 'me' : ''}>
          <b className="rank">{num(rankOf(view, p))}</b>
          <Person player={p} me={view.me.id} />
          {delta && <small className={delta[p.id]! > 0 ? 'gain' : delta[p.id]! < 0 ? 'loss' : ''}>{signed(delta[p.id] ?? 0)}</small>}
          <b className="score">{num(p.score)}</b>
        </li>
      ))}
    </ol>
  );
}

/** What happened at every door in one round. */
export function RoundDoors({ view, record }: { view: GameView; record: RoundRecord }) {
  return (
    <ul className="round-doors">
      {record.doors.map((d) => (
        <li key={d.doorId}>
          <div className="round-door">
            <b>باب {num(d.doorId)}</b>
            <span className={`event-tag ${d.card.event}`}><EventIcon kind={d.card.event} size={16} /> {EVENTS[d.card.event].name}</span>
            <span>من {pct(d.base)} إلى <b>{signedPct(d.finalValue)}</b></span>
          </div>
          <small>{OUTCOMES[d.outcome]}</small>
          {d.bids.length > 0 && (
            <div className="people">
              {[...d.bids].sort((a, b) => b.bid - a.bid).map(({ playerId, bid }) => (
                <span key={playerId} className={`mini${d.winners.includes(playerId) ? ' won' : ''}`}>
                  <Avatar id={byId(view, playerId).avatar} size={20} /> <Name player={byId(view, playerId)} me={view.me.id} />
                  <small>
                    عرض {num(bid)}
                    {d.decisions[playerId] && (d.decisions[playerId] === 'take' ? '، استحواذ' : '، تقاسم')}
                    {d.payouts[playerId] !== undefined && `، ${signed(d.payouts[playerId]!)}`}
                  </small>
                </span>
              ))}
            </div>
          )}
          {d.card.special && (
            <small className="key-note"><SpecialIcon kind={d.card.special} size={16} /> مفتاح {SPECIALS[d.card.special].name}: {d.keyTo ? <><Name player={byId(view, d.keyTo)} me={view.me.id} />{d.keyAgreed && ' (بالاتفاق)'}</> : 'لم يأخذه أحد'}</small>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Results({ view }: { view: GameView }) {
  const record = view.history.at(-1)!;
  const { me } = view;
  const mine = record.net[me.id]!;
  const spend = record.spend[me.id]!;
  const { run } = useSender();
  const last = view.round === view.config.rounds;
  const waiting = view.players.filter((p) => p.connected && !p.done).length;
  return (
    <div className="results">
      <section className="panel mine-summary">
        <h2>{mine === 0 ? 'لم تتغيّر مفاتيحك' : <>{mine > 0 ? 'زادت' : 'نقصت'} مفاتيحك {num(Math.abs(mine))}</>}</h2>
        <dl className="facts">
          <div><dt>{spend.bid ? `استثمرت ${num(spend.bid)}` : 'لم تستثمر'}</dt><dd className={spend.gain < 0 ? 'loss' : ''}>{signed(spend.gain)}</dd></div>
          <div><dt>رسوم الدخول</dt><dd>{signed(-spend.entry)}</dd></div>
          {spend.info > 0 && <div><dt>شراء معلومات من السوق</dt><dd>{signed(-spend.info)}</dd></div>}
          {spend.tradeNet !== 0 && <div><dt>بيع وشراء مع اللاعبين</dt><dd>{signed(spend.tradeNet)}</dd></div>}
          <div><dt>معك الآن</dt><dd>{keysText(me.keys)}</dd></div>
        </dl>
        {byId(view, me.id).done
          ? <p className="hint">أنت جاهز. بقي {num(waiting)}.</p>
          : <button className="primary" onClick={() => run({ type: 'done' })}>{last ? 'اعرض الفائز' : 'جاهز للجولة التالية'}</button>}
      </section>
      <section className="panel"><h2>الترتيب</h2><Leaderboard view={view} delta={record.net} /></section>
      <section className="panel"><h2>ماذا حدث؟</h2><RoundDoors view={view} record={record} /></section>
    </div>
  );
}
