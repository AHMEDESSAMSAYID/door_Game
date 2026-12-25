import type { AddressInfo } from 'node:net';
import { expect } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import { createApp, type AppOptions } from '../server/app';
import { DEFAULT_CONFIG, type GameConfig } from '../shared/config';
import type { Action, GameView } from '../shared/types';

const cleanups: (() => unknown)[] = [];
export const later = (f: () => unknown) => cleanups.push(f);
export async function cleanUp() {
  for (const f of cleanups.splice(0).reverse()) await f();
}

export async function serve(options: AppOptions = {}) {
  const app = createApp({ attemptsPerMinute: 1000, ...options });
  await new Promise<void>((resolve) => app.http.listen(0, resolve));
  let closed = false;
  const close = async () => {
    if (!closed) await app.close();
    closed = true;
  };
  later(close);
  return { ...app, close, url: `http://localhost:${(app.http.address() as AddressInfo).port}` };
}

export class Client {
  socket!: Socket;
  view: GameView | null = null;
  removed = false;
  token = '';
  code = '';
  private n = 0;
  onView: (() => void) | null = null;

  constructor(private readonly url: string) {
    this.connect();
    later(() => this.socket.disconnect());
  }
  connect() {
    this.socket = io(this.url, { transports: ['websocket'], forceNew: true, reconnection: false });
    this.socket.on('view', (v: GameView) => {
      this.view = v;
      this.onView?.();
    });
    this.socket.on('removed', () => (this.removed = true));
  }
  async enter(event: 'create' | 'join' | 'resume', data: Record<string, unknown>) {
    const reply = await this.socket.emitWithAck(event, data);
    if (reply.token) Object.assign(this, { token: reply.token, code: reply.code });
    return reply;
  }
  act(action: Action, id = `x${this.n++}`) {
    return this.socket.emitWithAck('action', { id, action });
  }
  async until(check: (v: GameView) => boolean) {
    for (let i = 0; i < 400; i++) {
      if (this.view && check(this.view)) return this.view;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`Timed out in phase ${this.view?.phase}`);
  }
}

export async function room(url: string, count: number, config: Partial<GameConfig> = {}) {
  const host = new Client(url);
  await host.enter('create', { name: 'لاعب 0', avatar: 0 });
  const clients = [host];
  for (let i = 1; i < count; i++) {
    const c = new Client(url);
    expect(await c.enter('join', { code: host.code, name: `لاعب ${i}`, avatar: i })).toMatchObject({ ok: true });
    clients.push(c);
  }
  await host.act({ type: 'configure', config: { ...DEFAULT_CONFIG, pause: 0, ...config } });
  return clients;
}
