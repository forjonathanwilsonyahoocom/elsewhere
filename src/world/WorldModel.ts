import * as THREE from 'three';
import { AgentImpl } from '../agent/Agent';
import { ExperienceStream } from '../events/ExperienceStream';
import { AgentRegistry, createAgentRegistry } from '../agent/AgentRegistry';
import { Relationship, isRelationship, relationshipKey } from './Relationships';
import { Occupies, occupancyKey } from './Occupancy';
import { WorldStore } from './store';
import { WorldSnapshot } from './store';

import { v7 as uuidv7 } from 'uuid';

/**
 * Native numeric vectors. We deliberately do NOT expose Three.js Vector3 /
 * Quaternion to the agent API (see §3.2). These plain interfaces are the
 * authoritative spatial representation of the semantic world model.
 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function vec3FromLike(v: Vec3Like): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function distVec3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function quatFromVec3(v: Vec3): Quat {
  const { x, y, z } = v;
  const q = new THREE.Quaternion();
  q.setFromEuler(new THREE.Euler(x, y, z));
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

export interface BoundingBox {
  min: Vec3;
  max: Vec3;
  center: Vec3;
  size: Vec3;
}

export interface WorldEntity {
  id: string;
  name: string;
  type: string; // e.g. 'place', 'furniture', 'artifact', 'lighting'
  position: Vec3;
  rotation: Quat;
  bounds: BoundingBox; // derived from a Box3
  properties: Record<string, unknown>;
  capabilities: string[]; // e.g. ['movable', 'inspectable', 'grabbable']
}

export function boundingBoxFromCenterSize(center: Vec3, size: Vec3): BoundingBox {
  return {
    min: { x: center.x - size.x / 2, y: center.y - size.y / 2, z: center.z - size.z / 2 },
    max: { x: center.x + size.x / 2, y: center.y + size.y / 2, z: center.z + size.z / 2 },
    center,
    size,
  };
}

export function boundingBoxFromMinMax(min: Vec3, max: Vec3): BoundingBox {
  const center = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
  const size = { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z };
  return { min, max, center, size };
}

export function defaultRotation(): Quat {
  return { x: 0, y: 0, z: 0, w: 1 };
}

/**
 * The semantic world model. It is authoritative for entity identity, meaning,
 * capabilities, and relationships. It intentionally holds NO Three.js objects.
 */
export class WorldModel {
  private agentRegistry: AgentRegistry;

  /** The id of the WorldEntity place that should be used as the world’s “entrance” */
  private _defaultEntranceId: string | undefined;
  /** A stable identifier for this world instance */
  readonly worldId: string;
  private readonly entitiesMap = new Map<string, WorldEntity>();
  private readonly relationshipsMap = new Map<string, Relationship>();
  private readonly occupanciesMap = new Map<string, Occupies>();

  constructor(worldId?: string, stream?: ExperienceStream) {
    // if caller didn't supply an ID, generate a UUID‑7
    this.worldId = worldId ?? uuidv7();
    this.agentRegistry = createAgentRegistry(stream);
  }

  getAgentRegistry(): AgentRegistry {
    return this.agentRegistry;
  }

  /**
   * Marks a place entity as the world’s default entrance.
   *
   * @param entityId - The id of the entity that should become the entrance.
   * @throws Error if the entity does not exist or is not of type 'place'.
   */
  setDefaultEntrance(entityId: string): void {
    const entity = this.getEntity(entityId);
    if (!entity) {
      throw new Error(`Cannot set default entrance: entity ${entityId} not found`);
    }
    if (entity.type !== 'place') {
      throw new Error(
        `Cannot set default entrance: entity ${entityId} is type '${entity.type}', expected 'place'`
      );
    }
    this._defaultEntranceId = entityId;
  }

  /**
   * Returns the id of the default entrance.
   *
   * If an entrance hasn't been set explicitly, we lazily look for the
   * first entity of type 'place'. If no place exists we throw an error.
   */
  getDefaultEntranceId(): string {
    if (this._defaultEntranceId) {
      return this._defaultEntranceId;
    }

    // No explicit entrance – search for the first place in the world.
    for (const entity of this.entitiesMap.values()) {
      if (entity.type === 'place') {
        this._defaultEntranceId = entity.id;
        return this._defaultEntranceId;
      }
    }

    // Nothing found – the world is invalid without a place.
    throw new Error('No default entrance could be determined: the world contains no entities of type "place".');
  }

  /** Register or replace an entity. Returns the stored entity. */
  registerEntity(entity: WorldEntity): WorldEntity {
    this.entitiesMap.set(entity.id, entity);
    return entity;
  }

  /**
   * Helper to register an agent as a WorldEntity and add a default occupancy.
   * The agent is represented as a type 'agent' with minimal bounds.
   */
  registerAgentEntity(agent: AgentImpl): WorldEntity {
    const entity: WorldEntity = {
      id: agent.id,
      name: agent.name,
      type: 'agent',
      position: agent.position,
      rotation: agent.rotation,
      bounds: boundingBoxFromCenterSize(agent.position, vec3(0.5, 1.8, 0.5)),
      properties: {},
      capabilities: [],
    };
    this.registerEntity(entity);
    // Default occupancy in the default entrance space
    const defaultSpace = this.getEntity(this.getDefaultEntranceId());
    if (defaultSpace) {
      this.addOccupancy({ kind: 'occupies', subject: agent.id, object: defaultSpace.id });
    }
    return entity;
  }

  /** Remove an entity and any relationships referencing it. Returns true if present. */
  removeEntity(id: string): boolean {
    const removed = this.entitiesMap.delete(id);
    this.removeOccupanciesFor(id);
    for (const rel of this.relationshipsMap.values()) {
      if (rel.subject === id || rel.object === id) {
        this.relationshipsMap.delete(relationshipKey(rel));
      }
    }
    return removed;
  }

  getEntity(id: string): WorldEntity | undefined {
    return this.entitiesMap.get(id);
  }

  hasEntity(id: string): boolean {
    return this.entitiesMap.has(id);
  }

  entityIds(): string[] {
    return [...this.entitiesMap.keys()];
  }

  /** Add or replace a relationship. */
  addRelationship(rel: Relationship): Relationship {
    if (!isRelationship(rel)) {
      throw new Error(`Invalid relationship: ${JSON.stringify(rel)}`);
    }
    this.relationshipsMap.set(relationshipKey(rel), rel);
    return rel;
  }

  getRelationship(relKey: string): Relationship | undefined {
    return this.relationshipsMap.get(relKey);
  }

  relationships(): Relationship[] {
    return [...this.relationshipsMap.values()];
  }

  /** All relationships touching a given entity (either endpoint). */
  relationshipsFor(...entityIds: string[]): Relationship[] {
    const result: Relationship[] = [];
    for (const rel of this.relationshipsMap.values()) {
      if (entityIds.includes(rel.subject) || entityIds.includes(rel.object)) {
        result.push(rel);
      }
    }
    return result;
  }

  /** Entities directly referenced by relationships (either endpoint). */
  relatedEntityIds(entityId: string): string[] {
    const ids = new Set<string>();
    for (const rel of this.relationshipsFor(entityId)) {
      ids.add(rel.subject);
      ids.add(rel.object);
    }
    return [...ids];
  }

  /** Entities within a radius of a position, using bounding-box proximity. */
  entitiesNear(position: Vec3, radius: number): string[] {
    const result: string[] = [];
    for (const entity of this.entitiesMap.values()) {
      if (distVec3(position, entity.position) <= radius) {
        result.push(entity.id);
      }
    }
    return result;
  }

  addOccupancy(occ: Occupies): Occupies {
    this.occupanciesMap.set(occupancyKey(occ), occ);
    return occ;
  }

  removeOccupancy(subject: string, object: string): boolean {
    const key = `occupies:${subject}:${object}`;
    return this.occupanciesMap.delete(key);
  }

  occupantsInSpace(spaceId: string): Occupies[] {
    return [...this.occupanciesMap.values()].filter((o) => o.object === spaceId);
  }

  spaceOfEntity(entityId: string): Occupies | undefined {
    return [...this.occupanciesMap.values()].find((o) => o.subject === entityId);
  }

  removeOccupanciesFor(entityId: string): void {
    for (const [k, o] of this.occupanciesMap.entries()) {
      if (o.subject === entityId || o.object === entityId) this.occupanciesMap.delete(k);
    }
  }

  clearOccupancies(): void {
    this.occupanciesMap.clear();
  }

  /** Remove all entities and relationships. */
  clear(): void {
    this.entitiesMap.clear();
    this.relationshipsMap.clear();
    this.occupanciesMap.clear();
  }

  occupancies(): Occupies[] {
    return [...this.occupanciesMap.values()];
  }

  occupancySize(): number {
    return this.occupanciesMap.size;
  }

  get size(): number {
    return this.entitiesMap.size;
  }

  /**
   * Persist the world's spatial state to a store.
   *
   * This is the persistence boundary for milestone 1A.2: the world's entities,
   * relationships, occupancies, and default entrance are serialized to disk so
   * they survive runtime termination and can be reconstructed later.
   */
  persist(store: WorldStore): void {
    store.save(this);
  }

  /**
   * Reconstruct this world from a store.
   *
   * This is how a world is rebuilt after runtime termination. The stored state
   * is copied into this WorldModel, so the in-memory instance is independent of
   * the file it was restored from.
   */
  restore(store: WorldStore): void {
    for (const entity of Object.values(store.snapshot.entities)) {
      this.registerEntity(entity);
    }
    for (const rel of Object.values(store.snapshot.relationships)) {
      this.addRelationship(rel);
    }
    for (const occ of Object.values(store.snapshot.occupancies)) {
      this.addOccupancy(occ);
    }
    if (store.snapshot.defaultEntranceId) {
      this.setDefaultEntrance(store.snapshot.defaultEntranceId);
    }
  }

  /** The serialized snapshot of this world, for persistence. */
  get snapshot(): WorldSnapshot {
    return this.snapshotFor(this);
  }

  private snapshotFor(world: WorldModel): WorldSnapshot {
    return {
      worldId: world.worldId,
      entities: Object.fromEntries(world.entityIds().map((id) => [id, world.getEntity(id)!])),
      relationships: Object.fromEntries(world.relationships().map((rel) => [relationshipKey(rel), rel])),
      occupancies: Object.fromEntries(world.occupancies().map((occ) => [occupancyKey(occ), occ])),
      defaultEntranceId: world._defaultEntranceId,
    };
  }
}