import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameView, PublicPlayer } from '../../shared/types';
import { Avatar } from './art';
import { num, toDigits } from './text';

export function Stepper(p: { value: number; min: number; max: number; step?: number; /** Only multiples of this are allowed. */ snap?: number; label: string; onChange: (n: number) => void; disabled?: boolean }) {
  const step = p.step ?? p.snap ?? 1;
  const snap = p.snap ?? 1;
  const clamp = (n: number) => Math.min(p.max, Math.max(p.min, Math.floor(n / snap) * snap));
  return (
    <div className="stepper" role="group" aria-label={p.label}>
      <button type="button" aria-label="أقل" disabled={p.disabled || p.value <= p.min} onClick={() => p.onChange(clamp(p.value - step))}>−</button>
      <input
        inputMode="numeric"
        aria-label={p.label}
        disabled={p.disabled}
        value={num(p.value)}
        onChange={(e) => p.onChange(Math.min(p.max, Number(toDigits(e.target.value)) || 0))}
        onBlur={() => p.onChange(clamp(p.value))}
      />
      <button type="button" aria-label="أكثر" disabled={p.disabled || p.value >= p.max} onClick={() => p.onChange(clamp(p.value + step))}>+</button>
    </div>
  );
}

/** Modal sheet built on <dialog>, which handles focus and Escape. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet-body">
        <header>
          <h2>{title}</h2>
          <button className="quiet" onClick={onClose}>إغلاق</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Seconds left until `endsAt`, updated four times a second. */
export function useSecondsLeft(endsAt: number | null): number | null {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (endsAt === null) return;
    setNow(performance.now());
    const t = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(t);
  }, [endsAt]);
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function Name({ player, me }: { player: PublicPlayer; me: string }) {
  return <bdi>{player.id === me ? 'أنت' : player.name}</bdi>;
}

export function Person({ player, me, size = 32, children }: { player: PublicPlayer; me: string; size?: number; children?: ReactNode }) {
  return (
    <span className={`person${player.connected ? '' : ' away'}`}>
      <Avatar id={player.avatar} size={size} />
      <span className="person-name"><Name player={player} me={me} /></span>
      {children}
    </span>
  );
}

export const byId = (v: GameView, id: string) => v.players.find((p) => p.id === id)!;
export const ranked = (v: GameView) => [...v.players].sort((a, b) => b.score - a.score);
/** Shared scores share a rank. */
export const rankOf = (v: GameView, p: PublicPlayer) => 1 + v.players.filter((x) => x.score > p.score).length;
