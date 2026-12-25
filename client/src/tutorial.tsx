import { useState } from 'react';
import { DEFAULT_CONFIG, type GameConfig } from '../../shared/config';
import { SPECIAL_KINDS } from '../../shared/types';
import { Avatar, EventIcon, House, SpecialIcon } from './art';
import { keysText, num, pointsText, SPECIALS } from './text';
import { Sheet, Stepper } from './ui';

/** Small exercises, following the room's rules. Each one must be tried before moving on. */
export function Tutorial({ onClose, config = DEFAULT_CONFIG }: { onClose: () => void; config?: GameConfig }) {
  const STEPS = [Goal, Information, Bidding, Dilemma, ...(config.specialKeys ? [Specials] : []), Saving];
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const Step = STEPS[step]!;
  const last = step === STEPS.length - 1;
  return (
    <Sheet title="تعلّم اللعب" onClose={onClose}>
      <progress value={step + 1} max={STEPS.length} aria-label={`الخطوة ${num(step + 1)} من ${num(STEPS.length)}`} />
      <div className="lesson" key={step}><Step done={() => setTried(true)} config={config} /></div>
      <div className="row">
        <button className="primary" disabled={!tried && !last} onClick={() => { if (last) return onClose(); setStep(step + 1); setTried(false); }}>
          {last ? 'فهمت، هيا نلعب' : 'التالي'}
        </button>
        {step > 0 && <button className="quiet" onClick={() => { setStep(step - 1); setTried(true); }}>السابق</button>}
      </div>
    </Sheet>
  );
}

type StepProps = { done: () => void; config: GameConfig };

function Goal({ done }: StepProps) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <>
      <h3>الهدف: أكبر عدد من النقاط</h3>
      <p>لكل باب قيمة مكتوبة عليه. من يفوز بالباب يأخذ قيمته نقاطًا. اختر بابًا:</p>
      <div className="mini-street">
        {[[1, 20], [2, 30], [3, 40]].map(([id, value]) => (
          <button key={id} className="door-pick" aria-pressed={picked === id} onClick={() => { setPicked(id!); done(); }}>
            <House id={id!} /><b>{num(value!)}</b>
          </button>
        ))}
      </div>
      {picked && <p className="answer">الوقوف أمام أي باب يكلّفك مفتاحًا واحدًا لا يعود إليك. وفي كل جولة يجب أن تقف أمام باب.</p>}
    </>
  );
}

function Information({ done, config: { infoCost, infoStep } }: StepProps) {
  const [seen, setSeen] = useState(false);
  return (
    <>
      <h3>المعلومة سلاح</h3>
      <p>وراء كل باب بطاقة حدث تغيّر قيمته. يمكنك في كل جولة أن تدفع لترى بطاقة واحدة.{infoStep > 0 && ` أول من ينظر إلى الباب يدفع ${num(infoCost)}، والثاني ${num(infoCost + infoStep)}، والثالث ${num(infoCost + 2 * infoStep)}.`}</p>
      <div className="mini-street one"><House id={3} open={seen} inside={<EventIcon kind="recession" size={40} />} /></div>
      {seen
        ? <p className="answer">ركود! الباب الذي قيمته ٤٠ يساوي ٢٠ فقط. أنت وحدك تعرف، ولك أن تخبر الآخرين بالحقيقة أو بغيرها.{infoStep > 0 && ' ويمكنك أن تبيع نظرة مضمونة على البطاقة، بالثمن الذي تتفقان عليه.'}</p>
        : <button className="secondary" onClick={() => { setSeen(true); done(); }}>ادفع وانظر</button>}
    </>
  );
}

function Bidding({ done }: StepProps) {
  const [bid, setBid] = useState(3);
  const [sent, setSent] = useState<number | null>(null);
  return (
    <>
      <h3>زايد على الباب</h3>
      <p><Avatar id={3} size={28} /> كريم يعرض {keysText(5)} على بابك، وعرضك {num(3)}. ارفع عرضك:</p>
      <div className="row"><Stepper label="عرضك" value={bid} min={3} max={12} onChange={setBid} /><button className="secondary" disabled={bid === 3} onClick={() => { setSent(bid); done(); }}>ارفع العرض</button></div>
      {sent !== null && (
        <p className="answer">
          {sent > 5 ? `أنت الأعلى. إن لم يرفع أحد فستدفع ${keysText(sent)} وتفوز. ولا يمكنك ترك الباب ما دمت الأعلى.`
            : sent === 5 ? 'تعادلتما! إذا انتهت المزايدة هكذا فستتفاوضان على النقاط، وكل منكما يدفع عرضه.'
              : 'ما زال كريم أعلى. إن خسرت فسيعود إليك عرضك كاملًا، لكن رسوم الدخول لا تعود. ويمكنك الانتقال إلى باب آخر برسوم جديدة.'}
        </p>
      )}
    </>
  );
}

function Dilemma({ done }: StepProps) {
  const [mine, setMine] = useState<'split' | 'take' | null>(null);
  const [theirs, setTheirs] = useState<'split' | 'take'>('split');
  const choose = (d: 'split' | 'take') => { setMine(d); setTheirs(Math.random() < 0.5 ? 'split' : 'take'); done(); };
  const result = mine === 'split' ? (theirs === 'split' ? 20 : 0) : theirs === 'split' ? 40 : 0;
  return (
    <>
      <h3>تقاسم أم استحواذ؟</h3>
      <p>تعادلت مع سلمى على باب قيمته ٤٠. تتحدثان، ثم يختار كل منكما سرًّا:</p>
      <div className="row">
        <button className="secondary" aria-pressed={mine === 'split'} onClick={() => choose('split')}>تقاسم</button>
        <button className="secondary" aria-pressed={mine === 'take'} onClick={() => choose('take')}>استحواذ</button>
      </div>
      {mine && <p className="answer">سلمى اختارت {theirs === 'split' ? 'التقاسم' : 'الاستحواذ'}. نصيبك {pointsText(result)}.</p>}
      <ul className="plain">
        <li>الجميع تقاسم: توزّع النقاط بالتساوي.</li>
        <li>واحد فقط استحوذ: يأخذها كلها.</li>
        <li>اثنان أو أكثر استحوذوا: لا أحد يأخذ شيئًا.</li>
      </ul>
    </>
  );
}

function Specials({ done }: StepProps) {
  const [open, setOpen] = useState<(typeof SPECIAL_KINDS)[number] | null>(null);
  return (
    <>
      <h3>المفاتيح الخاصة</h3>
      <p>بعض البطاقات فيها مفتاح خاص يأخذه الفائز بالباب، ويستعمله مرة واحدة من الجولة التالية. اضغط على كل مفتاح:</p>
      <div className="chips">
        {SPECIAL_KINDS.map((k) => <button key={k} aria-pressed={open === k} onClick={() => { setOpen(k); done(); }}><SpecialIcon kind={k} /> {SPECIALS[k].name}</button>)}
      </div>
      {open && <p className="answer">{SPECIALS[open].effect} تستعمله {SPECIALS[open].when}.</p>}
      <p>يمكنك أيضًا بيع المفتاح الخاص أو مبادلته مع لاعب آخر.</p>
    </>
  );
}

function Saving() {
  return (
    <>
      <h3>لا تخف من الإفلاس</h3>
      <p>لا يخرج أحد من اللعبة. نحجز لك تلقائيًا رسوم الدخول لكل جولة قادمة، لذلك ترى رقمين في محفظتك:</p>
      <dl className="facts">
        <div><dt>متاح</dt><dd>ما تستطيع صرفه الآن</dd></div>
        <div><dt>محجوز</dt><dd>رسوم الجولات القادمة</dd></div>
      </dl>
      <p>المفاتيح الباقية في النهاية لا تُحسب نقاطًا، فاصرفها بحكمة قبل الجولة الأخيرة.</p>
    </>
  );
}
