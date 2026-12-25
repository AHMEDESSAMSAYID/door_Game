import type { ReactNode } from 'react';
import type { GameView } from '../../shared/types';
import { num, passesText, PHASES } from './text';
import { byId, Name } from './ui';

/** «سلمى وكريم» */
export function Names({ view, ids, max = Infinity }: { view: GameView; ids: string[]; max?: number }) {
  const shown = ids.length > max ? ids.slice(0, max - 1) : ids;
  const rest = ids.length - shown.length;
  return <>{shown.map((id, i) => <span key={id}>{i > 0 && ' و'}<Name player={byId(view, id)} me={view.me.id} /></span>)}{rest > 0 && ` و${num(rest)} غيرهم`}</>;
}

/** Whoever the game cannot continue without, the viewer first. */
function awaited(view: GameView): string[] {
  const { phase, me } = view;
  if (view.turnPlayerId) return [view.turnPlayerId];
  const undone = (id: string) => byId(view, id).connected && !byId(view, id).done;
  const tied = view.groups.flatMap((g) => g.playerIds);
  let ids: string[] = [];
  if (phase === 'negotiation') ids = tied.filter(undone);
  else if (phase === 'decision') ids = tied.filter((id) => !byId(view, id).done);
  else if (phase === 'keyVote') ids = view.groups.filter((g) => g.outcome === 'split').flatMap((g) => g.playerIds);
  else if (phase !== 'reveal' || byId(view, me.id).done) ids = view.players.map((p) => p.id).filter(undone);
  return ids.sort((a, b) => Number(b === me.id) - Number(a === me.id));
}

/** Always says who the game is waiting for, and what would end the phase. */
export function WaitingFor({ view }: { view: GameView }) {
  const ids = awaited(view);
  const left = view.order.length - view.passCount;
  return (
    <p className="waiting" aria-live="polite">
      {ids.length > 0 && <span>في انتظار: <b><Names view={view} ids={ids} max={4} /></b></span>}
      {view.phase === 'bidding' && <span>باقي {passesText(left)} وتنتهي المزايدة</span>}
    </p>
  );
}

function headline(view: GameView): { title: string; lines: ReactNode[] } {
  const starts = view.turnPlayerId && (view.turnPlayerId === view.me.id ? 'أنت تبدأ' : <>البداية مع <Names view={view} ids={[view.turnPlayerId]} /></>);
  const round = `الجولة ${num(view.round)}`;
  switch (view.phase) {
    case 'trade':
      return { title: round, lines: ['السوق المفتوح: بيع وتبادل المفاتيح الخاصة'] };
    case 'info':
      return { title: round, lines: ['وراء كل باب بطاقة مخفية. من يدفع ليعرف؟', starts] };
    case 'selection':
      return { title: 'اختاروا أبوابكم', lines: [starts] };
    case 'bidding':
      return { title: 'بدأت المزايدة', lines: [starts] };
    case 'negotiation':
      return {
        title: 'انتهت المزايدة',
        lines: view.groups.map((g) => <><b><Names view={view} ids={g.playerIds} max={4} /></b> {g.playerIds.length === 2 ? 'متعادلان' : 'متعادلون'} على الباب {num(g.doorId)}</>),
      };
    case 'decision':
      return { title: 'انتهى الكلام', lines: ['الآن القرار السري: تقاسم أم استحواذ؟'] };
    case 'keyVote':
      return {
        title: 'كُشفت القرارات',
        lines: view.groups.filter((g) => g.outcome === 'split').map((g) => <><b><Names view={view} ids={g.playerIds} max={4} /></b>: تقاسم على الباب {num(g.doorId)}</>),
      };
    case 'reveal':
      return view.groups.length ? { title: 'كُشفت القرارات', lines: ['الآن تُفتح الأبواب'] } : { title: 'انتهت المزايدة', lines: ['لا تعادل في هذه الجولة. الآن تُفتح الأبواب'] };
    default:
      return { title: PHASES[view.phase as keyof typeof PHASES].name, lines: [] };
  }
}

/** Covers the table between phases. The server accepts no moves until it lifts. */
export function Curtain({ view }: { view: GameView }) {
  const { title, lines } = headline(view);
  return (
    <div className="curtain" role="status">
      <div className="curtain-band">
        <h2>{title}</h2>
        {lines.filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}
      </div>
    </div>
  );
}
