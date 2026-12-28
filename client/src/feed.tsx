import { useEffect, useRef } from 'react';
import type { GameView, LogEntry } from '../../shared/types';
import { Avatar } from './art';
import { offersToMe, OfferCard, priceText, STATUS } from './info';
import { notify } from './net';
import { useSender } from './dock';
import { Names } from './pace';
import { count, num } from './text';
import { incoming } from './trade';
import { byId, Name, Person } from './ui';

export const waitingOffers = (view: GameView) => offersToMe(view).length + incoming(view).length;

function what(e: LogEntry, view: GameView): { by: string; text: React.ReactNode; quiet?: boolean } {
  switch (e.kind) {
    case 'bid': {
      const { playerId: by, doorId, amount, kind } = e.entry;
      const door = `الباب ${num(doorId)}`;
      if (kind === 'pass') return { by, text: 'تمرير', quiet: true };
      if (kind === 'raise') return { by, text: <>رفع إلى <b>{num(amount)}</b> على {door}</> };
      if (kind === 'switch') return { by, text: <>انتقال إلى {door} بعرض <b>{num(amount)}</b></> };
      return { by, text: <>وقوف أمام {door} بعرض <b>{num(amount)}</b></> };
    }
    case 'block':
      return { by: e.by, text: <>حظر الباب {num(e.doorId)} على <Name player={byId(view, e.target)} me={view.me.id} /></> };
    case 'protect':
      return { by: e.by, text: <>إلغاء حظر الباب {num(e.doorId)} بمفتاح حماية</> };
    case 'freeEntry':
      return { by: e.by, text: 'استعمال دخول مجاني' };
  }
}

function Line({ e, view }: { e: LogEntry; view: GameView }) {
  const { by, text, quiet } = what(e, view);
  const player = byId(view, by);
  return (
    <span className={`event-line${quiet ? ' quiet-line' : ''}${by === view.me.id ? ' me' : ''}`}>
      <Avatar id={player.avatar} size={26} />
      <span><b><Name player={player} me={view.me.id} /></b>: {text}</span>
    </span>
  );
}

/** Newest first, with passes in a row folded into one entry so they do not bury the bids. */
function grouped(log: LogEntry[]): LogEntry[][] {
  const isPass = (e?: LogEntry) => e?.kind === 'bid' && e.entry.kind === 'pass';
  const groups: LogEntry[][] = [];
  for (const e of log) {
    const last = groups.at(-1);
    if (last && isPass(e) && isPass(last[0])) last.push(e);
    else groups.push([e]);
  }
  return groups.reverse();
}

/** Phones: the latest event in one line above the doors. The full list is one tap away. */
export function Ticker({ view }: { view: GameView }) {
  const last = view.log.at(-1);
  return last ? <p className="ticker narrow" aria-live="polite"><Line e={last} view={view} /></p> : null;
}

/** Tells a seller the moment a buyer answers. */
export function useAnswers(view: GameView) {
  const before = useRef(new Map(view.me.infoOffers.map((o) => [o.id, o.status])));
  useEffect(() => {
    for (const o of view.me.infoOffers) {
      if (o.from === view.me.id && before.current.get(o.id) === 'pending') {
        const text = `${byId(view, o.to).name}، الباب ${num(o.doorId)}`;
        if (o.status === 'accepted') notify(`بيعت نظرتك: ${text}. وصلك ${priceText(o.price)}.`);
        if (o.status === 'declined') notify(`رُفض عرضك: ${text}.`);
      }
    }
    before.current = new Map(view.me.infoOffers.map((o) => [o.id, o.status]));
  }, [view.me.infoOffers]);
}

/** Everything addressed to the player first, then what they sent, then what the table did. */
export function Feed({ view, openTrades }: { view: GameView; openTrades: () => void }) {
  const { me, config, phase } = view;
  const { busy, run } = useSender();
  const waiting = offersToMe(view);
  const trades = incoming(view);
  const answered = me.infoOffers.filter((o) => o.to === me.id && o.status !== 'pending').reverse();
  const sent = me.infoOffers.filter((o) => o.from === me.id).reverse();
  const looked = view.doors.filter((d) => (d.views ?? 0) > 0);
  const selling = config.infoStep > 0;
  return (
    <div className="feed">
      <section>
        <h2>عروض وصلتك {waiting.length + trades.length > 0 && <b className="badge">{num(waiting.length + trades.length)}</b>}</h2>
        {waiting.map((o) => <OfferCard key={o.id} view={view} offer={o} />)}
        {trades.map((t) => (
          <div key={t.id} className="offer info-offer">
            <Person player={byId(view, t.from)} me={me.id} />
            <p>يعرض عليك تبادل مفاتيح.</p>
            <button className="buy" onClick={openTrades}>شاهد العرض</button>
          </div>
        ))}
        {waiting.length + trades.length === 0 && <p className="hint">لا يوجد عرض ينتظر ردك.</p>}
        {answered.length > 0 && (
          <ul className="deals">
            {answered.map((o) => <li key={o.id}><Person player={byId(view, o.from)} me={me.id} size={26} /><span>الباب {num(o.doorId)}، {priceText(o.price)}</span><small className={o.status}>{o.status === 'accepted' ? 'اشتريت' : o.status === 'declined' ? 'رفضت' : 'لم يعد متاحًا'}</small></li>)}
          </ul>
        )}
      </section>
      {selling && (
        <section>
          <h2>عروض أرسلتها</h2>
          {sent.length === 0 ? (
            <p className="hint">لم ترسل عرضًا في هذه الجولة.{me.inspected.length > 0 && ['info', 'selection', 'bidding'].includes(phase) && ' اضغط «بِع نظرة» تحت الباب الذي رأيت بطاقته.'}</p>
          ) : (
            <ul className="deals">
              {sent.map((o) => (
                <li key={o.id}>
                  <Person player={byId(view, o.to)} me={me.id} size={26} /><span>الباب {num(o.doorId)}، {priceText(o.price)}</span><small className={o.status}>{STATUS[o.status]}</small>
                  {o.status === 'pending' && <button className="quiet" disabled={busy} onClick={() => run({ type: 'cancelInfo', offerId: o.id })}>ألغِ</button>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <section>
        <h2>ما حدث في هذه الجولة</h2>
        {view.log.length === 0 && looked.length === 0 && <p className="hint">لم يحدث شيء بعد. ستظهر هنا كل حركة على الأبواب، والأحدث أولًا.</p>}
        <ol className="events">
          {grouped(view.log).map((g) => (
            <li key={g[0]!.id}>
              {g.length === 1 ? <Line e={g[0]!} view={view} /> : <span className="event-line quiet-line"><span>تمرير: <Names view={view} ids={g.map((e) => (e.kind === 'bid' ? e.entry.playerId : ''))} /></span></span>}
            </li>
          ))}
          {looked.map((d) => <li key={`look-${d.id}`} className="hint">بطاقة الباب {num(d.id)}: {count(d.views!, { one: 'نظرة واحدة', two: 'نظرتان', few: 'نظرات', many: 'نظرة' })} من السوق</li>)}
        </ol>
      </section>
    </div>
  );
}
