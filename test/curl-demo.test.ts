// test/curl-demo.test.ts
import { spawn } from 'child_process';
import { promisify } from 'util';
import { resolve } from 'path';
import fetch from 'node-fetch';
import { existsSync } from 'fs';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const exec = promisify(require('child_process').exec);

/** Simple breadcrumb logger – writes to console and stores the string */
function breadcrumb(msg: string) {
  console.log(`[breadcrumb] ${msg}`);
}

/** Capture the server stdout in a variable so we can print it if we need to */
async function startServer(): Promise<{ port: number; kill: () => void; rawLog: string }> {
  const buildDir = resolve(__dirname, '..', 'dist');

  if (!existsSync(buildDir) || !existsSync(resolve(buildDir, 'index.html'))) {
    breadcrumb('Building the Vite bundle...');
    await exec('npm run build', { cwd: resolve(__dirname, '..') });
    breadcrumb('Build finished.');
  }

  breadcrumb('Spawning vite preview...');
  const server = spawn('npx', ['vite', 'preview', '--port', '0'], {
    cwd: resolve(__dirname, '..'),
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let rawLog = '';
  const add = (txt: string) => {
    rawLog += txt;
    // console.log('[vite]', txt.trim());   // optional
  };

  server.stdout.on('data', (d) => add(d.toString()));
  server.stderr.on('data', (d) => add(d.toString()));

  // Log errors & exit codes – they’ll help you see *why* the preview died
  server.on('error', (e) => console.error('preview error', e));
  server.on('exit', (code) => console.warn('preview exited', code));

  const kill = () => server.kill();

  // 30 s is generous on CI, 20 s is sometimes too tight
  const port = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Vite preview did not start in time')),
      30000,
    );

    const poll = () => {
      // The preview output may have a leading "➜  Local:" arrow or other prefixes.
      // Grab the first http://localhost:<port> instance we find.
      const match = rawLog.match(/http:\/\/localhost:(\d+)/);
      if (match) {
        clearTimeout(timer);
        breadcrumb(`Vite preview listening on port ${match[1]}`);
        resolve(parseInt(match[1], 10));
      } else {
        setTimeout(poll, 100);
      }
    };
    poll();
  });

  return { port, kill, rawLog };
}

describe('curl integration', () => {
  let serverInfo: { port: number; kill: () => void; rawLog: string };

  beforeAll(async () => {
    breadcrumb('Starting server...');
    serverInfo = await startServer();
    breadcrumb('Server started.');
  }, 30000); // 30 s is plenty for preview to spin up

  afterAll(() => {
    if (serverInfo) {
      breadcrumb('Killing server...');
      serverInfo.kill();
    }
  });

  it('performs a full curl sequence', async () => {
    const { port } = serverInfo;

    // 1. Observe initial state
    breadcrumb(`GET /observe (port ${port})`);
    const observe1 = await fetch(`http://localhost:${port}/observe`).then(r => r.text());
    expect(observe1).toContain('agent');

    // 2. Move to an entity
    breadcrumb(`POST /move_to`);
    const move = await fetch(`http://localhost:${port}/move_to`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'bench' }),
    }).then(r => r.text());
    expect(move).toContain('success');

    // 3. Observe after move
    breadcrumb(`GET /observe (after move)`);
    const observe2 = await fetch(`http://localhost:${port}/observe`).then(r => r.text());
    expect(observe2).toContain('bench');

    // 4. Interact with the bench
    breadcrumb(`POST /interact`);
    const interact = await fetch(`http://localhost:${port}/interact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'bench' }),
    }).then(r => r.text());
    expect(interact).toContain('interacted');
  });
});