/** Adds simulated players to a running room: npm run bots -- --room 123456 --count 3 */
import { parseArgs } from 'node:util';
import { io } from 'socket.io-client';
import type { GameView } from '../shared/types';
import { botAction } from './bot';

const { values } = parseArgs({
  options: {
    room: { type: 'string' },
    count: { type: 'string', default: '3' },
    url: { type: 'string', default: 'http://localhost:3000' },
    delay: { type: 'string', default: '1200' },
  },
});
if (!values.room) {
  console.error('Usage: npm run bots -- --room 123456 [--count 3] [--url http://localhost:3000] [--delay 1200]');
  process.exit(1);
}
const names = ['سلمى', 'كريم', 'ياسمين', 'مروان', 'هنا', 'زياد', 'فريدة', 'طارق', 'ملك', 'سيف', 'نور', 'حمزة', 'جنى', 'عمر', 'ليلى'];
const delay = Number(values.delay);

for (let i = 0; i < Number(values.count); i++) {
  const socket = io(values.url, { transports: ['websocket'], forceNew: true });
  let token = '';
  let timer: NodeJS.Timeout | undefined;
  let sent = 0;
  socket.on('connect', async () => {
    const seat = { code: values.room, name: names[i % names.length], avatar: (i + 3) % 16, token };
    const reply = await socket.emitWithAck(token ? 'resume' : 'join', seat);
    if (!reply.ok) {
      console.error(`${seat.name}: ${reply.code}`);
      socket.disconnect();
    } else if (reply.token) token = reply.token;
  });
  socket.on('removed', () => socket.disconnect());
  socket.on('view', (view: GameView) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const action = botAction(view, Math.random);
      if (action) socket.emit('action', { id: `${i}-${sent++}`, action }, () => {});
    }, view.pauseMs + delay * (0.5 + Math.random()));
  });
}
