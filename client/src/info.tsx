import { useState, type ReactNode } from 'react';
import { applyEvent } from '../../shared/economy';
import type { GameView, InfoOffer } from '../../shared/types';
import { EventIcon } from './art';
import { useSender } from './dock';
import { notify } from './net';
import { EVENTS, keysText, num, signedPct } from './text';
import { byId, Name, Person, Sheet, Stepper } from './ui';

export const offersToMe = (view: GameView) => view.me.infoOffers.filter((o) => o.to === view.me.id && o.status === 'pending');
export const priceText = (n: number) => (n ? keysText(n) : 'مجانًا');

/** Who is selling, which door, how much: buy the look, or not. */
export function OfferCard({ view, offer, children }: { view: GameView; offer: InfoOffer; children?: ReactNode }) {
  const { busy, run } = useSender();
  const { me } = view;
  const known = me.inspected.some((i) => i.doorId === offer.doorId);
  const short = me.spendable < offer.price;
  return (
    <div className="offer info-offer">
      <div className="offer-head"><span>عرض من</span><Person player={byId(view, offer.from)} me={me.id} size={34} />{children}</div>
      <p>نظرة على بطاقة <b>الباب {num(offer.doorId)}</b> مقابل <b>{priceText(offer.price)}</b></p>
      {(known || short) && <p className="hint">{known ? 'تعرف هذه البطاقة بالفعل.' : 'مفاتيحك المتاحة لا تكفي.'}</p>}
      <div className="row">
        <button className="buy" disabled={busy || known || short} onClick={() => run({ type: 'answerInfo', offerId: offer.id, accept: true })}>اشترِ</button>
        <button className="secondary" disabled={busy} onClick={() => run({ type: 'answerInfo', offerId: offer.id, accept: false })}>لا</button>
      </div>
    </div>
  );
}

/** Phones: the oldest waiting offer sits above the controls; wide screens list all of them in the side panel. */
export function InfoOffers({ view }: { view: GameView }) {
  const offers = offersToMe(view);
  const offer = offers[0];
  return offer ? <div className="narrow"><OfferCard key={offer.id} view={view} offer={offer}>{offers.length > 1 && <small>١ من {num(offers.length)}</small>}</OfferCard></div> : null;
}

export const STATUS: Record<InfoOffer['status'], string> = { pending: 'في انتظار الرد', accepted: 'بيعت', declined: 'رُفض', cancelled: 'أُلغي' };

export function SellSheet({ view, doorId, onClose }: { view: GameView; doorId: number; onClose: () => void }) {
  const { me } = view;
  const door = view.doors.find((d) => d.id === doorId)!;
  const { event } = me.inspected.find((i) => i.doorId === doorId)!.card;
  const [to, setTo] = useState('');
  const [price, setPrice] = useState(Math.max(1, door.infoPrice - Math.ceil(view.config.infoStep / 2)));
  const { busy, run } = useSender();
  const sent = me.infoOffers.filter((o) => o.from === me.id && o.doorId === doorId);
  const offer = async () => {
    if (!(await run({ type: 'offerInfo', to, doorId, price }))) return;
    notify(`أُرسل عرضك إلى ${byId(view, to).name}.`);
    onClose();
  };
  return (
    <Sheet title={`بِع نظرة على الباب ${num(doorId)}`} onClose={onClose}>
      <p>بطاقته: <span className={`event-tag ${event}`}><EventIcon kind={event} size={18} /> {EVENTS[event].name} {signedPct(applyEvent(door.value, event))}</span>. من يشتري يرى البطاقة نفسها، فلا يمكنك خداعه بها.</p>
      <fieldset className="side-editor"><legend>المشتري</legend>
        <div className="chips">{view.players.filter((p) => p.id !== me.id).map((p) => <button key={p.id} aria-pressed={to === p.id} onClick={() => setTo(p.id)}><Person player={p} me={me.id} size={26} /></button>)}</div>
      </fieldset>
      <div className="row"><span>الثمن</span><Stepper label="ثمن النظرة" value={price} min={0} max={1000} onChange={setPrice} />{view.phase === 'info' && <span className="hint">ثمنها من السوق الآن {num(door.infoPrice)}.</span>}</div>
      <button className="primary" disabled={busy || !to} onClick={offer}>{to ? 'أرسل العرض' : 'اختر المشتري'}</button>
      {sent.length > 0 && (
        <ul className="sent">
          {sent.map((o) => (
            <li key={o.id} className="row">
              <Name player={byId(view, o.to)} me={me.id} /><span>{priceText(o.price)}</span><small>{STATUS[o.status]}</small>
              {o.status === 'pending' && <button className="quiet" disabled={busy} onClick={() => run({ type: 'cancelInfo', offerId: o.id })}>ألغِ</button>}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
