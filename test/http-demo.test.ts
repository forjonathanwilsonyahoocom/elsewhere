// test/http-demo.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fetch from 'node-fetch';

// ← Import the helper that starts Fastify for us
import { startServer } from '../src/server/index.js';   // adjust the path if needed

describe('http integration', () => {
  let serverInfo: { server: import('fastify').FastifyInstance; url: string; port: number };
  let sessionId: string | undefined;

  beforeAll(async () => {
    // start the Fastify server on a random free port
    serverInfo = await startServer();          // returns { server, url, port }
    const { url } = serverInfo;

    // --- create a test agent -----------------------------------------
    const createAgentRes = await fetch(`${url}/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'alice' }),
    });

    const agentJson = (await createAgentRes.json()) as { id: string };
    const agentId = agentJson.id;
    console.log("agentId" , agentId)
    // --- create a test session ----------------------------------------
    const createRes = await fetch(`${url}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: agentId }),
    });

    const json = (await createRes.json()) as { sessionId: string };
    sessionId = json.sessionId;
    expect(sessionId).toBeTruthy();
  }, 30000);

  afterAll(() => {
    // shut down the Fastify instance cleanly
    serverInfo?.server?.close();
  });

  it('performs a full http sequence', async () => {
    const { port } = serverInfo;
    const base = `http://localhost:${port}/sessions/${sessionId}`;

    // 1. Observe initial state
    const observe1 = await fetch(`${base}/tool-calls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: 'observe', args: {} }),
    }).then(r => r.text());
    console.log(observe1)
    expect(observe1).toContain('garden');
    expect(observe1).toContain('floating-lantern');

    // 2. Move to an entity
    const inspect = await fetch(`${base}/tool-calls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: 'inspect', args: { entityId: 'floating-lantern' } }),
    }).then(r => r.text());
    console.log(inspect)
    expect(inspect).toContain('warm');
    expect(inspect).toContain('position');

    const inspectObj = JSON.parse(inspect);
    const floatingLanternPos = inspectObj.result.entity.position; 


    // 2. Move to an entity
    const move = await fetch(`${base}/tool-calls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: 'move_to', args: floatingLanternPos }),
    }).then(r => r.text());
    console.log(move)
    expect(move).toContain('position set to');

    // 3. Observe after move
    const observe2 = await fetch(`${base}/tool-calls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: 'observe', args: {} }),
    }).then(r => r.text());
    console.log(observe2)
    expect(observe2).toContain('floating-lantern');

    // 4. Interact with the light from floating-lantern
    const interact2 = await fetch(`${base}/tool-calls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: 'interact', args: { entityId: 'lantern-light', action: "grab" } }),
    }).then(r => r.text());
    console.log(interact2)
    expect(interact2).toContain('Lantern Light does not support grab.');

    // 5. Interact with the floating-lantern
    const interact = await fetch(`${base}/tool-calls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: 'interact', args: { entityId: 'floating-lantern', action: "grab" } }),
    }).then(r => r.text());
    console.log(interact)
    expect(interact).toContain('Intent recorded: grab Floating Lantern.');

    
  });
});