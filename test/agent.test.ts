import { describe, it, expect, vi } from 'vitest';
import { AgentImpl, createAgent, defaultCapabilities } from '../src/agent/Agent';
import { AgentRegistryImpl, createAgentRegistry } from '../src/agent/AgentRegistry';
import { ExperienceStream } from '../src/events/ExperienceStream';
import { vec3, quatFromVec3, defaultRotation } from '../src/world/WorldModel';
import { Universe } from '../src/universe/Universe';


describe('AgentImpl', () => {
  
  it('has full default capabilities', () => {
    expect(defaultCapabilities()).toEqual({ canMove: true, canLook: true, canInteract: true, canObserve: true });
  });

  it('defaults position/orientation/viewpoint', () => {
    const agent = new AgentImpl({ id: 'a', name: 'A', worldId: 'w' });
    expect(agent.position).toEqual(vec3(0, 1.6, 0));
    expect(agent.rotation).toEqual(quatFromVec3(defaultRotation()));
    expect(agent.getViewpoint()).toEqual(vec3(0, 0, -1));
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
    expect(agent.getViewpoint()).toEqual(vec3(1, 0, 0));
    agent.setState('moving');
    expect(agent.state).toBe('moving');
  });

  it('creates an agent and emits an agent-created event', () => {
    const stream = new ExperienceStream('w', 's');
    const spy = vi.fn();
    stream.subscribe(spy);
    const { agent } = createAgent({ id: 'a', name: 'A', worldId: 'w' }, undefined, stream);
    expect(agent.id).toBe('a');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].kind).toBe('agent-created');
  });
});

describe('AgentRegistry', () => {
  it('registers, gets, lists, and removes agents', () => {
    const registry = new AgentRegistryImpl();
    const a = registry.register({ id: 'a', name: 'A', worldId: 'w' });
    const b = registry.register({ id: 'b', name: 'B', worldId: 'w' });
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

  it('surfaces agent state transitions as events', () => {
    const stream = new ExperienceStream('w', 's');
    const spy = vi.fn();
    stream.subscribe(spy);
    const registry = new AgentRegistryImpl(stream);
    registry.register({ id: 'a', name: 'A', worldId: 'w' });
    const agent = registry.get('a')!;
    agent.setState('moving');
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[0][0].kind).toBe('agent-created');
    expect(spy.mock.calls[1][0].kind).toBe('agent-registered');
  });
});

describe('end-to-end agent lifecycle', () => {
  const universe = new Universe();

  it('registers an independent agent in a bootstrapped world', () => {
    const world = universe.getWorld('w');
    const stream = new ExperienceStream('w', 's');
    const registry = createAgentRegistry(stream);
    const agent = registry.register({
      id: 'agent-1', name: 'Resident', worldId: 'w',
      position: vec3(0, 1.6, 6),
      viewpoint: vec3(0, 0, -1),
    });
    expect(agent.id).toBe('agent-1');
    expect(agent.capabilities.canObserve).toBe(true);
    expect(world.hasEntity('garden')).toBe(true);
  });
});
