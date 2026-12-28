import qrcode from 'qrcode-generator';
import { useMemo, useState } from 'react';
import { configProblem, deckSize, DEFAULT_CONFIG, doorCount, LIMITS, MAX_PLAYERS, MIN_PLAYERS, TIMER_KEYS, type GameConfig } from '../../shared/config';
import { ERROR_TEXT } from '../../shared/errors';
import { EVENT_KINDS, type GameView } from '../../shared/types';
import { EventIcon } from './art';
import { num0 } from './home';
import { leave, notify, send } from './net';
import { doorsText, EVENTS, keysText, num, PHASES, playersText } from './text';
import { Tutorial } from './tutorial';
import { Person, Stepper } from './ui';

const RATIOS = [
  { label: 'نصف', value: 1 / 2 },
  { label: 'ثلثان', value: 2 / 3 },
  { label: '٣ أرباع', value: 3 / 4 },
  { label: 'باب لكل لاعب', value: 1 },
];
const timerName = (k: (typeof TIMER_KEYS)[number]) => PHASES[k === 'infoTurn' ? 'info' : k].name;
const close = (a: number, b: number) => Math.abs(a - b) < 0.001;

export function Lobby({ view }: { view: GameView }) {
  const isHost = view.players.find((p) => p.id === view.me.id)!.isHost;
  const [learning, setLearning] = useState(false);
  const missing = MIN_PLAYERS - view.players.length;
  const problem = configProblem(view.config, Math.max(view.players.length, MIN_PLAYERS));

  return (
    <main className="lobby">
      <Invite code={view.code} />

      <section className="panel" aria-labelledby="who">
        <h2 id="who">اللاعبون <small>{num(view.players.length)} من {num(MAX_PLAYERS)}</small></h2>
        <ul className="roster">
          {view.players.map((p) => (
            <li key={p.id}>
              <Person player={p} me={view.me.id} size={44}>
                {p.isHost && <small>صاحب الغرفة</small>}
                {!p.connected && <small>غير متصل</small>}
              </Person>
              {isHost && p.id !== view.me.id && (
                <button className="quiet" aria-label={`إخراج ${p.name}`} onClick={() => send({ type: 'kick', playerId: p.id })}>إخراج</button>
              )}
            </li>
          ))}
        </ul>
        {isHost ? (
          <>
            <button className="primary" disabled={missing > 0 || problem !== null} onClick={() => send({ type: 'start' })}>ابدأ اللعبة</button>
            {missing > 0 && <p className="hint">ينقصكم {playersText(missing)} على الأقل.</p>}
            {problem && <p className="hint bad">{ERROR_TEXT[problem]}</p>}
          </>
        ) : (
          <p className="hint">تبدأ اللعبة عندما يضغط صاحب الغرفة «ابدأ اللعبة».</p>
        )}
        <div className="row">
          <button className="secondary" onClick={() => setLearning(true)}>شرح اللعبة</button>
          <button className="quiet" onClick={leave}>مغادرة الغرفة</button>
        </div>
      </section>

      {isHost ? <Settings config={view.config} players={view.players.length} /> : <Summary config={view.config} players={view.players.length} />}
      {learning && <Tutorial config={view.config} onClose={() => setLearning(false)} />}
    </main>
  );
}

function Invite({ code }: { code: string }) {
  const link = `${location.origin}/?room=${code}`;
  const cells = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    const size = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
    return { size, path };
  }, [link]);

  const share = async () => {
    try {
      if (navigator.share) return await navigator.share({ title: 'الأبواب والمفاتيح', text: `رمز الغرفة: ${code}`, url: link });
      await navigator.clipboard.writeText(link);
      notify('نُسخ رابط الدعوة.');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') notify(`لم يُنسخ الرابط. أرسل الرمز لأصحابك: ${num0(code)}`, true);
    }
  };

  return (
    <section className="invite">
      <div>
        <h1>رمز الغرفة</h1>
        <p className="room-code">{num0(code)}</p>
        <button className="primary" onClick={share}>أرسل رابط الدعوة</button>
      </div>
      <svg className="qr" viewBox={`-2 -2 ${cells.size + 4} ${cells.size + 4}`} role="img" aria-label="رمز QR لدخول الغرفة">
        <path d={cells.path} fill="#1e2a6b" />
      </svg>
    </section>
  );
}

function Summary({ config, players }: { config: GameConfig; players: number }) {
  return (
    <section className="panel">
      <h2>إعدادات هذه اللعبة</h2>
      <dl className="facts">
        <div><dt>الجولات</dt><dd>{num(config.rounds)}</dd></div>
        <div><dt>البداية</dt><dd>{keysText(config.startingKeys)}</dd></div>
        <div><dt>رسوم دخول الباب</dt><dd>{keysText(config.entryFee)}</dd></div>
        <div><dt>ثمن المعلومة</dt><dd>{config.infoCost ? keysText(config.infoCost) : 'مجانًا'}</dd></div>
        {config.infoStep > 0 && <div><dt>زيادة الثمن بعد كل نظرة</dt><dd>{keysText(config.infoStep)}</dd></div>}
        <div><dt>العروض من مضاعفات</dt><dd>{num(config.bidStep)}</dd></div>
        <div><dt>عدد الأبواب</dt><dd>{num(doorCount(Math.max(players, MIN_PLAYERS), config.doorRatio))}</dd></div>
        <div><dt>المفاتيح الخاصة</dt><dd>{config.specialKeys ? 'مفعّلة' : 'متوقفة'}</dd></div>
      </dl>
    </section>
  );
}

function Settings({ config, players }: { config: GameConfig; players: number }) {
  const [draft, setDraft] = useState(config);
  const [saved, setSaved] = useState(config);
  // The server sends a fresh copy with every update, so compare by content.
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const patch = (p: Partial<GameConfig>) => setDraft({ ...draft, ...p });
  const save = async (next: GameConfig) => {
    if (!(await send({ type: 'configure', config: next }))) return;
    setDraft(next);
    setSaved(next);
    notify('حُفظت الإعدادات.');
  };
  const total = deckSize(draft);
  const seats = Math.max(players, MIN_PLAYERS);
  const doors = doorCount(seats, draft.doorRatio);
  const problem = configProblem(draft, seats);

  return (
    <section className="panel settings">
      <h2>إعدادات اللعبة</h2>
      <Row label="عدد الجولات"><Stepper label="عدد الجولات" value={draft.rounds} min={LIMITS.rounds[0]} max={LIMITS.rounds[1]} onChange={(rounds) => patch({ rounds })} /></Row>
      <Row label="مفاتيح البداية"><Stepper label="مفاتيح البداية" step={10} value={draft.startingKeys} min={LIMITS.startingKeys[0]} max={LIMITS.startingKeys[1]} onChange={(startingKeys) => patch({ startingKeys })} /></Row>
      <Row label="رسوم دخول الباب"><Stepper label="رسوم دخول الباب" step={5} value={draft.entryFee} min={LIMITS.entryFee[0]} max={LIMITS.entryFee[1]} onChange={(entryFee) => patch({ entryFee })} /></Row>
      <Row label="ثمن المعلومة"><Stepper label="ثمن المعلومة" step={5} value={draft.infoCost} min={LIMITS.infoCost[0]} max={LIMITS.infoCost[1]} onChange={(infoCost) => patch({ infoCost })} /></Row>
      <Row label={<>زيادة الثمن بعد كل نظرة <small>{draft.infoStep ? 'مع بيع المعلومات' : 'ثمن ثابت دون بيع'}</small></>}><Stepper label="زيادة الثمن بعد كل نظرة" step={5} value={draft.infoStep} min={LIMITS.infoStep[0]} max={LIMITS.infoStep[1]} onChange={(infoStep) => patch({ infoStep })} /></Row>
      <Row label="العروض من مضاعفات"><Stepper label="العروض من مضاعفات" step={5} value={draft.bidStep} min={LIMITS.bidStep[0]} max={LIMITS.bidStep[1]} onChange={(bidStep) => patch({ bidStep })} /></Row>
      <Row label="المفاتيح الخاصة">
        <label className="switch"><input type="checkbox" checked={draft.specialKeys} onChange={(e) => patch({ specialKeys: e.target.checked })} />{draft.specialKeys ? 'مفعّلة' : 'متوقفة'}</label>
      </Row>
      <div className="setting-block">
        <span>الأبواب بالنسبة إلى اللاعبين <small>({doorsText(doors)} مع {playersText(seats)})</small></span>
        <div className="chips">
          {RATIOS.map((r) => <button key={r.label} aria-pressed={close(draft.doorRatio, r.value)} onClick={() => patch({ doorRatio: r.value })}>{r.label}</button>)}
        </div>
      </div>

      <details>
        <summary>احتمالات الأحداث</summary>
        <p className="hint">عدد بطاقات كل حدث في الرزمة. المجموع الآن {num(total)}.</p>
        {EVENT_KINDS.map((k) => (
          <Row key={k} label={<><EventIcon kind={k} /> {EVENTS[k].name} <small>{total ? num(Math.round((draft.eventCounts[k] / total) * 100)) : num(0)}٪</small></>}>
            <Stepper label={EVENTS[k].name} value={draft.eventCounts[k]} min={LIMITS.eventCount[0]} max={LIMITS.eventCount[1]} onChange={(n) => patch({ eventCounts: { ...draft.eventCounts, [k]: n } })} />
          </Row>
        ))}
      </details>
      <details>
        <summary>نسب الأبواب</summary>
        <p className="hint">النسبة المئوية المكتوبة على كل باب. تتكرر من البداية إذا زادت الأبواب عليها.</p>
        {draft.doorValues.map((value, i) => (
          <Row key={i} label={`الباب ${num(i + 1)}`}>
            <Stepper label={`نسبة الباب ${num(i + 1)}`} step={10} value={value} min={LIMITS.doorValue[0]} max={LIMITS.doorValue[1]} onChange={(n) => patch({ doorValues: draft.doorValues.map((x, j) => (j === i ? n : x)) })} />
          </Row>
        ))}
      </details>
      <details>
        <summary>الوقت بالثواني</summary>
        <Row label="الوقفة بين المراحل"><Stepper label="الوقفة بين المراحل" value={draft.pause} min={LIMITS.pause[0]} max={LIMITS.pause[1]} onChange={(pause) => patch({ pause })} /></Row>
        <p className="hint">وقت {draft.infoStep > 0 && '«المعلومات» و'}«اختيار الأبواب» و«المزايدة» لكل دور، والباقي للمرحلة كلها.</p>
        {TIMER_KEYS.filter((k) => k !== (draft.infoStep > 0 ? 'info' : 'infoTurn')).map((k) => (
          <Row key={k} label={timerName(k)}>
            <Stepper label={timerName(k)} step={5} value={draft.timers[k]} min={LIMITS.timer[0]} max={LIMITS.timer[1]} onChange={(n) => patch({ timers: { ...draft.timers, [k]: n } })} />
          </Row>
        ))}
      </details>

      {problem && <p className="hint bad">{ERROR_TEXT[problem]}</p>}
      <div className="row">
        <button className="primary" disabled={!dirty || problem !== null} onClick={() => save(draft)}>احفظ الإعدادات</button>
        <button className="quiet" onClick={() => save(structuredClone(DEFAULT_CONFIG))}>استعد الإعدادات الأصلية</button>
      </div>
      {dirty && <p className="hint">لديك تعديلات لم تُحفظ بعد.</p>}
    </section>
  );
}

const Row = ({ label, children }: { label: React.ReactNode; children: React.ReactNode }) => (
  <div className="setting"><span>{label}</span>{children}</div>
);
