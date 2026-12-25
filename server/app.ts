import { timingSafeEqual } from 'node:crypto';
import { createServer, type Server as HttpServer } from 'node:http';
import { join } from 'node:path';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import type { Action } from '../shared/types';
import { GameError, type ErrorCode } from '../shared/errors';
import { RoomStore, type Client, type Room } from './rooms';

export interface AppOptions {
  dataDir?: string | null;
  clientDir?: string | null;
  /** Room creations plus wrong room codes allowed per address per minute. */
  attemptsPerMinute?: number;
  /** Messages allowed per connection per second. */
  messagesPerSecond?: number;
  /** Set when a proxy such as Railway's appends the visitor's address to X-Forwarded-For. */
  trustProxy?: boolean;
}

type Ack = (result: Record<string, unknown>) => void;

function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Token bucket: `burst` at once, refilled at `perSecond`. */
function limiter(perSecond: number, burst: number) {
  let tokens = burst;
  let last = Date.now();
  return (): boolean => {
    const now = Date.now();
    tokens = Math.min(burst, tokens + ((now - last) / 1000) * perSecond);
    last = now;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

export function createApp(options: AppOptions = {}): { http: HttpServer; io: Server; store: RoomStore; close: () => Promise<void> } {
  const store = new RoomStore(options.dataDir ?? null);
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });
  app.get('/health', (_req, res) => {
    res.json({ ok: true, rooms: store.size });
  });
  if (options.clientDir) {
    const dir = options.clientDir;
    app.use('/assets', express.static(join(dir, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(dir, { maxAge: 0 }));
    app.get('/{*path}', (_req, res) => res.sendFile(join(dir, 'index.html')));
  }

  const http = createServer(app);
  const io = new Server(http, { maxHttpBufferSize: 16_384, serveClient: false, pingInterval: 10_000, pingTimeout: 8_000 });

  const perMinute = options.attemptsPerMinute ?? 30;
  const attempts = new Map<string, { count: number; resetAt: number }>();
  const attemptsFor = (address: string) => {
    const now = Date.now();
    let entry = attempts.get(address);
    if (!entry || now > entry.resetAt) {
      if (attempts.size > 10_000) attempts.clear();
      entry = { count: 0, resetAt: now + 60_000 };
      attempts.set(address, entry);
    }
    return entry;
  };
  const addressOf = (socket: Socket): string => {
    const forwarded = socket.handshake.headers['x-forwarded-for'];
    // Only the last hop was written by our own proxy; earlier ones can be forged by the visitor.
    if (options.trustProxy && typeof forwarded === 'string') return forwarded.split(',').at(-1)!.trim();
    return socket.handshake.address;
  };

  io.on('connection', (socket) => {
    let seat: { room: Room; playerId: string } | null = null;
    const rate = options.messagesPerSecond ?? 8;
    const allowed = limiter(rate, rate * 3);
    const client: Client = {
      sendView: (view) => socket.emit('view', view),
      removed: () => {
        seat = null;
        socket.emit('removed');
      },
    };

    const detach = () => {
      const old = seat;
      seat = null;
      old?.room.detach(old.playerId, client);
    };
    const sit = (room: Room, playerId: string) => {
      detach();
      seat = { room, playerId };
      room.attach(playerId, client);
    };

    /** Wraps a handler with rate limiting, input checks and error replies. */
    const on = (event: string, handler: (data: Record<string, unknown>) => Record<string, unknown>) => {
      socket.on(event, (data: unknown, ack: unknown) => {
        const reply: Ack = typeof ack === 'function' ? (ack as Ack) : () => {};
        const refuse = (code: ErrorCode) => reply({ ok: false, code });
        if (!allowed()) return refuse('RATE_LIMIT');
        if (!isRecord(data)) return refuse('BAD_REQUEST');
        try {
          reply(handler(data));
        } catch (error) {
          if (error instanceof GameError) return refuse(error.code);
          console.error(`Error handling ${event}:`, error);
          refuse('BAD_REQUEST');
        }
      });
    };
    /** Friends sharing one connection may all join; only wrong guesses use up attempts. */
    const findRoom = (code: unknown): Room => {
      const tries = attemptsFor(addressOf(socket));
      if (tries.count >= perMinute) throw new GameError('RATE_LIMIT');
      const room = typeof code === 'string' ? store.get(code) : undefined;
      if (room) return room;
      tries.count += 1;
      throw new GameError('NO_ROOM');
    };

    on('create', (data) => {
      const tries = attemptsFor(addressOf(socket));
      if (tries.count >= perMinute) throw new GameError('RATE_LIMIT');
      const { room, playerId, token } = store.create(data.name, data.avatar);
      tries.count += 1;
      sit(room, playerId);
      return { ok: true, code: room.code, token };
    });

    on('join', (data) => {
      const room = findRoom(data.code);
      const { playerId, token } = store.join(room, data.name, data.avatar);
      sit(room, playerId);
      return { ok: true, code: room.code, token };
    });

    on('resume', (data) => {
      const room = findRoom(data.code);
      const { token } = data;
      const player = typeof token === 'string' ? room.game.state.players.find((p) => same(p.token, token)) : undefined;
      if (!player) throw new GameError('BAD_TOKEN');
      sit(room, player.id);
      return { ok: true };
    });

    on('leave', () => {
      if (seat) seat.room.leave(seat.playerId);
      return { ok: true };
    });

    on('action', (data) => {
      if (!seat) throw new GameError('BAD_TOKEN');
      if (typeof data.id !== 'string' || data.id.length > 40 || !isRecord(data.action)) throw new GameError('BAD_REQUEST');
      return seat.room.act(seat.playerId, data.id, data.action as unknown as Action);
    });

    socket.on('disconnect', detach);
  });

  return {
    http,
    io,
    store,
    close: async () => {
      store.close();
      await io.close();
    },
  };
}
