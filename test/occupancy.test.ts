import { describe, it, expect, vi } from 'vitest';
import { WorldModel } from '../src/world/WorldModel';
import { Occupies } from '../src/world/Occupancy';
import { vec3, defaultRotation, boundingBoxFromCenterSize } from '../src/world/WorldModel';

describe('Occupancy', () => {
  it('adds and queries occupancy', () => {
    const world = new WorldModel();
    world.registerEntity({
      id: 'a',
      name: 'Alpha',
      type: 'artifact',
      position: vec3(0,0,0),
      rotation: defaultRotation(),
      bounds: boundingBoxFromCenterSize(vec3(0,0,0), vec3(1,1,1)),
      properties: {},
      capabilities: [],
    });
    world.addOccupancy({ kind: 'occupies', subject: 'a', object: 'space1' });

    const occ = world.spaceOfEntity('a');
    expect(occ).toBeDefined();
    expect(occ?.object).toBe('space1');

    const occupants = world.occupantsInSpace('space1');
    expect(occupants).toHaveLength(1);
    expect(occupants[0].subject).toBe('a');
  });

  it('removes occupancy when entity removed', () => {
    const world = new WorldModel();
    world.registerEntity({ id: 'b', name: 'B', type: 'artifact', position: vec3(0,0,0), rotation: defaultRotation(), bounds: boundingBoxFromCenterSize(vec3(0,0,0), vec3(1,1,1)), properties: {}, capabilities: [] });
    world.addOccupancy({ kind: 'occupies', subject: 'b', object: 'space2' });

    world.removeEntity('b');
    expect(world.spaceOfEntity('b')).toBeUndefined();
    expect(world.occupantsInSpace('space2')).toHaveLength(0);
  });

  it('persists across clear/bootstrapping', () => {
    const world = new WorldModel();
    world.registerEntity({ id: 'c', name: 'C', type: 'artifact', position: vec3(0,0,0), rotation: defaultRotation(), bounds: boundingBoxFromCenterSize(vec3(0,0,0), vec3(1,1,1)), properties: {}, capabilities: [] });
    world.addOccupancy({ kind: 'occupies', subject: 'c', object: 'space3' });

    world.clear();
    expect(world.size).toBe(0);
    expect(world.occupancySize()).toBe(0);
  });
});
