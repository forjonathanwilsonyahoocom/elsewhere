import { describe, it, expect } from 'vitest';
import { WorldModelImpl } from '../src/world/WorldModel';
import { vec3, vec3FromLike, addVec3, subVec3, boundingBoxFromCenterSize, defaultRotation, quatFromVec3 } from '../src/world/WorldModel';
import { distVec3 } from '../src/world/Vec';
import { Relationship, isRelationship, relationshipKey } from '../src/world/Relationships';
import { Universe } from '../src/universe/Universe';

describe('WorldModel', () => {
  it('registers and retrieves entities', () => {
    const world = new WorldModelImpl('w');
    world.registerEntity({
      id: 'a',
      name: 'Alpha',
      type: 'artifact',
      position: vec3(1, 2, 3),
      rotation: quatFromVec3(defaultRotation()),
      bounds: boundingBoxFromCenterSize(vec3(1, 2, 3), vec3(1, 1, 1)),
      properties: {},
      capabilities: ['inspectable'],
    });

    expect(world.getEntity('a')?.id).toBe('a');
    expect(world.hasEntity('a')).toBe(true);
    expect(world.getEntity('a')?.name).toBe('Alpha');
    expect(world.entityIds()).toEqual(['a']);
    expect(world.size).toBe(1);
  });

  it('removes an entity and its relationships', () => {
    const world = new WorldModelImpl('w');
    world.registerEntity({
      id: 'a', name: 'A', type: 'place', position: vec3(0, 0, 0),
      rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(0, 0, 0), vec3(1, 1, 1)),
      properties: {}, capabilities: [],
    });
    world.addRelationship({ kind: 'contains', subject: 'a', object: 'b' });
    expect(world.removeEntity('a')).toBe(true);
    expect(world.hasEntity('a')).toBe(false);
    expect(world.relationshipsFor('a')).toHaveLength(0);
  });

  it('rejects invalid relationships', () => {
    const world = new WorldModelImpl('w');

    expect(() =>
      world.addRelationship({
        kind: 'notAKind' as any,   // <-- cast to any
        subject: 'a',
        object: 'b',
      })
    ).toThrow();

    // 2️⃣ Invalid object type – should throw
    expect(() => world.addRelationship({
      kind: 'contains' as any,   // ✅ valid kind
      subject: 'a',
      object: 5 as any,          // ❌ object must be a string id
    })).toThrow();
  });

  it('computes relationships for an entity and related ids', () => {
    const world = new WorldModelImpl('w');
    world.registerEntity({ id: 'a', name: 'A', type: 'place', position: vec3(0, 0, 0), rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(0, 0, 0), vec3(1, 1, 1)), properties: {}, capabilities: [] });
    world.registerEntity({ id: 'b', name: 'B', type: 'place', position: vec3(0, 0, 0), rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(0, 0, 0), vec3(1, 1, 1)), properties: {}, capabilities: [] });
    world.addRelationship({ kind: 'adjacentTo', subject: 'a', object: 'b' });
    expect(world.relationshipsFor('a')).toHaveLength(1);
    expect(world.relatedEntityIds('a').sort()).toEqual(['a', 'b']);
  });

  it('finds entities near a position', () => {
    const world = new WorldModelImpl('w');
    world.registerEntity({ id: 'near', name: 'Near', type: 'place', position: vec3(0, 0, 0), rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(0, 0, 0), vec3(1, 1, 1)), properties: {}, capabilities: [] });
    world.registerEntity({ id: 'far', name: 'Far', type: 'place', position: vec3(100, 0, 0), rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(100, 0, 0), vec3(1, 1, 1)), properties: {}, capabilities: [] });
    expect(world.entitiesNear(vec3(0, 0, 0), 10)).toEqual(['near']);
  });

  it('clears all state', () => {
    const world = new WorldModelImpl('w');
    world.registerEntity({ id: 'a', name: 'A', type: 'place', position: vec3(0, 0, 0), rotation: quatFromVec3(defaultRotation()), bounds: boundingBoxFromCenterSize(vec3(0, 0, 0), vec3(1, 1, 1)), properties: {}, capabilities: [] });
    world.clear();
    expect(world.occupancySize()).toBe(0);
  });
});

describe('Relationships', () => {
  it('validates relationships', () => {
    expect(isRelationship({ kind: 'contains', subject: 'a', object: 'b' })).toBe(true);
    expect(isRelationship({ kind: 'contains', subject: 'a', object: 5 })).toBe(false);
    expect(isRelationship('nope')).toBe(false);
    expect(isRelationship(null)).toBe(false);
  });

  it('produces order-independent keys for symmetric kinds', () => {
    const a = { kind: 'adjacentTo', subject: 'a', object: 'b' } as Relationship;
    const b = { kind: 'adjacentTo', subject: 'b', object: 'a' } as Relationship;
    expect(relationshipKey(a)).toBe(relationshipKey(b));
    // contains is directional
    const c = { kind: 'contains', subject: 'a', object: 'b' } as Relationship;
    const d = { kind: 'contains', subject: 'b', object: 'a' } as Relationship;
    expect(relationshipKey(c)).not.toBe(relationshipKey(d));
  });
});

describe('bootstrapWorld', () => {
  it('populates a place, artifacts, and a light', () => {
    const universe = new Universe()
    const world = universe.getWorld('w');
    const entityIds = world.entityIds()
    expect(world.size).toBe(5);
    expect(entityIds).toEqual(['garden', 'floating-lantern', 'bench', 'statue', 'lantern-light']);
    expect(world.getEntity('garden')?.type).toBe('place');
    expect(world.getEntity('floating-lantern')?.capabilities).toContain('grabbable');
    expect(world.getEntity('lantern-light')?.type).toBe('lighting');
    // relationships were populated
    expect(world.relationshipsFor('garden').length).toBeGreaterThan(0);
  });
});

describe('Vec3 helpers', () => {
  it('adds, subtracts, and measures distance', () => {
    expect(addVec3(vec3(1, 2, 3), vec3(4, 5, 6))).toEqual(vec3(5, 7, 9));
    expect(subVec3(vec3(5, 7, 9), vec3(1, 2, 3))).toEqual(vec3(4, 5, 6));
    expect(distVec3(vec3(0, 0, 0), vec3(3, 4, 0))).toBe(5);
    expect(vec3FromLike({ x: 1, y: 2, z: 3 })).toEqual(vec3(1, 2, 3));
  });

  it('builds bounding boxes', () => {
    const box = boundingBoxFromCenterSize(vec3(0, 0, 0), vec3(2, 2, 2));
    expect(box.min).toEqual(vec3(-1, -1, -1));
    expect(box.max).toEqual(vec3(1, 1, 1));
    expect(box.center).toEqual(vec3(0, 0, 0));
    expect(box.size).toEqual(vec3(2, 2, 2));
  });
});
