import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Decision, GameView } from '../../shared/types';
import { House } from './art';
import { useSender } from './dock';
import { num } from './text';
import { byId, Name, Person } from './ui';

const PHRASES = ['نتقاسم؟', 'أعدك بالتقاسم', 'لا أثق بك', 'أعرف ما وراء الباب', 'ماذا تعطيني مقابل ذلك؟', 'اتفقنا'];

/** Tied players see their own table; everyone else sees who is negotiating. */
export function Negotiation({ view }: { view: GameView }) {
  const { me } = view;
  const mine = view.groups.find((g) => g.playerIds.includes(me.id));
  const rest = view.groups.filter((g) => g !== mine);
  return (
    <div className="negotiation">
      {mine && (
        <section className="panel table">
          <div className="table-head">
            <House id={mine.doorId} />
            <div>
              <h2>الباب {num(mine.doorId)}، قيمته {num(view.doors[mine.doorId - 1]!.value)}</h2>
              <div className="people">{mine.playerIds.map((id) => <Person key={id} player={byId(view, id)} me={me.id} />)}</div>
            </div>
          </div>
          {view.phase === 'negotiation' && <Chat view={view} />}
          {view.phase === 'decision' && <Choose view={view} />}
          {view.phase === 'keyVote' && <Vote view={view} />}
        </section>
      )}
      {rest.map((g) => (
        <section key={g.doorId} className="panel">
          <h2>{g.decisions ? `قرارات الباب ${num(g.doorId)}` : `تعادل على الباب ${num(g.doorId)}`}</h2>
          <div className="people">
            {g.playerIds.map((id) => (
              <Person key={id} player={byId(view, id)} me={me.id}>
                {g.decisions && <small className={g.decisions[id]}>{g.decisions[id] === 'take' ? 'استحواذ' : 'تقاسم'}</small>}
                {view.phase === 'decision' && byId(view, id).done && <small>سجّل قراره</small>}
              </Person>
            ))}
          </div>
        </section>
      ))}
      {!mine && <p className="hint">{view.phase === 'negotiation' ? 'لست طرفًا في هذا التعادل. يمكنك تبادل المفاتيح في هذه الأثناء.' : 'انتظر حتى يختار المتعادلون.'}</p>}
    </div>
  );
}

function Chat({ view }: { view: GameView }) {
  const { messages } = view.me.group!;
  const [text, setText] = useState('');
  const { busy, run } = useSender();
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [messages.length]);
  const ready = byId(view, view.me.id).done;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (text.trim() && (await run({ type: 'chat', text }))) setText('');
  };
  return (
    <>
      <ol className="chat" ref={list} aria-live="polite">
        {messages.length === 0 && <li className="hint">لا يقرأ هذا الحديث إلا المتعادلون معك. ابدأ بعرض.</li>}
        {messages.map((m) => <li key={m.id} className={m.playerId === view.me.id ? 'me' : ''}><small><Name player={byId(view, m.playerId)} me={view.me.id} /></small><bdi>{m.text}</bdi></li>)}
      </ol>
      <div className="chips phrases">{PHRASES.map((p) => <button key={p} disabled={busy} onClick={() => run({ type: 'chat', text: p })}>{p}</button>)}</div>
      <form className="row" onSubmit={submit}>
        <input aria-label="رسالتك" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب رسالة" />
        <button className="secondary" disabled={busy || !text.trim()}>أرسل</button>
      </form>
      {ready ? <p className="hint">أنت جاهز للقرار. ننتظر الباقين.</p> : <button className="primary" onClick={() => run({ type: 'done' })}>جاهز للقرار السري</button>}
    </>
  );
}

const CARDS: { value: Decision; name: string; text: string }[] = [
  { value: 'split', name: 'تقاسم', text: 'إن تقاسم الجميع، توزّع النقاط بالتساوي.' },
  { value: 'take', name: 'استحواذ', text: 'إن كنت وحدك، تأخذ كل النقاط. وإن استحوذ غيرك أيضًا، تضيع.' },
];

function Choose({ view }: { view: GameView }) {
  const [pick, setPick] = useState<Decision | null>(null);
  const { busy, run } = useSender();
  const sealed = view.me.group!.decision;
  const chosen = sealed ?? pick;
  return (
    <>
      <div className="cards" role="radiogroup" aria-label="قرارك">
        {CARDS.map((c) => (
          <button key={c.value} role="radio" aria-checked={chosen === c.value} disabled={sealed !== null} className={`card ${c.value}`} onClick={() => setPick(c.value)}>
            <b>{c.name}</b><span>{c.text}</span>
          </button>
        ))}
      </div>
      {sealed
        ? <p className="hint">سُجّل قرارك سرًّا. ننتظر الباقين.</p>
        : <button className="primary" disabled={!pick || busy} onClick={() => run({ type: 'decide', decision: pick! })}>{pick ? `ثبّت القرار: ${pick === 'take' ? 'استحواذ' : 'تقاسم'}` : 'اختر بطاقة'}</button>}
      <p className="hint">إن انتهى الوقت دون قرار، يُحسب قرارك تقاسمًا.</p>
    </>
  );
}

function Vote({ view }: { view: GameView }) {
  const { run, busy } = useSender();
  const group = view.groups.find((g) => g.playerIds.includes(view.me.id))!;
  const { votes } = view.me.group!;
  if (group.outcome !== 'split') {
    return <p>{group.outcome === 'bust' ? 'اختار أكثر من لاعب الاستحواذ، فضاعت نقاط هذا الباب.' : <><Name player={byId(view, group.playerIds.find((id) => group.decisions![id] === 'take')!)} me={view.me.id} />: استحواذ على كل النقاط.</>}</p>;
  }
  return (
    <>
      <p>تقاسمتم النقاط! إن كان وراء الباب مفتاح خاص، فمن يأخذه؟ يجب أن تتفقوا جميعًا على اسم واحد.</p>
      <div className="votes">
        {group.playerIds.map((id) => (
          <button key={id} aria-pressed={votes[view.me.id] === id} disabled={busy} onClick={() => run({ type: 'voteKey', playerId: id })}>
            <Person player={byId(view, id)} me={view.me.id} />
            <small>{num(Object.values(votes).filter((v) => v === id).length)} من {num(group.playerIds.length)}</small>
          </button>
        ))}
      </div>
      <p className="hint">إن لم تتفقوا، يأخذه صاحب أقل نقاط قبل هذه الجولة.</p>
    </>
  );
}
