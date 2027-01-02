import { describe, it, expect } from 'vitest';
import { WorldModelImpl } from '../src/world/WorldModel';
import { vec3, defaultRotation, boundingBoxFromCenterSize, quatFromVec3 } from '../src/world/WorldModel';
import { WorldStore } from '../src/world/store';
import { bootstrapWorld } from '../src/world/bootstrap';

describe('WorldStore persistence', () => {
  const dir = 'test/world-store';
  const storePath = (name: string) => `${dir}/${name}.json`;

  it('saves and restores a world with entities and relationships', () => {
    const world = new WorldModelImpl('w');
    world.registerEntity({
      id: 'a', name: 'A', type: 'place', position: vec3(1, 2, 3),
      rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(1, 2, 3), vec3(1, 1, 1)),
      properties: {}, capabilities: [],
    });
    world.registerEntity({
      id: 'b', name: 'B', type: 'place', position: vec3(4, 5, 6),
      rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(4, 5, 6), vec3(1, 1, 1)),
      properties: {}, capabilities: [],
    });
    world.addRelationship({ kind: 'adjacentTo', subject: 'a', object: 'b' });

    const store = new WorldStore(storePath('w.json'));
    world.persist(store);

    const restored = store.createWorldModel('restored');
    expect(restored.hasEntity('a')).toBe(true);
    expect(restored.hasEntity('b')).toBe(true);
    expect(restored.relatedEntityIds('a').sort()).toEqual(['a', 'b']);
    expect(restored.relationshipsFor('a').length).toBe(1);
  });

  it('restores occupancies and the default entrance', () => {
    const world = new WorldModelImpl('w');
    world.registerEntity({ id: 'garden', name: 'Garden', type: 'place', position: vec3(0, 0, 0), rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(0, 0, 0), vec3(1, 1, 1)), properties: {}, capabilities: [] });
    world.registerEntity({ id: 'bench', name: 'Bench', type: 'furniture', position: vec3(3, 0.5, 0), rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(3, 0.5, 0), vec3(2, 0.6, 0.8)), properties: {}, capabilities: [] });
    world.addOccupancy({ kind: 'occupies', subject: 'bench', object: 'garden' });
    world.setDefaultEntrance('garden');

    const store = new WorldStore(storePath('w.json'));
    world.persist(store);

    const restored = store.createWorldModel('restored');
    expect(restored.occupantsInSpace('garden').length).toBe(1);
    expect(restored.getDefaultEntranceId()).toBe('garden');
  });

  it('restores a bootstrapped world with its spatial state intact', () => {
    const { world } = bootstrapWorld({ worldId: 'default' });
    const store = new WorldStore(storePath('default.json'));
    world.persist(store);

    const restored = store.createWorldModel('restored');
    expect(restored.size).toBe(5);
    expect(restored.getEntity('floating-lantern')?.capabilities).toContain('grabbable');
    expect(restored.getEntity('lantern-light')?.type).toBe('lighting');
    expect(restored.relationshipsFor('garden').length).toBeGreaterThan(0);
    expect(restored.occupantsInSpace('garden').length).toBe(5);
  });

  it('restores a world with no stored file (empty snapshot)', () => {
    const store = new WorldStore('test/world-store/nonexistent.json');
    const world = store.createWorldModel('fresh');
    expect(world.size).toBe(0);
    expect(world.entityIds()).toEqual([]);
  });

  it('restores a world after clear and re-registration', () => {
    const world = new WorldModelImpl('w');
    world.registerEntity({ id: 'a', name: 'A', type: 'place', position: vec3(0, 0, 0), rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(0, 0, 0), vec3(1, 1, 1)), properties: {}, capabilities: [] });
    const store = new WorldStore(storePath('w.json'));
    world.persist(store);

    world.clear();
    expect(world.size).toBe(0);

    const restored = store.createWorldModel('restored');
    expect(restored.size).toBe(1);
    expect(restored.hasEntity('a')).toBe(true);
  });
});