import { useState } from 'react';
import { SPECIAL_KINDS, type GameView, type SpecialKind, type Trade, type TradeSide } from '../../shared/types';
import { SpecialIcon } from './art';
import { send } from './net';
import { keysText, num, SPECIALS } from './text';
import { byId, Name, Person, Sheet, Stepper } from './ui';

const STATUS = { pending: 'في الانتظار', accepted: 'تمت الصفقة', declined: 'رُفض العرض', cancelled: 'أُلغي العرض' } as const;

function Side({ side }: { side: TradeSide }) {
  return (
    <span className="side">
      {side.specials.map((k, i) => <span key={i} className="special-tag"><SpecialIcon kind={k} size={16} /> {SPECIALS[k].name}</span>)}
      {side.keys > 0 && <span>{keysText(side.keys)}</span>}
      {!side.specials.length && !side.keys && <span>لا شيء</span>}
    </span>
  );
}

export const incoming = (v: GameView) => v.me.trades.filter((t) => t.to === v.me.id && t.status === 'pending');

export function TradeSheet({ view, onClose }: { view: GameView; onClose: () => void }) {
  const { me } = view;
  const others = view.players.filter((p) => p.id !== me.id && !p.left);
  const [to, setTo] = useState('');
  const [give, setGive] = useState<TradeSide>({ specials: [], keys: 0 });
  const [want, setWant] = useState<TradeSide>({ specials: [], keys: 0 });
  const [busy, setBusy] = useState(false);

  const run = async (f: () => Promise<boolean>) => {
    setBusy(true);
    const ok = await f();
    setBusy(false);
    return ok;
  };
  const offer = () =>
    run(async () => {
      const ok = await send({ type: 'offerTrade', to, give, want });
      if (ok) {
        setGive({ specials: [], keys: 0 });
        setWant({ specials: [], keys: 0 });
      }
      return ok;
    });
  const empty = give.specials.length + want.specials.length === 0;

  return (
    <Sheet title="تبادل المفاتيح" onClose={onClose}>
      {incoming(view).map((t) => (
        <article key={t.id} className="offer">
          <Person player={byId(view, t.from)} me={me.id} />
          <p>يعطيك <Side side={t.give} /> مقابل <Side side={t.want} /></p>
          <div className="row">
            <button className="primary" disabled={busy} onClick={() => run(() => send({ type: 'answerTrade', tradeId: t.id, accept: true }))}>اقبل</button>
            <button className="secondary" disabled={busy} onClick={() => run(() => send({ type: 'answerTrade', tradeId: t.id, accept: false }))}>ارفض</button>
          </div>
        </article>
      ))}

      <h3>اعرض صفقة</h3>
      <label className="field">مع من؟
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="" disabled>اختر لاعبًا</option>
          {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <SideEditor title="تعطي" side={give} onChange={setGive} maxKeys={me.spendable} limit={(k) => me.specials.filter((x) => x === k).length} emptyText="ليس معك مفاتيح خاصة الآن. يمكنك الشراء بمفاتيحك العادية." />
      <SideEditor title="تأخذ" side={want} onChange={setWant} maxKeys={200} limit={() => 2} />
      {empty && <p className="hint">يجب أن تشمل الصفقة مفتاحًا خاصًا واحدًا على الأقل.</p>}
      <button className="primary" disabled={busy || !to || empty} onClick={offer}>أرسل العرض</button>

      {me.trades.length > 0 && (
        <>
          <h3>صفقاتك في هذه الجولة</h3>
          <ul className="plain">{me.trades.map((t) => <Row key={t.id} t={t} view={view} />)}</ul>
        </>
      )}
    </Sheet>
  );
}

function Row({ t, view }: { t: Trade; view: GameView }) {
  const mine = t.from === view.me.id;
  const other = byId(view, mine ? t.to : t.from);
  const [out, inn] = mine ? [t.give, t.want] : [t.want, t.give];
  return (
    <li className="trade-row">
      <span>مع <Name player={other} me={view.me.id} />: تعطي <Side side={out} /> وتأخذ <Side side={inn} /></span>
      <small>{STATUS[t.status]}</small>
      {mine && t.status === 'pending' && <button className="quiet" onClick={() => send({ type: 'cancelTrade', tradeId: t.id })}>ألغِ</button>}
    </li>
  );
}

function SideEditor(p: { title: string; side: TradeSide; onChange: (s: TradeSide) => void; maxKeys: number; limit: (k: SpecialKind) => number; emptyText?: string }) {
  const kinds = SPECIAL_KINDS.filter((k) => p.limit(k) > 0);
  const setCount = (kind: SpecialKind, n: number) =>
    p.onChange({ ...p.side, specials: [...p.side.specials.filter((k) => k !== kind), ...Array<SpecialKind>(n).fill(kind)] });
  return (
    <fieldset className="side-editor">
      <legend>{p.title}</legend>
      {kinds.length === 0 && <p className="hint">{p.emptyText}</p>}
      <div className="chips">
        {kinds.map((k) => {
          const n = p.side.specials.filter((x) => x === k).length;
          return (
            <button key={k} aria-pressed={n > 0} onClick={() => setCount(k, n >= p.limit(k) || p.side.specials.length >= 4 ? 0 : n + 1)}>
              <SpecialIcon kind={k} size={18} /> {SPECIALS[k].name}{n > 1 && ` × ${num(n)}`}
            </button>
          );
        })}
      </div>
      <div className="setting"><span>مفاتيح عادية</span><Stepper label={`${p.title}: مفاتيح عادية`} value={p.side.keys} min={0} max={p.maxKeys} onChange={(keys) => p.onChange({ ...p.side, keys })} /></div>
    </fieldset>
  );
}
