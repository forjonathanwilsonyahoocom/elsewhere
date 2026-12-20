import { spawn } from 'child_process';
import { promisify } from 'util';
import { resolve } from 'path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const exec = promisify(require('child_process').exec);

// Helper to start the server and return the port
async function startServer(): Promise<{ port: number; kill: () => void }> {
  const buildDir = resolve(__dirname, '..', 'dist');
  // Build if not already built
  await exec('npm run build', { cwd: resolve(__dirname, '..') });
  // Start the server on a random port
  const server = spawn('node', ['dist/main.js'], {
    cwd: resolve(__dirname, '..'),
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  server.stdout.on('data', (d) => (stdout += d.toString()));
  const kill = () => server.kill();
  // Wait for the server to output the listening port
  await new Promise<void>((resolve) => {
    const check = () => {
      const match = stdout.match(/Listening on port (\d+)/);
      if (match) resolve();
      else setTimeout(check, 50);
    };
    check();
  });
  const port = parseInt(stdout.match(/Listening on port (\d+)/)![1], 10);
  return { port, kill };
}

describe('curl integration', () => {
  let serverInfo: { port: number; kill: () => void };
  beforeAll(async () => {
    serverInfo = await startServer();
  }, 20000);
  afterAll(() => {
    if (serverInfo) serverInfo.kill();
  });

  it('performs a full curl sequence', async () => {
    const { port } = serverInfo;
    // 1. Observe initial state
    const { stdout: observe1 } = await exec(`curl -s http://localhost:${port}/observe`);
    expect(observe1).toContain('agent');
    // 2. Move to an entity
    const { stdout: move } = await exec(`curl -s -X POST http://localhost:${port}/move_to -H 'Content-Type: application/json' -d '{"entity":"bench"}'`);
    expect(move).toContain('success');
    // 3. Observe after move
    const { stdout: observe2 } = await exec(`curl -s http://localhost:${port}/observe`);
    expect(observe2).toContain('bench');
    // 4. Interact with the bench
    const { stdout: interact } = await exec(`curl -s -X POST http://localhost:${port}/interact -H 'Content-Type: application/json' -d '{"entity":"bench"}'`);
    expect(interact).toContain('interacted');
  });
});
