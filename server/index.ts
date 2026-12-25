import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';

const here = dirname(fileURLToPath(import.meta.url));
const clientDir = [join(here, 'client'), join(here, '../dist/client')].find((dir) => existsSync(join(dir, 'index.html')));

const { http, close } = createApp({
  dataDir: process.env.DATA_DIR || null,
  clientDir: clientDir ?? null,
  trustProxy: process.env.TRUST_PROXY === '1',
});

const port = Number(process.env.PORT) || 3000;
http.listen(port, () => console.log(`Doors & Keys is running on http://localhost:${port}`));

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    void close().then(() => process.exit(0));
  });
}
