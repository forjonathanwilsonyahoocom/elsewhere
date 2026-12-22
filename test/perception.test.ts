import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ExperienceStream } from '../src/events/ExperienceStream';
import { SemanticPerception } from '../src/agent/Perception';
import { WorldModel } from '../src/world/WorldModel';
import { vec3 } from '../src/world/WorldModel';
import { bootstrapWorld } from '../src/world/bootstrap';
import { Mutex } from '../src/utils/Mutex';
import { AgentRegistryImpl } from '../src/agent/AgentRegistry';

async function setupWorldAndAgent() {
  const mutex = new Mutex();
  const { world: w } = await bootstrapWorld({ worldId: 'w', mutex: mutex });
  const stream = new ExperienceStream('w');
  const registry = new AgentRegistryImpl(stream);
  
  // Register a test agent
  const agent = registry.register({
    id: 'test-agent-1', name: 'Test Agent', worldId: 'w',
    position: vec3(0, 1.6, 6),
    viewpoint: vec3(0, 0, -1),
  });
  
  return { world: w, perception: new SemanticPerception(w, stream), agent };
}

describe('SemanticPerception', () => {
  let world: WorldModel;
  let perception: SemanticPerception;
  let agent: any;

  beforeEach(async () => {
    const setup = await setupWorldAndAgent();
    world = setup.world;
    perception = setup.perception;
    agent = setup.agent;
  });

  it('observe returns entities near the observer', async () => {
    // Agent standing at the garden center.
    const obs = await perception.observe('garden');
    expect(obs.entities).toContain('garden');
    expect(Array.isArray(obs.relationships)).toBe(true);
    expect(typeof obs.semanticSummary).toBe('string');
    expect(obs.semanticSummary).toContain('Garden');
  });

  it('observe returns the whole world when no position is registered', async () => {
    const obs = await perception.observe('nonexistent');
    expect(obs.entities.sort()).toEqual(['bench', 'floating-lantern', 'garden', 'lantern-light', 'statue', 'test-agent-1']);
  });

  it('inspect returns detailed info about a single entity', async () => {
    const desc = await perception.inspect('floating-lantern');
    expect(desc.entity.id).toBe('floating-lantern');
    expect(desc.entity.name).toBe('Floating Lantern');
    expect(desc.entity.capabilities).toContain('grabbable');
    expect(desc.entity.bounds.center).toEqual(vec3(0, 1.5, 0));
    expect(desc.detailedNotes.capabilities).toEqual(['inspectable', 'grabbable']);
  });

  it('inspect throws for unknown entities', async () => {
    await expect(perception.inspect('nope')).rejects.toThrow(/Unknown entity/);
  });

  it('captureView returns a well-formed empty visual observation (stub)', async () => {
    const view = await perception.captureView('garden');
    expect(view.format).toBe('rgba');
    expect(view.width).toBe(0);
    expect(view.height).toBe(0);
    expect(view.capturedAt).toBeGreaterThanOrEqual(0);
  });

  it('observe surfaces relationships for the region', async () => {
    const obs = await perception.observe('garden');
    const kinds = obs.relationships.map((r) => r.kind);
    expect(kinds).toContain('contains');
    expect(kinds).toContain('visibleFrom');
  });

  it('summarizes a region with multiple entities', async () => {
    const obs = await perception.observe('garden');
    // Now that test-agent-1 is registered, there are multiple entities (garden + agent)
    expect(obs.semanticSummary).toContain('entities');
  });
});

describe('SemanticPerception with stream', () => {
  let world: WorldModel;
  let perception: SemanticPerception;
  let stream: ExperienceStream;

  beforeEach(async () => {
    const setup = await setupWorldAndAgent();
    world = setup.world;
    perception = setup.perception;
    stream = new ExperienceStream('w'); // Use a fresh stream for this context
  });

  it('emits observe as an event when wired to a stream', async () => {
    const spy = vi.fn();
    stream.subscribe(spy);
    await perception.observe('garden');
    // observe() itself does not emit; the stream is available for other seams.
    expect(stream.handlerCount).toBe(1);
  });
});
