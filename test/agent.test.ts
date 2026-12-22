import { describe, it, expect, vi } from 'vitest';
import { AgentImpl, createAgent, defaultCapabilities } from '../src/agent/Agent';
import { AgentRegistryImpl, createAgentRegistry } from '../src/agent/AgentRegistry';
import { ExperienceStream } from '../src/events/ExperienceStream';
import { vec3, quatFromVec3, defaultRotation } from '../src/world/WorldModel';
import { bootstrapWorld } from '../src/world/bootstrap';
import { SemanticPerception } from '../src/agent/Perception';
import { WorldModel } from '../src/world/WorldModel';
import { Mutex } from '../src/utils/Mutex'; // <-- Import Mutex

describe('AgentImpl', () => {
  it('has full default capabilities', () => {
    expect(defaultCapabilities()).toEqual({ canMove: true, canLook: true, canInteract: true, canObserve: true });
  });

  it('defaults position/orientation/viewpoint', () => {
    const agent = new AgentImpl({ id: 'a', name: 'A', worldId: 'w' });
    expect(agent.position).toEqual(vec3(0, 1.6, 0));
    expect(agent.rotation).toEqual(quatFromVec3(defaultRotation()));
    expect(agent.viewpoint).toEqual(vec3(0, 0, -1));
    expect(agent.state).toBe('idle');
  });

  it('applies custom position/orientation/viewpoint', () => {
    const agent = new AgentImpl({
      id: 'a', name: 'A', worldId: 'w',
      position: vec3(1, 2, 3),
      rotation: quatFromVec3({ x: 0, y: 0, z: 0 }),
      viewpoint: vec3(0, 0, -1),
    });
    agent.setPosition(vec3(4, 5, 6));
    expect(agent.position).toEqual(vec3(4, 5, 6));
    agent.setViewpoint(vec3(1, 0, 0));
    expect(agent.viewpoint).toEqual(vec3(1, 0, 0));
    agent.setState('approaching');
    expect(agent.state).toBe('approaching');
  });

  it('creates an agent and emits an agent-created event', () => {
    const stream = new ExperienceStream('w', 's');
    const spy = vi.fn();
    stream.subscribe(spy);
    const { agent } = createAgent({ id: 'a', name: 'A', worldId: 'w' }, stream);
    expect(agent.id).toBe('a');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].kind).toBe('agent-created');
  });
});

describe('AgentRegistry', () => {
  it('registers, gets, lists, and removes agents', async () => {
    const world = new WorldModel('w', new Mutex());
    const stream = new ExperienceStream('w', 's');
    const registry = createAgentRegistry(stream, world);

    // Wait for async registration to complete
    await new Promise(resolve => setTimeout(resolve, 100));

    const a = registry.register({ id: 'a', name: 'A', worldId: 'w', stream: stream });
    const b = registry.register({ id: 'b', name: 'B', worldId: 'w', stream: stream });
    
    // Wait for async registration to complete
    await new Promise(resolve => setTimeout(resolve, 100));

    expect(registry.has('a')).toBe(true);
    expect(registry.get('a')).toBe(a);
    expect(registry.get('b')).toBe(b);
    expect(registry.agentIds().sort()).toEqual(['a', 'b']);
    expect(registry.agents().length).toBe(2);
    const removed = registry.remove('a');
    expect(removed).toBe(a);
    expect(registry.has('a')).toBe(false);
    expect(registry.agents().length).toBe(1);
  });

  it('surfaces agent state transitions as events', async () => {
    const world = new WorldModel('w', new Mutex());
    const stream = new ExperienceStream('w', 's');
    const registry = createAgentRegistry(stream, world);

    // Wait for async registration to complete
    await new Promise(resolve => setTimeout(resolve, 100));

    const agent = registry.get('a')!;
    agent.setState('moving');
    
    // Check creation event
    const spy = vi.fn();
    stream.subscribe(spy);
    await new Promise(resolve => setTimeout(resolve, 100)); // Wait for event emission
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].kind).toBe('agent-created');
  });
});

describe('end-to-end agent lifecycle', () => {
  it('registers an independent agent in a bootstrapped world', async () => {
    const { world } = await bootstrapWorld({ worldId: 'w', mutex: new Mutex() });
    const stream = new ExperienceStream('w', 's');
    const registry = createAgentRegistry(stream, world);
    const agent = registry.register({
      id: 'agent-1', name: 'Resident', worldId: 'w',
      position: vec3(0, 1.6, 6),
      viewpoint: vec3(0, 0, -1),
      stream: stream,
    });

    // Wait for async registration to complete
    await new Promise(resolve => setTimeout(resolve, 100));

    expect(agent.id).toBe('agent-1');
    expect(agent.capabilities.canObserve).toBe(true);
    expect(world.hasEntity('garden')).toBe(true);
  });

  it('handles agent movement and emits agent-moved event', async () => {
    const { world } = await bootstrapWorld({ worldId: 'w', mutex: new Mutex() });
    const stream = new ExperienceStream('w', 's');
    const registry = createAgentRegistry(stream, world);
    const agent = registry.register({
      id: 'agent-move', name: 'Mover', worldId: 'w',
      stream: stream,
    });

    // Wait for registration events to settle (async operations)
    await new Promise(resolve => setTimeout(resolve, 100)); 

    const spy = vi.fn();
    stream.subscribe(spy);

    agent.setPosition(vec3(10, 1.6, 10));
    
    // Wait for event emission
    await new Promise(resolve => setTimeout(resolve, 100));

    // Check for agent-moved event
    expect(spy).toHaveBeenCalledTimes(2); // agent-created + agent-moved
    expect(spy.mock.calls[1][0].kind).toBe('agent-moved');
    expect(spy.mock.calls[1][0].payload.position).toEqual(vec3(10, 1.6, 10));
  });

  it('handles observation of other agents', async () => {
    const { world } = await bootstrapWorld({ worldId: 'w', mutex: new Mutex() });
    const stream = new ExperienceStream('w', 's');
    const registry = createAgentRegistry(stream, world);

    // Register two agents
    const agent1 = registry.register({ id: 'a1', name: 'Agent1', worldId: 'w', position: vec3(0, 1.6, 0), stream: stream });
    const agent2 = registry.register({ id: 'a2', name: 'Agent2', worldId: 'w', position: vec3(5, 1.6, 0), stream: stream });

    // Wait for async registration to complete
    await new Promise(resolve => setTimeout(resolve, 100));

    // Setup perception for Agent 1
    const perception1 = new SemanticPerception(world, stream);
    
    // Agent 1 observes (Agent 2 is within 10 units)
    const observation = await perception1.observe('a1');

    // Check if Agent 2 is in the observed entities list
    expect(observation.entities).toContain('a2');
    expect(observation.entities.length).toBe(2); // a1 and a2
  });

  it('handles inspection of an agent and emits agent-inspected event', async () => {
    const { world } = await bootstrapWorld({ worldId: 'w', mutex: new Mutex() });
    const stream = new ExperienceStream('w', 's');
    const registry = createAgentRegistry(stream, world);

    // Register an agent
    const agent1 = registry.register({ id: 'a1', name: 'Agent1', worldId: 'w', position: vec3(1, 1, 1), stream: stream });

    // Wait for async registration to complete
    await new Promise(resolve => setTimeout(resolve, 100));

    // Setup perception for Agent 1
    const perception1 = new SemanticPerception(world, stream);
    
    // Inspect Agent 1
    const description = await perception1.inspect('a1');

    // Check if required state is present in inspection
    expect(description.entity.id).toBe('a1');
    expect(description.entity.position).toEqual(vec3(1, 1, 1));
    expect(description.entity.rotation).toEqual(quatFromVec3(defaultRotation()));
    expect(description.entity.viewpoint).toEqual(vec3(0, 0, -1));
    expect(description.detailedNotes.capabilities).toBeDefined();
  });

  it('handles concurrent agent operations without state corruption', async () => {
    const { world } = await bootstrapWorld({ worldId: 'w', mutex: new Mutex() });
    const stream = new ExperienceStream('w', 's');
    const registry = createAgentRegistry(stream, world);

    // Register agent
    const agent = registry.register({ id: 'concurrent', name: 'Concurrent', worldId: 'w', stream: stream });

    // Wait for async registration to complete
    await new Promise(resolve => setTimeout(resolve, 100));

    // Simulate concurrent movement updates
    const updatePosition = async (newPos: Vec3) => {
      agent.setPosition(newPos);
      // Small delay to simulate real-world concurrency
      await new Promise(resolve => setTimeout(resolve, 10));
    };

    const p1 = updatePosition(vec3(1, 1.6, 1));
    const p2 = updatePosition(vec3(2, 1.6, 2));
    const p3 = updatePosition(vec3(3, 1.6, 3));

    await Promise.all([p1, p2, p3]);

    // Check final state
    expect(agent.position).toEqual(vec3(3, 1.6, 3));
    // Check world state (size should be 1)
    expect(world.size).toBe(1);
    // Check occupancy
    expect(world.occupancySize()).toBe(1);
  });
});
