// test/concurrent.test.ts
import { describe, it, expect } from 'vitest';
import server from '../src/server/index';

describe('Concurrent sessions', async () => {
  // bootstrap once
  const worldId = 'default';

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
  async function createAgent(sessionId: string, name: string) {
    const res = await server.inject({
      method: 'POST',
      url: `/agents/${sessionId}`,
      payload: { name },
    });
    const body = JSON.parse(res.payload);
    return body.name;
  }

  // helper to create a session via the server
  async function observe(sessionId: string) {
    const res = await server.inject({
      method: 'POST',
      url: `/sessions/${sessionId}/tool-calls`,
      payload: { tool: 'observe', args: {} },
    });
    const body = JSON.parse(res.payload);
    // observe returns a string array of entity IDs in result
    return body.result;
  }

  it('fires concurrent tool calls on same agent via different sessions', async () => {
    const sid1 = await createSession(worldId);
    const agent1 = await createAgent(sid1, "bob")
    const sid2 = await createSession(worldId);
    const agent2 = await createAgent(sid2, "alice")

    expect(agent1).toBe("bob");
    expect(agent2).toBe("alice");

    const bobsView = await observe(sid1)
    
    const alicesView = await observe(sid2)
    
    expect(bobsView).toContain("alice")
    expect(alicesView).toContain("bob")

  });
});
