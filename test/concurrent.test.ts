// test/concurrent.test.ts
import { describe, it, expect } from 'vitest';
import server from '../src/server/index';
import { registry } from '../src/server/index';
import { AgentOptions } from '../src/agent/Agent';
import { AgentActions } from '../src/agent/Actions';
import { Mutex } from '../src/utils/Mutex';
import { SemanticPerception } from '../src/agent/Perception';
import { bootstrapWorld } from '../src/world/bootstrap';
import { ExperienceStream } from '../src/events/ExperienceStream';
import { createToolDispatcher } from '../src/agent/tools';

describe('Concurrent sessions', async () => {
  // bootstrap once
  const worldId = 'concurrent';
  const { world } = bootstrapWorld({ worldId });

  // create agents
  const agentOpts: AgentOptions[] = [
    { id: 'a1', name: 'A1', worldId, position: { x: 0, y: 1.6, z: 0 }, viewpoint: { x: 0, y: 0, z: -1 } },
    { id: 'a2', name: 'A2', worldId, position: { x: 1, y: 1.6, z: 0 }, viewpoint: { x: 0, y: 0, z: -1 } },
    { id: 'a3', name: 'A3', worldId, position: { x: 2, y: 1.6, z: 0 }, viewpoint: { x: 0, y: 0, z: -1 } },
  ];
  agentOpts.forEach(o => registry.register(o));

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

  it('fires concurrent tool calls on same agent via different sessions', async () => {
    const sid1 = await createSession('a1');
    const sid2 = await createSession('a1');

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
    console.log(r1.payload);
    console.log(r2.payload);
    const body1 = JSON.parse(r1.payload);
    const body2 = JSON.parse(r2.payload);
    expect(body1.ok).toBe(true);
    expect(body2.ok).toBe(true);

    // final position should be one of the two (mutex ensures no race)
    const finalPos = registry.get('a1')!.position;
    const ok1 = finalPos.x === 5 && finalPos.z === 5;
    const ok2 = finalPos.x === -5 && finalPos.z === -5;
    expect(ok1 || ok2).toBe(true);
  });
});
