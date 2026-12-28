import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../shared/config';
import type { Action } from '../shared/types';
import { Client, cleanUp, later, room, serve } from './network';

afterEach(cleanUp);

describe('access and reliability', () => {
  it('refuses wrong codes, wrong tokens, and people outside the room', async () => {
    const { url } = await serve({ attemptsPerMinute: 3 });
    const [host] = await room(url, 4);
    const stranger = new Client(url);
    expect(await stranger.act({ type: 'start' })).toEqual({ ok: false, code: 'BAD_TOKEN' });
    expect(await stranger.enter('resume', { code: host!.code, token: 'guess' })).toEqual({ ok: false, code: 'BAD_TOKEN' });
    expect(await stranger.enter('join', { code: '000000', name: 'x', avatar: 0 })).toEqual({ ok: false, code: 'NO_ROOM' });
    await stranger.enter('join', { code: '000001', name: 'x', avatar: 0 });
    expect(await stranger.enter('join', { code: '000002', name: 'x', avatar: 0 })).toEqual({ ok: false, code: 'RATE_LIMIT' });
    expect(stranger.view).toBeNull();
  });

  it('runs a repeated action only once', async () => {
    const { url } = await serve();
    const [host, second] = await room(url, 4);
    await host!.act({ type: 'start' });
    await host!.act({ type: 'done' }); // hands the information turn to the second player
    const action: Action = { type: 'inspect', doorId: 1, useKey: false };
    expect(await second!.act(action, 'same')).toEqual({ ok: true });
    expect(await second!.act(action, 'same')).toEqual({ ok: true });
    expect((await second!.until((v) => v.me.inspected.length === 1)).me.keys).toBe(95);
  });

  it('survives malformed messages', async () => {
    const { url } = await serve();
    const [host] = await room(url, 4);
    for (const data of [null, 5, 'x', [], {}, { id: 'a' }, { id: 'b', action: null }, { id: 'c', action: { type: 'constructor' } }]) {
      expect(await host!.socket.emitWithAck('action', data)).toMatchObject({ ok: false });
    }
    await host!.act({ type: 'start' });
    expect(await host!.act({ type: 'inspect', doorId: '1' } as never)).toEqual({ ok: false, code: 'BAD_DOOR' });
  });

  it('limits floods', async () => {
    const { url } = await serve();
    const [host] = await room(url, 4);
    const replies = await Promise.all(Array.from({ length: 60 }, () => host!.act({ type: 'done' })));
    expect(replies.some((r) => r.code === 'RATE_LIMIT')).toBe(true);
  });

  it('tells a removed player, who may join again', async () => {
    const { url } = await serve();
    const [host, second] = await room(url, 4);
    const id = second!.view!.me.id;
    expect(await host!.act({ type: 'kick', playerId: id })).toEqual({ ok: true });
    await host!.until((v) => v.players.length === 3);
    await expect.poll(() => second!.removed).toBe(true);
    expect(await second!.enter('join', { code: host!.code, name: 'عائد', avatar: 1 })).toMatchObject({ ok: true });
  });

  it('keeps a game across a server restart when a data directory is set', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'doors-'));
    later(() => rmSync(dataDir, { recursive: true, force: true }));
    const first = await serve({ dataDir });
    const [host, second] = await room(first.url, 4);
    await host!.act({ type: 'configure', config: { ...DEFAULT_CONFIG, startingKeys: 40, infoCost: 1, infoStep: 0, pause: 0 } });
    await host!.act({ type: 'start' });
    await second!.act({ type: 'inspect', doorId: 2, useKey: false });
    await first.close();

    const restarted = await serve({ dataDir });
    const back = new Client(restarted.url);
    expect(await back.enter('resume', { code: host!.code, token: second!.token })).toEqual({ ok: true });
    const v = await back.until((x) => x.phase === 'info');
    expect(v.me).toMatchObject({ keys: 39, inspected: [{ doorId: 2 }] });
    expect(v.remainingMs).toBeGreaterThan(0);
  });
});
