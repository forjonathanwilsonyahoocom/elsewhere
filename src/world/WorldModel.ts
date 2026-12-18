import { RELATIONSHIP_KINDS, Relationship, isRelationship, relationshipKey } from './Relationships';
import { Occupies, occupancyKey, isOccupies } from './Occupancy';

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
  private readonly entities = new Map<string, WorldEntity>();
  private readonly relationships = new Map<string, Relationship>();
  private readonly occupancies = new Map<string, Occupies>();

  constructor() {}

  /** Register or replace an entity. Returns the stored entity. */
  registerEntity(entity: WorldEntity): WorldEntity {
    this.entities.set(entity.id, entity);
    return entity;
  }

  /** Remove an entity and any relationships referencing it. Returns true if present. */
  removeEntity(id: string): boolean {
    const removed = this.entities.delete(id);
    this.removeOccupanciesFor(id)
    for (const rel of this.relationships.values()) {
      if (rel.subject === id || rel.object === id) {
        this.relationships.delete(relationshipKey(rel));
      }
    }
    return removed;
  }

  getEntity(id: string): WorldEntity | undefined {
    return this.entities.get(id);
  }

  hasEntity(id: string): boolean {
    return this.entities.has(id);
  }

  entityIds(): string[] {
    return [...this.entities.keys()];
  }

  /** Add or replace a relationship. */
  addRelationship(rel: Relationship): Relationship {
    if (!isRelationship(rel)) {
      throw new Error(`Invalid relationship: ${JSON.stringify(rel)}`);
    }
    this.relationships.set(relationshipKey(rel), rel);
    return rel;
  }

  getRelationship(relKey: string): Relationship | undefined {
    return this.relationships.get(relKey);
  }

  relationships(): Relationship[] {
    return [...this.relationships.values()];
  }

  /** All relationships touching a given entity (either endpoint). */
  relationshipsFor(entityId: string): Relationship[] {
    const result: Relationship[] = [];
    for (const rel of this.relationships.values()) {
      if (rel.subject === entityId || rel.object === entityId) {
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
    for (const entity of this.entities.values()) {
      if (distVec3(position, entity.position) <= radius) {
        result.push(entity.id);
      }
    }
    return result;
  }

 
  addOccupancy(occ: Occupies): Occupies {
    if (!isOccupies(occ)) throw new Error(`Invalid occupancy: ${JSON.stringify(occ)}`);
    this.occupancies.set(occupancyKey(occ), occ);
    return occ;
  }

  removeOccupancy(subject: string, object: string): boolean {
    const key = `occupies:${subject}:${object}`;
    return this.occupancies.delete(key);
  }

  occupantsInSpace(spaceId: string): Occupies[] {
    return [...this.occupancies.values()].filter(o => o.object === spaceId);
  }

  spaceOfEntity(entityId: string): Occupies | undefined {
    return [...this.occupancies.values()].find(o => o.subject === entityId);
  }

  removeOccupanciesFor(entityId: string): void {
    for (const [k, o] of this.occupancies.entries()) {
    if (o.subject === entityId || o.object === entityId) this.occupancies.delete(k);
    }
  }

  clearOccupancies(): void {
    this.occupancies.clear();
  }

  /** Remove all entities and relationships. */
  clear(): void {
    this.entities.clear();
    this.relationships.clear();
    this.occupancies.clear();
  }
  
  occupancies(): Occupies[] { return [...this.occupancies.values()]; }
  
  occupancySize(): number { return this.occupancies.size; }

  get size(): number {
    return this.entities.size;
  }
}
