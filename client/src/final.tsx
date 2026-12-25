import type { GameView } from '../../shared/types';
import { Avatar, House } from './art';
import { useSender } from './dock';
import { leave } from './net';
import { num, pointsText, signed } from './text';
import { byId, Name, Person, ranked } from './ui';
import { Leaderboard, RoundDoors } from './results';

export function Final({ view }: { view: GameView }) {
  const { me, winners, history } = view;
  const { run, busy } = useSender();
  const isHost = byId(view, me.id).isHost;
  const iWon = winners.includes(me.id);
  const best = byId(view, winners[0]!).score;

  return (
    <main className="final">
      <section className="celebrate">
        <div className="confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ '--x': `${(i * 37) % 100}%`, '--d': `${(i % 9) * 0.22}s`, '--c': `var(--c${i % 4})` } as React.CSSProperties} />)}</div>
        <div className="winners">
          {winners.map((id, i) => <House key={id} id={i + 1} open inside={<Avatar id={byId(view, id).avatar} size={winners.length > 3 ? 40 : 72} />} />)}
        </div>
        <h1>{iWon && winners.length === 1 ? 'أنت الفائز!' : winners.map((id, i) => <span key={id}>{i > 0 && ' و'}<Name player={byId(view, id)} me={me.id} /></span>)}</h1>
        <p>{winners.length > 1 ? 'تعادل على المركز الأول' : iWon ? 'مبارك' : 'المركز الأول'} بمجموع {pointsText(best)}</p>
        <div className="row">
          {isHost ? <button className="primary" disabled={busy} onClick={() => run({ type: 'rematch' })}>لعبة جديدة بنفس الغرفة</button> : <p>يمكن لصاحب الغرفة بدء لعبة جديدة.</p>}
          <button className="secondary" onClick={leave}>مغادرة</button>
        </div>
      </section>

      <section className="panel"><h2>الترتيب النهائي</h2><Leaderboard view={view} /></section>

      <section className="panel">
        <h2>أين ذهبت المفاتيح؟</h2>
        <div className="scroll" tabIndex={0} role="region" aria-label="ملخص الصرف">
          <table>
            <thead><tr><th>اللاعب</th><th>معلومات</th><th>رسوم</th><th>عروض</th><th>صفقات</th><th>الباقي</th><th>تقاسم</th><th>استحواذ</th><th>نقطة لكل مفتاح</th></tr></thead>
            <tbody>
              {ranked(view).map((p) => {
                const spends = history.map((r) => r.spend[p.id]!);
                const sum = (k: 'info' | 'entry' | 'bid' | 'tradeNet') => spends.reduce((a, s) => a + s[k], 0);
                const chose = (d: string) => history.flatMap((r) => r.doors).filter((x) => x.decisions[p.id] === d).length;
                const paid = sum('info') + sum('entry') + sum('bid');
                return (
                  <tr key={p.id}>
                    <th scope="row"><Person player={p} me={me.id} size={24} /></th>
                    <td>{num(sum('info'))}</td><td>{num(sum('entry'))}</td><td>{num(sum('bid'))}</td><td><bdi dir="ltr">{signed(sum('tradeNet'))}</bdi></td>
                    <td>{num(spends.at(-1)!.keysAfter)}</td><td>{num(chose('split'))}</td><td>{num(chose('take'))}</td>
                    <td>{paid ? num(Math.round((p.score / paid) * 10) / 10) : num(0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>الجولات بالتفصيل</h2>
        {history.map((r) => {
          const moves = r.bidLog.filter((b) => b.kind !== 'pass');
          return (
            <details key={r.round}>
              <summary>الجولة {num(r.round)}</summary>
              <RoundDoors view={view} record={r} />
              <h3>سير المزايدة</h3>
              <ol className="plain moves">
                {moves.map((b, i) => <li key={i}><Name player={byId(view, b.playerId)} me={me.id} />: {b.kind === 'raise' ? 'رفع' : b.kind === 'switch' ? 'انتقال' : 'دخول'}، باب {num(b.doorId)}، عرض {num(b.amount)}{b.auto && ' (تلقائي)'}</li>)}
              </ol>
              <p className="hint">{view.config.specialKeys && <>صفقات تمت: {num(r.trades.length)}. </>}نظرات بيعت: {num(r.infoSales.length)}.</p>
            </details>
          );
        })}
      </section>
    </main>
  );
}
