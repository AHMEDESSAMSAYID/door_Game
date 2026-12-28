import { useState } from 'react';
import { DEFAULT_CONFIG, type GameConfig } from '../../shared/config';
import { gain } from '../../shared/economy';
import { SPECIAL_KINDS } from '../../shared/types';
import { Avatar, EventIcon, House, SpecialIcon } from './art';
import { keysText, num, pct, signed, SPECIALS } from './text';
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

function Goal({ done, config: { entryFee } }: StepProps) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <>
      <h3>الهدف: أكثر المفاتيح في النهاية</h3>
      <p>المفاتيح هي مالك وهي نتيجتك. على كل باب نسبة مئوية: هي ما تكسبه على المفاتيح التي تضعها فيه. معك ١٠ مفاتيح، فأين تضعها؟</p>
      <div className="mini-street">
        {[[1, 20], [2, 30], [3, 40]].map(([id, value]) => (
          <button key={id} className="door-pick" aria-pressed={picked === value} onClick={() => { setPicked(value!); done(); }}>
            <House id={id!} /><b>{pct(value!)}</b>
          </button>
        ))}
      </div>
      {picked && <p className="answer">إن بقيت النسبة كما هي، تعود إليك {keysText(10 + picked / 10)} بدل ١٠. لكن الباب قد يخسر أيضًا، وكلما زادت نسبته زادت خسارته. والوقوف أمام أي باب يكلّفك {keysText(entryFee)} في كل جولة.</p>}
    </>
  );
}

function Information({ done, config: { infoCost, infoStep } }: StepProps) {
  const [seen, setSeen] = useState(false);
  return (
    <>
      <h3>المعلومة سلاح</h3>
      <p>وراء كل باب بطاقة حدث تغيّر نسبته. يمكنك في كل جولة أن تدفع لترى بطاقة واحدة.{infoStep > 0 && ` أول من ينظر إلى الباب يدفع ${num(infoCost)}، والثاني ${num(infoCost + infoStep)}، والثالث ${num(infoCost + 2 * infoStep)}.`}</p>
      <div className="mini-street one"><House id={3} open={seen} inside={<EventIcon kind="recession" size={40} />} /></div>
      {seen
        ? <p className="answer">ركود! باب {pct(40)} صار يخسر {pct(40)}: من يضع فيه ١٠ مفاتيح تعود إليه ٦. أنت وحدك تعرف، ولك أن تخبر الآخرين بالحقيقة أو بغيرها.{infoStep > 0 && ' ويمكنك أن تبيع نظرة مضمونة على البطاقة، بالثمن الذي تتفقان عليه.'}</p>
        : <button className="secondary" onClick={() => { setSeen(true); done(); }}>ادفع وانظر</button>}
    </>
  );
}

function Bidding({ done }: StepProps) {
  const [bid, setBid] = useState(10);
  const [sent, setSent] = useState<number | null>(null);
  return (
    <>
      <h3>زايد على الباب</h3>
      <p><Avatar id={3} size={28} /> كريم يعرض {keysText(20)} على بابك، وعرضك {num(10)}. ارفع عرضك:</p>
      <div className="row"><Stepper label="عرضك" value={bid} min={10} max={50} snap={10} onChange={setBid} /><button className="secondary" disabled={bid < 20} onClick={() => { setSent(bid); done(); }}>ارفع العرض</button></div>
      {sent !== null && (
        <p className="answer">
          {sent > 20 ? `أنت الأعلى. إن لم يرفع أحد فستستثمر ${keysText(sent)} في الباب، وتعود إليك زائدة أو ناقصة. أما كريم فيسترد عرضه كاملًا.`
            : 'تعادلتما! إذا انتهت المزايدة هكذا، فستتفاوضان على نتيجة الباب.'} رسوم الدخول لا تعود. ومن يسبقه غيره يستطيع الانتقال إلى باب آخر برسوم جديدة.
        </p>
      )}
    </>
  );
}

function Dilemma({ done }: StepProps) {
  const [mine, setMine] = useState<'split' | 'take' | null>(null);
  const [other, setOther] = useState<{ take: boolean; rate: number }>({ take: false, rate: 40 });
  const choose = (d: 'split' | 'take') => { setMine(d); setOther({ take: Math.random() < 0.5, rate: Math.random() < 0.5 ? 40 : -40 }); done(); };
  const result = mine === 'split' ? (other.take ? 0 : gain(10, other.rate)) : other.take ? -10 : gain(10, other.rate, 2);
  return (
    <>
      <h3>تقاسم أم استحواذ؟</h3>
      <p>وضعت أنت وسلمى ١٠ مفاتيح لكل منكما على باب {pct(40)}. تتحدثان، ثم يختار كل منكما سرًّا:</p>
      <div className="row">
        <button className="secondary" aria-pressed={mine === 'split'} onClick={() => choose('split')}>تقاسم</button>
        <button className="secondary" aria-pressed={mine === 'take'} onClick={() => choose('take')}>استحواذ</button>
      </div>
      {mine && <p className="answer">سلمى اختارت {other.take ? 'الاستحواذ' : 'التقاسم'}، والباب {other.rate > 0 ? 'ربح' : 'خسر'} {pct(40)}. نتيجتك: <b>{signed(result)}</b>.</p>}
      <ul className="plain">
        <li>الجميع تقاسم: لكل واحد نتيجة عرضه.</li>
        <li>واحد فقط استحوذ: له نتيجة الباب كله، ربحًا أو خسارة، ويسترد الباقون عروضهم كما هي.</li>
        <li>اثنان أو أكثر استحوذوا: كل من استحوذ يخسر عرضه كله.</li>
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
      <p>وأقصى ما تخسره في أي باب هو عرضك فيه. ولست مجبرًا على الاستثمار: ضع صفرًا وانتظر جولة أفضل.</p>
    </>
  );
}
