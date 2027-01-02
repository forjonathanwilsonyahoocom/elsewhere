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
    // GAP 1 fix: add occupancy on registration
    const entranceId = this.getDefaultEntranceId() ?? 'default-entrance';
    this.addOccupancy({ kind: 'occupies', subject: agent.id, object: entranceId });
  }

  removeEntity(id: string): void {
    this._entities.delete(id);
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
    for (const [key, rels] of this._relationships) {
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
}

export function vec3FromLike(value: unknown): Vec3 | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as { x?: number; y?: number; z?: number };
  return v.x !== undefined && v.y !== undefined && v.z !== undefined ? v : undefined;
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
