import '@fontsource/lalezar/arabic-400.css';
import '@fontsource/lalezar/latin-400.css';
import '@fontsource-variable/readex-pro';
import './styles.css';
import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Final } from './final';
import { Game } from './game';
import { Home } from './home';
import { Lobby } from './lobby';
import { useStore, type Notice } from './net';

function App() {
  const { view, connected, resuming, endsAt, opensAt, notices } = useStore();
  return (
    <>
      {!connected && <p className="offline" role="status">{resuming || view ? 'نعيد الاتصال بغرفتك…' : 'نتصل بالخادم…'}</p>}
      {view ? (
        view.phase === 'lobby' ? <Lobby view={view} /> : view.phase === 'finished' ? <Final view={view} /> : <Game view={view} endsAt={endsAt} opensAt={opensAt} />
      ) : (
        !resuming && <Home />
      )}
      <Notices items={notices} />
    </>
  );
}

/** A popover, reopened for each message so it sits above any open sheet. */
function Notices({ items }: { items: Notice[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.hidePopover?.();
    if (items.length) ref.current?.showPopover?.();
  }, [items]);
  return <div ref={ref} popover="manual" className="notices" role="status">{items.map((n) => <p key={n.id} className={n.bad ? 'bad' : ''}>{n.text}</p>)}</div>;
}

createRoot(document.getElementById('root')!).render(<App />);
