import { Vec3, Quat, vec3, quatFromVec3, defaultRotation, boundingBoxFromCenterSize } from './Vec';

// Re-export for backward compatibility
export type { Vec3, Quat };
export { vec3, quatFromVec3, defaultRotation, boundingBoxFromCenterSize };

// Relationship kinds constant
export const RELATIONSHIP_KINDS = ['contains', 'visibleFrom', 'interactsWith', 'adjacentTo', 'supports'] as const;

import { Relationship, relationshipKey } from './Relationships';
import { ExperienceStream } from '../events/ExperienceStream';
import { AgentImpl } from '../agent/Agent';
import { AgentRegistry, AgentRegistryImpl } from '../agent/AgentRegistry';
import type { WorldStore } from './store';

/**
 * The semantic world model is authoritative for entity identity, meaning,
 * capabilities, and relationships. It owns world presence, occupancy, and
 * physical state, and it is the agent's authoritative interface to the world.
 */

export interface WorldModel {
  readonly worldId: string;
  registerEntity(spec: EntitySpec): void;
  registerAgentEntity(agent: AgentImpl): void;
  removeEntity(id: string): void;
  getEntity(id: string): WorldEntity | undefined;
  /** Whether an entity with the given id is present in the world. */
  hasEntity(id: string): boolean;
  updateEntityPosition(id: string, position: Vec3): void;
  entitiesNear(position: Vec3, radius: number): string[];
  relationships(): Relationship[];
  relationshipsFor(...ids: string[]): Relationship[];
  addRelationship(rel: Relationship): void;
  addOccupancy(occupancy: { kind: string; subject: string; object: string }): void;
  occupancies(): { kind: string; subject: string; object: string }[];
  getAgentRegistry(): AgentRegistry;
  getStream(): ExperienceStream | undefined;
  setStream(stream: ExperienceStream): void;
  entities(): Iterable<WorldEntity>;
  getDefaultEntranceId(): string | undefined;
  /** Number of entities in the world. */
  readonly size: number;
  /** All entity IDs. */
  entityIds(): string[];
  /** Persist this world to a store. */
  persist(store: WorldStore): void;
  /** Clear all state (entities, relationships, occupancies). */
  clear(): void;
  /** Related entity IDs for a given entity (including itself). */
  relatedEntityIds(id: string): string[];
  /** Space/entrance an entity occupies. */
  spaceOfEntity(id: string): { kind: string; subject: string; object: string } | undefined;
  /** Occupants of a given space. */
  occupantsInSpace(spaceId: string): { kind: string; subject: string; object: string }[];
  /** Number of occupancies. */
  occupancySize(): number;
  /** Alias for setDefaultEntranceId (backward compat). */
  setDefaultEntrance(id: string): void;
}

export interface EntitySpec {
  id: string;
  name: string;
  type: string;
  position: Vec3;
  rotation?: Quat;
  bounds?: ReturnType<typeof boundingBoxFromCenterSize>;
  properties?: Record<string, unknown>;
  capabilities?: string[];
}

export interface WorldEntity {
  id: string;
  name: string;
  type: string;
  position: Vec3;
  rotation: Quat;
  bounds: ReturnType<typeof boundingBoxFromCenterSize>;
  properties: Record<string, unknown>;
  capabilities: string[];
}

export interface Occupancy {
  kind: string;
  subject: string;
  object: string;
}

export class WorldModelImpl implements WorldModel {
  private readonly _entities = new Map<string, WorldEntity>();
  private readonly _occupancies = new Map<string, Occupancy>();
  private readonly _relationships = new Map<string, Relationship[]>();
  private readonly agentRegistry = new AgentRegistryImpl();
  private readonly _agentRefs = new Map<string, AgentImpl>();
  private _stream?: ExperienceStream;
  private _defaultEntranceId?: string;

  constructor(
    readonly worldId: string,
    stream?: ExperienceStream,
  ) {
    this._stream = stream;
  }

  registerEntity(spec: EntitySpec): void {
    this._entities.set(spec.id, {
      id: spec.id,
      name: spec.name,
      type: spec.type,
      position: spec.position,
      rotation: spec.rotation ?? quatFromVec3(defaultRotation()),
      bounds: spec.bounds ?? boundingBoxFromCenterSize(spec.position, vec3(0.2, 1.8, 0.2)),
      properties: spec.properties ?? {},
      capabilities: spec.capabilities ?? [],
    });
  }

  registerAgentEntity(agent: AgentImpl): void {
    // Wire the world to the agent so its perception uses the shared stream
    (agent as any).setWorld?.(this);
    this._entities.set(agent.id, {
      id: agent.id,
      name: agent.name,
      type: 'agent',
      position: agent.position,
      rotation: agent.rotation,
      bounds: boundingBoxFromCenterSize(agent.position, vec3(0.2, 1.8, 0.2)),
      properties: { sessionId: (agent as any).sessionId },
      capabilities: ['inspectable'],
    });
    // Store reference to the agent for position sync
    this._agentRefs.set(agent.id, agent);
    // GAP 1 fix: add occupancy on registration
    const entranceId = this.getDefaultEntranceId() ?? 'default-entrance';
    this.addOccupancy({ kind: 'occupies', subject: agent.id, object: entranceId });
  }

  removeEntity(id: string): boolean {
    const exists = this._entities.has(id);
    this._entities.delete(id);
    // Clean up occupancies for removed entity
    for (const [key, occ] of this._occupancies) {
      if (occ.subject === id) this._occupancies.delete(key);
    }
    // Clean up relationships involving this entity
    for (const [key, rels] of this._relationships) {
      const filtered = rels.filter(r => r.subject !== id && r.object !== id);
      if (filtered.length === 0) {
        this._relationships.delete(key);
      } else {
        this._relationships.set(key, filtered);
      }
    }
    // Remove agent reference if present
    this._agentRefs.delete(id);
    return exists;
  }

  getEntity(id: string): WorldEntity | undefined {
    return this._entities.get(id);
  }

  hasEntity(id: string): boolean {
    return this._entities.has(id);
  }

  updateEntityPosition(id: string, position: Vec3): void {
    const entity = this._entities.get(id);
    if (!entity) return;
    entity.position = { x: position.x, y: position.y, z: position.z };
    // Sync back to agent if registered as an agent entity
    const agent = this._agentRefs.get(id);
    if (agent) {
      agent.position = { x: position.x, y: position.y, z: position.z };
    }
    // Emit agent-moved event for stream subscribers
    this._stream?.emitActor('agent', id, 'agent-moved', undefined, {
      position: { x: position.x, y: position.y, z: position.z },
    });
  }

  entityIds(): string[] {
    return [...this._entities.keys()];
  }

  entitiesNear(position: Vec3, radius: number): string[] {
    const results: string[] = [];
    for (const entity of this._entities.values()) {
      const dx = entity.position.x - position.x;
      const dy = entity.position.y - position.y;
      const dz = entity.position.z - position.z;
      if (dx * dx + dy * dy + dz * dz <= radius * radius) {
        results.push(entity.id);
      }
    }
    return results;
  }

  entities(): Iterable<WorldEntity> {
    return this._entities.values();
  }

  relationships(): Relationship[] {
    const results: Relationship[] = [];
    for (const rels of this._relationships.values()) {
      results.push(...rels);
    }
    return results;
  }

  relationshipsFor(...ids: string[]): Relationship[] {
    const results: Relationship[] = [];
    for (const [_key, rels] of this._relationships) {
      for (const rel of rels) {
        if (rel.subject === ids[0] || rel.object === ids[0]) {
          results.push(rel);
        }
      }
    }
    return results;
  }

  // GAP 2 fix: add getDefaultEntranceId
  getDefaultEntranceId(): string | undefined {
    return this._defaultEntranceId;
  }

  setDefaultEntranceId(id: string): void {
    this._defaultEntranceId = id;
  }

  addRelationship(rel: Relationship): void {
    // Validate relationship before adding
    if (!isRelationship(rel)) {
      throw new Error(`Invalid relationship: ${JSON.stringify(rel)}`);
    }
    // GAP 9 fix: use relationshipKey(rel) instead of relKey
    const _key = relationshipKey(rel);
    this._relationships.set(_key, [...(this._relationships.get(_key) ?? []), rel]);
  }

  addOccupancy(occupancy: { kind: string; subject: string; object: string }): void {
    this._occupancies.set(`${occupancy.subject}:${occupancy.object}`, occupancy);
  }

  occupancies(): { kind: string; subject: string; object: string }[] {
    return [...this._occupancies.values()];
  }

  getAgentRegistry(): AgentRegistry {
    return this.agentRegistry;
  }

  getStream(): ExperienceStream | undefined {
    return this._stream;
  }

  setStream(stream: ExperienceStream): void {
    this._stream = stream;
  }

  /** Number of entities in the world. */
  get size(): number {
    return this._entities.size;
  }

  persist(store: WorldStore): void {
    store.save(this);
  }

  clear(): void {
    this._entities.clear();
    this._occupancies.clear();
    this._relationships.clear();
  }

  relatedEntityIds(id: string): string[] {
    const results = new Set<string>();
    results.add(id);
    for (const rels of this._relationships.values()) {
      for (const rel of rels) {
        if (rel.subject === id) results.add(rel.object);
        if (rel.object === id) results.add(rel.subject);
      }
    }
    return [...results];
  }

  spaceOfEntity(id: string): { kind: string; subject: string; object: string } | undefined {
    for (const occ of this._occupancies.values()) {
      if (occ.subject === id) return occ;
    }
    return undefined;
  }

  occupantsInSpace(spaceId: string): { kind: string; subject: string; object: string }[] {
    const results: { kind: string; subject: string; object: string }[] = [];
    for (const occ of this._occupancies.values()) {
      if (occ.object === spaceId) results.push(occ);
    }
    return results;
  }

  occupancySize(): number {
    return this._occupancies.size;
  }

  setDefaultEntrance(id: string): void {
    this.setDefaultEntranceId(id);
  }
}

export function vec3FromLike(value: unknown): Vec3 | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as { x?: number; y?: number; z?: number };
  return v.x !== undefined && v.y !== undefined && v.z !== undefined ? (v as Vec3) : undefined;
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function isRelationship(value: unknown): value is Relationship {
  if (typeof value !== 'object' || value === null) return false;
  const rel = value as { kind: unknown; subject: unknown; object: unknown };
  return (
    typeof rel.kind === 'string' &&
    (RELATIONSHIP_KINDS as readonly string[]).includes(rel.kind) &&
    typeof rel.subject === 'string' &&
    typeof rel.object === 'string'
  );
}
