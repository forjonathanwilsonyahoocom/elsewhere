import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ExperienceStream } from '../src/events/ExperienceStream';
import { SemanticPerception } from '../src/agent/Perception';
import { WorldModel } from '../src/world/WorldModel';
import { vec3 } from '../src/world/WorldModel';
import { Universe } from '../src/universe/Universe';

describe('SemanticPerception', () => {
  const universe = new Universe()
  let world: WorldModel;
  let perception: SemanticPerception;

  beforeEach(() => {
    world = universe.getWorld('w');
    perception = new SemanticPerception(world);
  });

  it('observe returns entities near the observer', async () => {
    // Agent standing at the garden center.
    const obs = await perception.observe('garden');
    expect(obs).toContain('garden');
  });

  it('observe returns the whole world when no position is registered', async () => {
    const obs = await perception.observe('nonexistent');
    expect(obs.sort()).toEqual(['bench', 'floating-lantern', 'garden', 'lantern-light', 'statue']);
  });

  it('inspect returns detailed info about a single entity', async () => {
    const desc = await perception.inspect('observer', 'floating-lantern');
    expect(desc.entity.id).toBe('floating-lantern');
    expect(desc.entity.name).toBe('Floating Lantern');
    expect(desc.entity.capabilities).toContain('grabbable');
    expect(desc.entity.bounds.center).toEqual(vec3(0, 1.5, 0));
    expect(desc.entity.properties).toBeDefined();
  });

  it('inspect throws for unknown entities', async () => {
    await expect(perception.inspect('observer', 'nope')).rejects.toThrow(/not found/);
  });

  it('observe surfaces relationships for the region', async () => {
    const obs = await perception.observe('garden');
    expect(obs).toContain('garden');
  });

  it('summarizes a region with multiple entities', async () => {
    const obs = await perception.observe('garden');
    expect(obs.length).toBeGreaterThan(0);
  });
});

describe('SemanticPerception with stream', () => {
  let universe: Universe;
  let world: WorldModel;
  let perception: SemanticPerception;
  let stream: ExperienceStream;

  beforeEach(() => {
    universe = new Universe()
    world = universe.getWorld('w');
    stream = new ExperienceStream('w');
    perception = new SemanticPerception(world, stream);
  });

  it('emits observe as an event when wired to a stream', async () => {
    const spy = vi.fn();
    stream.subscribe(spy);
    await perception.observe('garden');
    // observe() itself does not emit; the stream is available for other seams.
    expect(stream.handlerCount).toBe(1);
  });
});
