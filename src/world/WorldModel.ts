import { Relationship, isRelationship, relationshipKey } from './Relationships';
import { Occupies, occupancyKey, isOccupies } from './Occupancy';
import { Mutex } from '../utils/Mutex'; // <-- Add Mutex import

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

import * as THREE from 'three';
// ... (rest of imports)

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
  viewpoint: Vec3; // Added viewpoint for agent inspection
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
  /** A stable identifier for this world instance */
  readonly worldId: string;
  private readonly entitiesMap = new Map<string, WorldEntity>();
  private readonly relationshipsMap = new Map<string, Relationship>();
  private readonly occupanciesMap = new Map<string, Occupies>();
  private readonly mutex: Mutex; // <-- Mutex instance

  constructor(worldId?: string, mutex?: Mutex) {
    // if caller didn't supply an ID, generate a UUID‑7
    this.worldId = worldId ?? uuidv7();
    this.mutex = mutex ?? new Mutex(); // <-- Use provided or default mutex
  }

  /** Register an entity, typically an AgentImpl, into the world model. */
  registerEntity(entity: WorldEntity): WorldEntity {
    this.entitiesMap.set(entity.id, entity);
    return entity;
  }

  /** Register an agent entity, ensuring thread safety via Mutex. */
  async registerAgentEntity(entity: WorldEntity): Promise<WorldEntity> {
    const release = await this.mutex.acquire();
    try {
      this.entitiesMap.set(entity.id, entity);
      return entity;
    }
    finally { release(); }
  }

  /** Remove an entity and any relationships referencing it. Returns true if present. */
  removeEntity(id: string): boolean {
    return this.mutex.run(() => {
      const removed = this.entitiesMap.delete(id);
      this.removeOccupanciesFor(id);
      for (const rel of this.relationshipsMap.values()) {
        if (rel.subject === id || rel.object === id) {
          this.relationshipsMap.delete(relationshipKey(rel));
        }
      }
      return removed;
    });
  }

  /** Get an entity by ID. */
  getEntity(id: string): WorldEntity | undefined {
    return this.entitiesMap.get(id);
  }

  /** Check if an entity exists. */
  hasEntity(id: string): boolean {
    return this.entitiesMap.has(id);
  }

  /** List all entity IDs. */
  entityIds(): string[] {
    return [...this.entitiesMap.keys()];
  }

  /** Add or replace a relationship. */
  addRelationship(rel: Relationship): Relationship {
    return this.mutex.run(() => {
      if (!isRelationship(rel)) {
        throw new Error(`Invalid relationship: ${JSON.stringify(rel)}`);
      }
      this.relationshipsMap.set(relationshipKey(rel), rel);
      return rel;
    });
  }

  /** Get a relationship by key. */
  getRelationship(relKey: string): Relationship | undefined {
    return this.relationshipsMap.get(relKey);
  }

  /** List all relationships. */
  relationships(): Relationship[] {
    return [...this.relationshipsMap.values()];
  }

  /** All relationships touching a given entity (either endpoint). */
relationshipsFor(...entityIds: string[]): Relationship[] {
    return this.mutex.run(() => {
      const result: Relationship[] = [];
      for (const rel of this.relationshipsMap.values()) {
        if (entityIds.includes(rel.subject) || entityIds.includes(rel.object)) {
          result.push(rel);
        }
      }
      return result;
    });
  }

  /** Entities directly referenced by relationships (either endpoint). */
  relatedEntityIds(entityId: string): string[] {
    return this.mutex.run(() => {
      const ids = new Set<string>();
      for (const rel of this.relationshipsFor(entityId)) {
        ids.add(rel.subject);
        ids.add(rel.object);
      }
      return [...ids];
    });
  }

  /** Entities within a radius of a position, using bounding-box proximity. */
  entitiesNear(position: Vec3, radius: number): string[] {
    return this.mutex.run(() => {
      const result: string[] = [];
      for (const entity of this.entitiesMap.values()) {
        if (distVec3(position, entity.position) <= radius) {
          result.push(entity.id);
        }
      }
      return result;
    });
  }

 
  addOccupancy(occ: Occupies): Occupies {
    return this.mutex.run(() => {
      if (!isOccupies(occ)) throw new Error(`Invalid occupancy: ${JSON.stringify(occ)}`);
      this.occupanciesMap.set(occupancyKey(occ), occ);
      return occ;
    });
  }

  removeOccupancy(subject: string, object: string): boolean {
    return this.mutex.run(() => {
      const key = `occupies:${subject}:${object}`;
      return this.occupanciesMap.delete(key);
    });
  }

  occupantsInSpace(spaceId: string): Occupies[] {
    return this.mutex.run(() => {
      return [...this.occupanciesMap.values()].filter(o => o.object === spaceId);
    });
  }

  spaceOfEntity(entityId: string): Occupies | undefined {
    return this.mutex.run(() => {
      return [...this.occupanciesMap.values()].find(o => o.subject === entityId);
    });
  }

  removeOccupanciesFor(entityId: string): void {
    return this.mutex.run(() => {
      for (const [k, o] of this.occupanciesMap.entries()) {
        if (o.subject === entityId || o.object === entityId) this.occupanciesMap.delete(k);
      }
    });
  }

  clearOccupancies(): void {
    return this.mutex.run(() => {
      this.occupanciesMap.clear();
    });
  }

  /** Remove all entities and relationships. */
  clear(): void {
    return this.mutex.run(() => {
      this.entitiesMap.clear();
      this.relationshipsMap.clear();
      this.occupanciesMap.clear();
    });
  }
  
  occupancies(): Occupies[] { return [...this.occupanciesMap.values()]; }
  
  occupancySize(): number { return this.occupanciesMap.size; }

  get size(): number {
    return this.entitiesMap.size;
  }
}
