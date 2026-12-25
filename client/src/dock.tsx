import { useEffect, useState } from 'react';
import type { GameView } from '../../shared/types';
import { SpecialIcon } from './art';
import { send } from './net';
import { keysText, num } from './text';
import { byId, Sheet, Stepper } from './ui';

interface Props {
  view: GameView;
  selected: number | null;
  clear: () => void;
}

/** Sends one action at a time so a double tap cannot fire twice. */
export function useSender() {
  const [busy, setBusy] = useState(false);
  const run = async (...args: Parameters<typeof send>) => {
    if (busy) return false;
    setBusy(true);
    const ok = await send(...args);
    setBusy(false);
    return ok;
  };
  return { busy, run };
}

export function InfoDock({ view, selected, clear }: Props) {
  const { me, config } = view;
  const { busy, run } = useSender();
  const [blocking, setBlocking] = useState(false);
  const done = byId(view, me.id).done;
  const market = config.infoStep > 0;
  const door = view.doors.find((d) => d.id === selected);
  const price = door?.infoPrice ?? config.infoCost;
  const seen = me.inspected.some((i) => i.doorId === selected);
  const canPay = !me.paidInspectionUsed && me.spendable >= price;
  const hasKey = me.specials.includes('info');
  if (market && view.turnPlayerId !== me.id) {
    const passed = view.order.indexOf(me.id) < view.order.indexOf(view.turnPlayerId!);
    return <p>{me.inspected.length ? 'اضغط «بِع نظرة» على الباب إن أردت بيع ما رأيت.' : passed ? 'انتهى دورك. راقب الأسعار، أو انتظر عرضًا من لاعب رأى بطاقة.' : 'دورك قادم. كل نظرة على باب ترفع ثمن النظرة التالية.'}</p>;
  }

  return (
    <>
      {selected === null || seen ? (
        <p>{seen ? 'رأيت هذه البطاقة. اختر بابًا آخر أو أكمل.' : canPay || hasKey ? market ? <><b>دورك!</b> اضغط على باب لترى بطاقته سرًّا.</> : 'اضغط على باب لترى بطاقته سرًّا.' : 'استعملت معلومة هذه الجولة.'}</p>
      ) : (
        <div className="row">
          <button className="primary" disabled={busy || !canPay} onClick={() => run({ type: 'inspect', doorId: selected, useKey: false }).then(clear)}>
            {me.paidInspectionUsed ? 'اشتريت معلومة بالفعل' : me.spendable < price ? `الثمن ${keysText(price)}، ومفاتيحك لا تكفي` : `اكشف الباب ${num(selected)} (${price ? keysText(price) : 'مجانًا'})`}
          </button>
          {hasKey && <button className="secondary" disabled={busy} onClick={() => run({ type: 'inspect', doorId: selected, useKey: true }).then(clear)}><SpecialIcon kind="info" /> استعمل مفتاح المعلومة</button>}
        </div>
      )}
      <div className="row">
        {me.specials.includes('block') && <button className="secondary" onClick={() => setBlocking(true)}><SpecialIcon kind="block" /> احظر لاعبًا</button>}
        {done ? <p className="hint">أنت جاهز.</p> : <button className={canPay || hasKey ? 'quiet' : 'primary'} disabled={busy} onClick={() => run({ type: 'done' })}>{market && !me.paidInspectionUsed ? 'تخطَّ' : 'انتهيت'}</button>}
      </div>
      {blocking && <BlockSheet view={view} onClose={() => setBlocking(false)} />}
    </>
  );
}

function BlockSheet({ view, onClose }: { view: GameView; onClose: () => void }) {
  const [target, setTarget] = useState('');
  const [door, setDoor] = useState<number | null>(null);
  const { busy, run } = useSender();
  return (
    <Sheet title="احظر لاعبًا من باب" onClose={onClose}>
      <p>يظهر الحظر للجميع، ويمكن لصاحبه إلغاؤه بمفتاح حماية.</p>
      <label className="field">اللاعب
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="" disabled>اختر لاعبًا</option>
          {view.players.filter((p) => p.id !== view.me.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <fieldset className="side-editor"><legend>الباب</legend>
        <div className="chips">{view.doors.map((d) => <button key={d.id} aria-pressed={door === d.id} onClick={() => setDoor(d.id)}>{num(d.id)}</button>)}</div>
      </fieldset>
      <button className="primary" disabled={busy || !target || door === null} onClick={async () => { if (await run({ type: 'block', targetId: target, doorId: door! })) onClose(); }}>استعمل مفتاح الحظر</button>
    </Sheet>
  );
}

function FreeEntry({ view, on, set }: { view: GameView; on: boolean; set: (b: boolean) => void }) {
  if (!view.me.specials.includes('freeEntry')) return null;
  return <label className="switch"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><SpecialIcon kind="freeEntry" size={18} /> دخول مجاني</label>;
}

export function SelectionDock({ view, selected, clear }: Props) {
  const { me, config, turnId } = view;
  const [bid, setBid] = useState(0);
  const [free, setFree] = useState(false);
  const { busy, run } = useSender();
  if (view.turnPlayerId !== me.id) return byId(view, me.id).doorId === null ? <p>دورك قادم. فكّر في بابك.</p> : <p>أنت أمام الباب {num(byId(view, me.id).doorId!)}.</p>;
  const useFreeEntry = free && me.specials.includes('freeEntry');
  const max = me.spendable + (useFreeEntry ? config.entryFee : 0);
  if (selected === null) return <p><b>دورك!</b> اضغط على الباب الذي تريده.</p>;
  return (
    <>
      <div className="row">
        <span>عرضك الأول</span>
        <Stepper label="عرضك الأول" value={Math.min(bid, max)} min={0} max={max} onChange={setBid} />
        <FreeEntry view={view} on={free} set={setFree} />
      </div>
      <button className="primary" disabled={busy} onClick={() => run({ type: 'select', doorId: selected, bid: Math.min(bid, max), useFreeEntry, turnId }).then(clear)}>
        قف أمام الباب {num(selected)} {useFreeEntry ? '(دخول مجاني)' : `(الرسوم ${keysText(config.entryFee)})`}
      </button>
    </>
  );
}

export function BiddingDock({ view, selected, clear }: Props) {
  const { me, config, turnId } = view;
  const { busy, run } = useSender();
  const self = byId(view, me.id);
  const rivals = view.players.filter((p) => p.doorId === self.doorId && p.id !== me.id);
  const best = Math.max(-1, ...rivals.map((p) => p.bid));
  const leading = self.bid >= best;
  const max = me.escrow + me.spendable;
  const min = Math.min(self.bid + 1, max);
  const [bid, setBid] = useState(0);
  const [free, setFree] = useState(false);
  const moving = selected !== null && selected !== self.doorId;
  // Start from the bid that takes the lead whenever the situation changes.
  useEffect(() => setBid(moving ? 0 : Math.min(max, Math.max(best, self.bid) + 1)), [turnId, moving, best, self.bid, max]);

  const standing = self.bid === best ? 'أنت متعادل على الصدارة.' : leading ? 'أنت صاحب أعلى عرض.' : `أعلى عرض على بابك ${num(best)}.`;
  const auto = (
    <label className="switch"><input type="checkbox" checked={me.autoPass} disabled={busy} onChange={(e) => run({ type: 'autoPass', on: e.target.checked })} />مرّر أدواري حتى يلحق بي أحد</label>
  );
  if (view.turnPlayerId !== me.id) return <><p>{standing}</p>{auto}</>;

  const pass = <button className="secondary" disabled={busy} onClick={() => run({ type: 'pass', turnId }).then(clear)}>مرّر</button>;
  if (moving) {
    if (leading) return <><p>لا يمكنك ترك بابك وعرضك هو الأعلى.</p><div className="row">{pass}<button className="quiet" onClick={clear}>عد إلى بابك</button></div></>;
    const useFreeEntry = free && me.specials.includes('freeEntry');
    const room = max - (useFreeEntry ? 0 : config.entryFee);
    if (room < 0) return <><p>مفاتيحك المتاحة لا تكفي رسوم باب جديد.</p><div className="row">{pass}<button className="quiet" onClick={clear}>عد إلى بابك</button></div></>;
    const value = Math.min(bid, room);
    return (
      <>
        <div className="row"><span>عرضك على الباب {num(selected)}</span><Stepper label="عرضك الجديد" value={value} min={0} max={room} onChange={setBid} /><FreeEntry view={view} on={free} set={setFree} /></div>
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => run({ type: 'switch', doorId: selected, bid: value, useFreeEntry, turnId }).then(clear)}>
            انتقل {useFreeEntry ? '(دخول مجاني)' : `(الرسوم ${keysText(config.entryFee)})`}
          </button>
          <button className="quiet" onClick={clear}>عد إلى بابك</button>
        </div>
      </>
    );
  }
  const value = Math.min(Math.max(bid, min), max);
  return (
    <>
      <p><b>دورك!</b> {standing}</p>
      {me.spendable > 0 ? (
        <div className="row">
          <Stepper label="عرضك الجديد" value={bid} min={min} max={max} onChange={setBid} />
          <button className="primary" disabled={busy} onClick={() => run({ type: 'raise', amount: value, turnId })}>ارفع إلى {num(value)}</button>
          {pass}
        </div>
      ) : (
        <div className="row"><span className="hint">لم يبق معك مفاتيح متاحة للرفع.</span>{pass}</div>
      )}
      {!leading && <p className="hint">أو اضغط على باب آخر لتنتقل إليه.</p>}
      {auto}
    </>
  );
}
