import { describe, it, expect, vi } from 'vitest';
import { AgentRegistryImpl } from '../src/agent/AgentRegistry';
import { SemanticPerception } from '../src/agent/Perception';
import { AgentActions } from '../src/agent/Actions';
import { createToolDispatcher } from '../src/agent/tools';
import { ExperienceStream } from '../src/events/ExperienceStream';
import { vec3 } from '../src/world/WorldModel';
import { bootstrapWorld } from '../src/world/bootstrap';
import { Mutex } from '../src/utils/Mutex';

async function setupAgent() {
  const mutex = new Mutex(); // Single shared mutex instance
  const { world } = await bootstrapWorld({ worldId: 'w', mutex: mutex });
  const stream = new ExperienceStream('w', 's');
  
  // Use the shared mutex instance
  const registry = new AgentRegistryImpl(stream);
  const agent = registry.register({
    id: 'agent-1', name: 'Resident', worldId: 'w',
    position: vec3(0, 1.6, 6),
    viewpoint: vec3(0, 0, -1),
  });
  const perception = new SemanticPerception(world, stream);
  const actions = new AgentActions(mutex, agent, world, stream);
  const dispatcher = createToolDispatcher(agent, perception, actions);
  return { world, agent, stream, actions, dispatcher };
}

describe('AgentActions', () => {
  it('moveTo updates position and emits an event', async () => {
    const { agent, stream, actions } = await setupAgent();
    const spy = vi.fn();
    stream.subscribe(spy);
    const result = await actions.moveTo(vec3(1, 1.6, 1));
    expect(result.ok).toBe(true);
    expect(result.applied).toBe(true);
    expect(agent.position).toEqual(vec3(1, 1.6, 1));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].kind).toBe('agent-moved');
  });

  it('moveTo is rejected when the agent cannot move', async () => {
    const { agent, actions } = await setupAgent();
    agent.capabilities.canMove = false;
    const result = await actions.moveTo(vec3(1, 1.6, 1));
    expect(result.ok).toBe(false);
    if (result.ok == false) expect(result.reason).toBe('no-move-capability');
  });

  it('lookAt rotates the viewpoint toward the entity', async () => {
    const { agent, actions } = await setupAgent();
    const result = await actions.lookAt('floating-lantern');
    expect(result.ok).toBe(true);
    // Lantern is at (0, 1.5, 0); agent at (0, 1.6, 6). Direction should point toward -z.
    expect(agent.viewpoint.z).toBeLessThan(0);
    expect(Math.abs(agent.viewpoint.z)).toBeGreaterThan(0.9);
  });

  it('lookAt is rejected for unknown entities', async () => {
    const { actions } = await setupAgent();
    const result = await actions.lookAt('nope');
    expect(result.ok).toBe(false);
    if (result.ok == false) expect(result.reason).toBe('unknown-entity');
  });

  it('approach moves halfway toward the entity', async () => {
    const { agent, actions } = await setupAgent();
    // Agent at z=6, lantern at z=0. Halfway is z=3.
    const result = await actions.approach('floating-lantern');
    expect(result.ok).toBe(true);
    expect(agent.position.z).toBeCloseTo(3, 5);
  });

  it('approach is a no-op when already adjacent', async () => {
    const { agent, actions } = await setupAgent();
    agent.setPosition(vec3(0, 1.6, 0.1)); // very close to lantern at z=0
    const result = await actions.approach('floating-lantern');
    expect(result.ok).toBe(true);
    expect(agent.position.z).toBeCloseTo(0.1, 5);
  });

  it('interact records intent and emits an event for interactable entities', async () => {
    const { stream, actions } = await setupAgent();
    const spy = vi.fn();
    stream.subscribe(spy);
    const result = await actions.interact('floating-lantern', 'inspect');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.changes).toContain('intent: inspect Floating Lantern');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].kind).toBe('agent-interacted');
    expect(spy.mock.calls[0][0].targetId).toBe('floating-lantern');
  });

  it('interact is rejected for non-interactable entities', async () => {
    const { actions } = await setupAgent();
    const result = await actions.interact('garden', 'grab');
    expect(result.ok).toBe(false);
    if (result.ok == false) expect(result.reason).toBe('not-interactable');
  });
});

describe('ToolDispatcher', () => {
  it('routes observe, inspect, capture_view, move_to, look_at, approach, interact', async () => {
    const { } = await setupAgent();
    const result = await dispatchSequence();
    expect(result).toBe(true);
  });

  async function dispatchSequence(): Promise<boolean> {
    const { dispatcher } = await setupAgent();
    const results: unknown[] = [];
    const p = async () => {
      results.push(await dispatcher.dispatch({ tool: 'observe', args: { agentId: 'agent-1' } }));
      results.push(await dispatcher.dispatch({ tool: 'inspect', args: { entityId: 'floating-lantern' } }));
      results.push(await dispatcher.dispatch({ tool: 'capture_view', args: { agentId: 'agent-1' } }));
      results.push(await dispatcher.dispatch({ tool: 'move_to', args: { x: 1, y: 1.6, z: 1 } }));
      results.push(await dispatcher.dispatch({ tool: 'look_at', args: { entityId: 'floating-lantern' } }));
      results.push(await dispatcher.dispatch({ tool: 'approach', args: { entityId: 'floating-lantern' } }));
      results.push(await dispatcher.dispatch({ tool: 'interact', args: { entityId: 'floating-lantern', action: 'inspect' } }));
    };
    await p();
    return results.every((r) => (r as { ok: boolean }).ok === true);
  }

  it('rejects unknown tools', async () => {
    const { dispatcher } = await setupAgent();

    // Force the compiler to accept an invalid tool name
    const result = await dispatcher.dispatch(
      { tool: 'teleport', args: {} } as any
    );

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Unknown tool');
  });
});
