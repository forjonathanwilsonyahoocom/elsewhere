// test/concurrent.test.ts
import { describe, it, expect } from 'vitest';
import server from '../src/server/index';
// import { agentRegistry } from '../src/server/index';
import { bootstrapWorld } from '../src/world/bootstrap';

describe('Concurrent sessions', async () => {
  // bootstrap once
  const worldId = 'concurrent';
  bootstrapWorld({ worldId });

  // helper to create a session via the server
  async function createSession(agentId: string) {
    const res = await server.inject({
      method: 'POST',
      url: `/sessions`,
      payload: { agentId },
    });
    const body = JSON.parse(res.payload);
    return body.sessionId;
  }
  // helper to create a session via the server
  async function createAgent(sessionId: string, id: string) {
    const res = await server.inject({
      method: 'POST',
      url: `/agents/${sessionId}`,
      payload: { id },
    });
    const body = JSON.parse(res.payload);
    return body.id;
  }

  it('fires concurrent tool calls on same agent via different sessions', async () => {
    const sid1 = await createSession(worldId);
    const agent1 = await createAgent(sid1, "bob")
    const sid2 = await createSession(worldId);
    const agent2 = await createAgent(sid2, agent1)


    expect(agent1).toBe(agent2);

    // two concurrent moveTo calls
    const [r1, r2] = await Promise.all([
      server.inject({
        method: 'POST',
        url: `/sessions/${sid1}/tool-calls`,
        payload: { tool: 'move_to', args: { x: 5, y: 1.6, z: 5 } },
      }),
      server.inject({
        method: 'POST',
        url: `/sessions/${sid2}/tool-calls`,
        payload: { tool: 'move_to', args: { x: -5, y: 1.6, z: -5 } },
      }),
    ]);
    const body1 = JSON.parse(r1.payload);
    const body2 = JSON.parse(r2.payload);
    expect(body1.ok).toBe(true);
    expect(body2.ok).toBe(true);

    // final position should be one of the two (mutex ensures no race)
    // const finalPos = session.world.getAgentRegistry().get(agent2)!.position;
    // const ok1 = finalPos.x === 5 && finalPos.z === 5;
    // const ok2 = finalPos.x === -5 && finalPos.z === -5;
    // expect(ok1 || ok2).toBe(true);
  });
});
