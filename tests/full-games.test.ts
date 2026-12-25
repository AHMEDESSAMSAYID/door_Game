import { afterAll, describe, expect, it } from 'vitest';
import { botAction } from '../scripts/bot';
import { seeded } from './helpers';
import { cleanUp, room, serve } from './network';

afterAll(cleanUp);

describe.concurrent.each([4, 6, 8, 16])('a real server with %i clients', (count) => {
  it('plays a full game, with drops and reconnections along the way', async () => {
    const { url } = await serve({ messagesPerSecond: 1000 });
    const clients = await room(url, count);
    const random = seeded(count);
    let drops = 0;
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => (finish = resolve));

    clients.forEach((c) => {
      let timer: NodeJS.Timeout | undefined;
      c.onView = () => {
        clearTimeout(timer);
        if (c.view!.phase === 'finished') {
          if (clients.every((x) => x.view?.phase === 'finished')) finish();
          return;
        }
        timer = setTimeout(async () => {
          if (!c.socket.connected) return;
          if (drops < count && c !== clients[0] && random() < 0.05) {
            drops++;
            const before = c.view!;
            c.socket.disconnect();
            c.connect();
            expect(await c.enter('resume', { code: clients[0]!.code, token: c.token })).toEqual({ ok: true });
            await c.until((v) => v !== before);
            expect(c.view!.me.id).toBe(before.me.id);
            return;
          }
          const action = botAction(c.view!, random);
          if (action) c.socket.emit('action', { id: Math.random().toString(36), action }, (r: { ok: boolean }) => !r.ok && c.onView?.());
        }, 1 + random() * 3);
      };
    });
    expect(await clients[0]!.act({ type: 'start' })).toEqual({ ok: true });
    await finished;

    expect(drops).toBeGreaterThan(0);
    const boards = clients.map((c) => c.view!.players.map((p) => [p.id, p.score]));
    for (const b of boards) expect(b).toEqual(boards[0]);
    expect(clients[0]!.view!.history).toHaveLength(5);
    expect(clients[0]!.view!.winners.length).toBeGreaterThan(0);
  }, 120_000);
});
