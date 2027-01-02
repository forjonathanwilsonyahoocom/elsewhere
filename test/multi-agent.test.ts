import { describe, it, expect, vi } from 'vitest';
import { AgentImpl } from '../src/agent/Agent';
import { createAgentRegistry } from '../src/agent/AgentRegistry';
import { SemanticPerception } from '../src/agent/Perception';
import { ExperienceStream } from '../src/events/ExperienceStream';
import { vec3 } from '../src/world/WorldModel';
import { Universe } from '../src/universe/Universe';

/**
 * Milestone 1B.2 — multiple independent agents.
 *
 * Runs the required integration scenario end-to-end: two agents register as
 * world occupants, observe the world, inspect each other, select each other's
 * perception stream, and move toward each other while retaining independent
 * state.
 */
describe('Milestone 1B.2 — multiple independent agents', () => {
  const universe = new Universe();

  it('runs the full 8-step integration scenario', async () => {
    const world = universe.getWorld('garden');
    const stream = new ExperienceStream('garden', 's');
    // Wire the stream to the world so events and stream selection work
    world.setStream(stream);
    const registry = createAgentRegistry(stream);

    // 1. Instantiate two independent agents in the same world.
    const agentA = registry.register({
      id: 'agent-a', name: 'Agent A', worldId: 'garden',
      position: vec3(0, 1.6, 6),
      viewpoint: vec3(0, 0, -1),
    });
    const agentB = registry.register({
      id: 'agent-b', name: 'Agent B', worldId: 'garden',
      position: vec3(0, 1.6, -6),
      viewpoint: vec3(0, 0, -1),
    });
    expect(agentA).toBeInstanceOf(AgentImpl);
    expect(agentB).toBeInstanceOf(AgentImpl);

    // 2. Register both agents and verify that both become world occupants.
    world.registerAgentEntity(agentA);
    world.registerAgentEntity(agentB);
    expect(world.hasEntity('agent-a')).toBe(true);
    expect(world.hasEntity('agent-b')).toBe(true);
    const occupancies = world.occupancies();
    expect(occupancies).toContainEqual({
      kind: 'occupies', subject: 'agent-a', object: world.getDefaultEntranceId(),
    });
    expect(occupancies).toContainEqual({
      kind: 'occupies', subject: 'agent-b', object: world.getDefaultEntranceId(),
    });

    // 3. Move Agent B to a known location.
    world.updateEntityPosition('agent-b', vec3(0, 1.6, 0));
    expect(agentB.position).toEqual(vec3(0, 1.6, 0));

    // 4. Have Agent A observe the world and discover Agent B.
    const perception = new SemanticPerception(world, stream);
    const observed = await perception.observe('garden');
    expect(observed).toContain('agent-b');

    // 5. Have Agent A inspect Agent B and discover its current position.
    const inspected = await perception.inspect('agent-a', 'agent-b');
    expect(inspected.entity.id).toBe('agent-b');
    expect(inspected.entity.position).toEqual(vec3(0, 1.6, 0));

    // 6. Have Agent A select Agent B's perception stream.
    const selection = await agentA.selectPerceptionStream('agent-b');
    expect(selection.ok).toBe(true);
    expect(selection.stream).toBe(stream);
    const unsubscribe = selection.unsubscribe;
    expect(typeof unsubscribe).toBe('function');

    // 7. Move Agent A toward Agent B's location.
    world.updateEntityPosition('agent-a', vec3(0, 1.6, 3));
    expect(agentA.position).toEqual(vec3(0, 1.6, 3));

    // 8. Verify that both agents independently retain their state and that the
    // semantic world model reflects their resulting positions.
    agentA.setState('moving');
    agentB.setState('idle');
    expect(agentA.state).toBe('moving');
    expect(agentB.state).toBe('idle');
    expect(world.getEntity('agent-a')?.position).toEqual(vec3(0, 1.6, 3));
    expect(world.getEntity('agent-b')?.position).toEqual(vec3(0, 1.6, 0));
  });
});

describe('independent state — no cross-mutation', () => {
  const universe = new Universe();

  it('selecting a stream does not mutate the other agent', async () => {
    const world = universe.getWorld('garden');
    const stream = new ExperienceStream('garden', 's');
    // Wire the stream to the world so stream selection works
    world.setStream(stream);
    const registry = createAgentRegistry(stream);
    const agentA = registry.register({
      id: 'agent-a', name: 'Agent A', worldId: 'garden',
      position: vec3(0, 1.6, 6),
    });
    const agentB = registry.register({
      id: 'agent-b', name: 'Agent B', worldId: 'garden',
      position: vec3(0, 1.6, -6),
    });
    world.registerAgentEntity(agentA);
    world.registerAgentEntity(agentB);

    const before = agentB.position;
    const selection = await agentA.selectPerceptionStream('agent-b');
    expect(selection.ok).toBe(true);
    expect(agentB.position).toEqual(before);
    expect(agentB.state).toBe('idle');
    expect(agentB.capabilities).toEqual({
      canMove: true, canLook: true, canInteract: true, canObserve: true,
    });

    // Unsubscribing detaches cleanly.
    if (selection.unsubscribe) selection.unsubscribe();
    expect(world.getEntity('agent-b')?.position).toEqual(vec3(0, 1.6, -6));
  });

  it('fails cleanly for an unknown world id', async () => {
    const agent = new AgentImpl({ id: 'a', name: 'A', worldId: 'w' });
    const result = await agent.selectPerceptionStream('unknown-world');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });
});

describe('selectPerceptionStream events', () => {
  const universe = new Universe();

  it('surfaces the other agent\'s perceptual events through the event stream', async () => {
    const world = universe.getWorld('garden');
    const stream = new ExperienceStream('garden', 's');
    // Wire the stream to the world so events are emitted
    world.setStream(stream);
    const registry = createAgentRegistry(stream);
    const agentA = registry.register({
      id: 'agent-a', name: 'Agent A', worldId: 'garden',
      position: vec3(0, 1.6, 6),
    });
    const agentB = registry.register({
      id: 'agent-b', name: 'Agent B', worldId: 'garden',
      position: vec3(0, 1.6, -6),
    });
    world.registerAgentEntity(agentA);
    world.registerAgentEntity(agentB);

    const received: string[] = [];
    const spy = vi.fn((event: any) => received.push(event.kind));
    stream.subscribe(spy);

    await agentA.selectPerceptionStream('agent-b');
    // Agent B makes an observation so the stream emits an 'observe' event
    await agentB.observe();
    agentB.setState('moving');
    world.updateEntityPosition('agent-b', vec3(0, 1.6, 0));

    expect(received).toContain('agent-moved');
    expect(received).toContain('observe');
  });
});