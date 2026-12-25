import { useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import { ERROR_TEXT, type ErrorCode } from '../../shared/errors';
import type { Action, GameView } from '../../shared/types';

export interface Notice {
  id: number;
  text: string;
  bad: boolean;
}

interface Store {
  connected: boolean;
  /** A saved seat is being restored. */
  resuming: boolean;
  view: GameView | null;
  /** performance.now() at which the current phase or turn ends. */
  endsAt: number | null;
  /** performance.now() at which the current phase opens for play. */
  opensAt: number;
  notices: Notice[];
}

const SEAT = 'doors-and-keys.seat';
type Seat = { code: string; token: string };

function readSeat(): Seat | null {
  try {
    return JSON.parse(localStorage.getItem(SEAT) ?? 'null') as Seat | null;
  } catch {
    return null;
  }
}
function writeSeat(seat: Seat | null) {
  try {
    if (seat) localStorage.setItem(SEAT, JSON.stringify(seat));
    else localStorage.removeItem(SEAT);
  } catch {
    // Private browsing: the game works, but a refresh will lose the seat.
  }
}

export const invitedCode = new URLSearchParams(location.search).get('room')?.replace(/\D/g, '').slice(0, 6) ?? '';
/** An invitation to a different room wins over an old seat. */
let seat = readSeat();
if (seat && invitedCode && seat.code !== invitedCode) seat = null;

let store: Store = { connected: false, resuming: seat !== null, view: null, endsAt: null, opensAt: 0, notices: [] };
const listeners = new Set<() => void>();
function set(patch: Partial<Store>) {
  store = { ...store, ...patch };
  for (const l of listeners) l();
}

export function useStore(): Store {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => store,
  );
}

let noticeId = 0;
export function notify(text: string, bad = false) {
  const notice = { id: ++noticeId, text, bad };
  set({ notices: [...store.notices.slice(-2), notice] });
  setTimeout(() => set({ notices: store.notices.filter((n) => n !== notice) }), 4500);
}

const socket = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
type Reply = { ok: boolean; code?: string; token?: string };

/** crypto.randomUUID is missing on plain-http addresses such as a LAN IP. */
const uid = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('');

const errorText = (code: string | undefined) => ERROR_TEXT[code as ErrorCode] ?? ERROR_TEXT.BAD_REQUEST;

function forget() {
  seat = null;
  writeSeat(null);
  set({ view: null, endsAt: null, resuming: false });
}

socket.on('connect', async () => {
  if (seat) {
    const reply: Reply = await socket.emitWithAck('resume', seat);
    if (!reply.ok && reply.code !== 'RATE_LIMIT') {
      notify(errorText(reply.code), true);
      forget();
    }
  }
  set({ connected: true, resuming: false });
});
socket.on('disconnect', () => set({ connected: false }));
socket.on('view', (view: GameView) => {
  const now = performance.now();
  set({ view, endsAt: view.remainingMs === null ? null : now + view.remainingMs, opensAt: view.pauseMs ? now + view.pauseMs : 0 });
});
socket.on('removed', () => {
  if (seat) notify('خرجت من الغرفة.');
  forget();
});

export async function enter(kind: 'create' | 'join', data: { code?: string; name: string; avatar: number }): Promise<boolean> {
  try {
    const reply: Reply = await socket.timeout(8000).emitWithAck(kind, data);
    if (!reply.ok) {
      notify(errorText(reply.code), true);
      return false;
    }
    seat = { code: reply.code!, token: reply.token! };
    writeSeat(seat);
    history.replaceState(null, '', location.pathname);
    return true;
  } catch {
    notify('لا يوجد اتصال بالخادم. تحقق من الإنترنت ثم حاول.', true);
    return false;
  }
}

/** Sends an action. Retries reuse the same id, so the server never applies one twice. */
export async function send(action: Action): Promise<boolean> {
  const id = uid();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const reply: Reply = await socket.timeout(4000).emitWithAck('action', { id, action });
      if (!reply.ok) notify(errorText(reply.code), true);
      return reply.ok;
    } catch {
      // No answer yet: try again, after reconnecting if necessary.
    }
  }
  notify('لم يصل طلبك إلى الخادم. تحقق من الاتصال.', true);
  return false;
}

export function leave() {
  socket.emit('leave', {});
}
