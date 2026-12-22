import { WorldModel, Vec3, Quat, vec3, quatFromVec3, defaultRotation, boundingBoxFromCenterSize } from './WorldModel';
import { Relationship } from './Relationships';
import { Mutex } from '../utils/Mutex';

/**
 * Minimal environment bootstrap (§Milestone 1A step 1–2).
 *
 * Establishes a small, coherent scene: a place (the garden), a few artifacts,
 * and a light. This is the "place, a few artifacts, and a light" from the plan.
 * The semantic world model is populated here; the Three.js scene graph is
 * populated separately in main.ts.
 */

export interface BootstrapOptions {
  worldId: string;
  sessionId?: string;
  mutex?: Mutex; // <-- Added mutex option
}

export interface BootstrapResult {
  world: WorldModel;
  /** ids of the entities registered by this bootstrap. */
  entityIds: string[];
}

interface EntitySpec {
  id: string;
  name: string;
  type: string;
  position: Vec3;
  rotation: Quat;
  bounds: ReturnType<typeof boundingBoxFromCenterSize>;
  properties: Record<string, unknown>;
  capabilities: string[];
}

const defaultRotationQ = quatFromVec3(defaultRotation());

const garden: EntitySpec = {
  id: 'garden',
  name: 'Central Garden',
  type: 'place',
  position: vec3(0, 0, 0),
  rotation: defaultRotationQ,
  bounds: boundingBoxFromCenterSize(vec3(0, 0, 0), vec3(8, 2, 8)),
  properties: { surface: 'grass', mood: 'serene' },
  capabilities: ['inspectable'],
};

const lantern: EntitySpec = {
  id: 'floating-lantern',
  name: 'Floating Lantern',
  type: 'artifact',
  position: vec3(0, 1.5, 0),
  rotation: defaultRotationQ,
  bounds: boundingBoxFromCenterSize(vec3(0, 1.5, 0), vec3(0.4, 1.0, 0.4)),
  properties: { material: 'glass', glow: 'warm' },
  capabilities: ['inspectable', 'grabbable'],
};

const bench: EntitySpec = {
  id: 'bench',
  name: 'Stone Bench',
  type: 'furniture',
  position: vec3(3, 0.5, 0),
  rotation: defaultRotationQ,
  bounds: boundingBoxFromCenterSize(vec3(3, 0.5, 0), vec3(2, 0.6, 0.8)),
  properties: { material: 'stone' },
  capabilities: ['inspectable'],
};

const statue: EntitySpec = {
  id: 'statue',
  name: 'Gardener Statue',
  type: 'artifact',
  position: vec3(-3, 1.0, 2),
  rotation: defaultRotationQ,
  bounds: boundingBoxFromCenterSize(vec3(-3, 1.0, 2), vec3(0.8, 2.0, 0.8)),
  properties: { material: 'marble' },
  capabilities: ['inspectable'],
};

const light: EntitySpec = {
  id: 'lantern-light',
  name: 'Lantern Light',
  type: 'lighting',
  position: vec3(0, 2.0, 0),
  rotation: defaultRotationQ,
  bounds: boundingBoxFromCenterSize(vec3(0, 2.0, 0), vec3(0.1, 0.1, 0.1)),
  properties: { color: '#ffd27f', intensity: 120 },
  capabilities: ['inspectable'],
};

export async function bootstrapWorld(options: BootstrapOptions): Promise<BootstrapResult> {
  const world = new WorldModel(options.worldId, options.mutex); // Pass mutex
  const entityIds: string[] = [];

  for (const spec of [garden, lantern, bench, statue, light]) {
    world.registerEntity(spec);
    entityIds.push(spec.id);
  }
  const defaultSpaceId = 'garden';
  world.addOccupancy({ kind: 'occupies', subject: 'garden', object: defaultSpaceId });

  for (const id of entityIds) {
    if (id !== 'garden') {
      world.addOccupancy({ kind: 'occupies', subject: id, object: defaultSpaceId });
    }
  }
  // --- Relationships -------------------------------------------------------
  const relationships: Relationship[] = [
    { kind: 'contains', subject: 'garden', object: 'bench' },
    { kind: 'contains', subject: 'garden', object: 'statue' },
    { kind: 'contains', subject: 'garden', object: 'floating-lantern' },
    { kind: 'visibleFrom', subject: 'lantern-light', object: 'garden' },
    { kind: 'interactsWith', subject: 'floating-lantern', object: 'lantern-light' },
    { kind: 'interactsWith', subject: 'lantern-light', object: 'bench' },
  ];
  for (const rel of relationships) {
    world.addRelationship(rel);
  }

  return { world, entityIds };
}
