import { randomInt, randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Action, GameView } from '../shared/types';
import { GameError } from '../shared/errors';
import { Game, type GameState } from './engine';

const MAX_ROOMS = 500;
/** Rooms nobody is connected to are deleted after this long. */
const ABANDONED_MS = 6 * 60 * 60 * 1000;
const REMEMBERED_ACTIONS = 64;

export interface Client {
  sendView(view: GameView): void;
  /** The player is no longer part of the room. */
  removed(): void;
}

type ActionResult = { ok: true } | { ok: false; code: string };

export class Room {
  private readonly clients = new Map<string, Set<Client>>();
  /** Recent results per player, so a resent action is answered without running twice. */
  private readonly recent = new Map<string, Map<string, ActionResult>>();
  private timer: NodeJS.Timeout | null = null;
  emptySince: number | null = Date.now();

  constructor(
    readonly game: Game,
    private readonly onChange: (room: Room) => void,
  ) {}

  get code(): string {
    return this.game.state.code;
  }

  attach(playerId: string, client: Client): void {
    const set = this.clients.get(playerId) ?? new Set();
    set.add(client);
    this.clients.set(playerId, set);
    this.emptySince = null;
    this.game.setConnected(playerId, true, Date.now());
    this.changed();
  }

  detach(playerId: string, client: Client): void {
    const set = this.clients.get(playerId);
    if (!set?.delete(client) || set.size > 0) return;
    this.clients.delete(playerId);
    if (this.clients.size === 0) this.emptySince = Date.now();
    if (this.game.state.players.some((p) => p.id === playerId)) this.game.setConnected(playerId, false, Date.now());
    this.changed();
  }

  leave(playerId: string): void {
    this.game.leave(playerId, Date.now());
    const set = this.clients.get(playerId);
    this.clients.delete(playerId);
    if (this.clients.size === 0) this.emptySince = Date.now();
    for (const client of set ?? []) client.removed();
    this.changed();
  }

  act(playerId: string, actionId: string, action: Action): ActionResult {
    const recent = this.recent.get(playerId) ?? new Map<string, ActionResult>();
    this.recent.set(playerId, recent);
    const previous = recent.get(actionId);
    if (previous) return previous;

    let result: ActionResult;
    try {
      const now = Date.now();
      this.game.tick(now); // A deadline that has passed wins over a late action.
      this.game.act(playerId, action, now);
      result = { ok: true };
    } catch (error) {
      if (!(error instanceof GameError)) throw error;
      result = { ok: false, code: error.code };
    }
    recent.set(actionId, result);
    if (recent.size > REMEMBERED_ACTIONS) recent.delete(recent.keys().next().value!);
    this.changed();
    return result;
  }

  private changed(): void {
    const now = Date.now();
    const members = new Set(this.game.state.players.map((p) => p.id));
    for (const [playerId, set] of this.clients) {
      if (!members.has(playerId)) {
        this.clients.delete(playerId);
        for (const client of set) client.removed();
        continue;
      }
      const view = this.game.viewFor(playerId, now);
      for (const client of set) client.sendView(view);
    }
    this.schedule(now);
    this.onChange(this);
  }

  private schedule(now: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const wake = this.game.nextWake();
    if (wake === null) return;
    this.timer = setTimeout(() => {
      if (this.game.tick(Date.now())) this.changed();
      else this.schedule(Date.now());
    }, Math.max(1, wake - now));
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
  }
}

export class RoomStore {
  private readonly rooms = new Map<string, Room>();
  private readonly dirty = new Set<Room>();
  private readonly timers: NodeJS.Timeout[];

  /** With a data directory, rooms survive a server restart. */
  constructor(private readonly dataDir: string | null) {
    if (dataDir) {
      mkdirSync(dataDir, { recursive: true });
      this.restore(dataDir);
    }
    this.timers = [setInterval(() => this.flush(), 1000), setInterval(() => this.sweep(), 60_000)];
    for (const t of this.timers) t.unref();
  }

  get size(): number {
    return this.rooms.size;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  create(name: unknown, avatar: unknown): { room: Room; playerId: string; token: string } {
    if (this.rooms.size >= MAX_ROOMS) throw new GameError('SERVER_FULL');
    let code: string;
    do code = String(randomInt(100_000, 1_000_000));
    while (this.rooms.has(code));
    const room = this.wrap(Game.create(code, randomInt));
    const seat = this.join(room, name, avatar); // Throws on a bad name before the room is kept.
    this.rooms.set(code, room);
    return { room, ...seat };
  }

  join(room: Room, name: unknown, avatar: unknown): { playerId: string; token: string } {
    const playerId = randomUUID().slice(0, 8);
    const token = randomUUID();
    room.game.join(playerId, token, name, avatar);
    return { playerId, token };
  }

  close(): void {
    for (const t of this.timers) clearInterval(t);
    for (const room of this.rooms.values()) {
      this.dirty.add(room);
      room.dispose();
    }
    this.flush();
  }

  private wrap(game: Game): Room {
    return new Room(game, (room) => this.dirty.add(room));
  }

  private sweep(): void {
    for (const [code, room] of this.rooms) {
      const empty = room.game.state.players.length === 0;
      if (!empty && (room.emptySince === null || Date.now() - room.emptySince < ABANDONED_MS)) continue;
      room.dispose();
      this.rooms.delete(code);
      this.dirty.delete(room);
      if (this.dataDir) rmSync(join(this.dataDir, `${code}.json`), { force: true });
    }
  }

  private flush(): void {
    if (this.dataDir) {
      for (const room of this.dirty) {
        const file = join(this.dataDir, `${room.code}.json`);
        try {
          writeFileSync(`${file}.tmp`, JSON.stringify(room.game.state), { mode: 0o600 });
          renameSync(`${file}.tmp`, file);
        } catch (error) {
          console.error(`Could not save room ${room.code}:`, error);
        }
      }
    }
    this.dirty.clear();
  }

  private restore(dataDir: string): void {
    for (const file of readdirSync(dataDir)) {
      if (!/^\d{6}\.json$/.test(file)) continue;
      try {
        const state = JSON.parse(readFileSync(join(dataDir, file), 'utf8')) as GameState;
        const game = new Game(state, randomInt);
        game.suspend(Date.now());
        this.rooms.set(state.code, this.wrap(game));
      } catch (error) {
        console.error(`Could not restore ${file}:`, error);
      }
    }
  }
}
