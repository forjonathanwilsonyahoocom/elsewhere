import { Vec3, Quat, vec3, quatFromVec3, defaultRotation, boundingBoxFromCenterSize } from './Vec';
import { Vec } from './Vec';
import { Relationship, RELATIONSHIP_KINDS, RelationshipKind, isRelationship, relationshipKey } from './Relationships';
import { ExperienceStream } from '../events/ExperienceStream';
import { Agent, AgentImpl, AgentOptions } from '../agent/Agent';
import { AgentRegistry, AgentRegistryImpl } from '../agent/AgentRegistry';
import { Mutex } from '../utils/Mutex';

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
  /** Move an existing entity to a new position. */
  updateEntityPosition(id: string, position: Vec3): void;
  entityIds(): string[];
  entitiesNear(position: Vec3, radius: number): string[];
  relationshipsFor(...ids: string[]): Relationship[];
  addRelationship(rel: Relationship): void;
  addOccupancy(occupancy: { kind: string; subject: string; object: string }): void;
  /** Default entrance space id (the space agents enter through). */
  getDefaultEntranceId(): string;
  /** All occupancy records in the world. */
  occupancies(): { kind: string; subject: string; object: string }[];
  /** All registered agents. */
  getAgentRegistry(): AgentRegistry;
  /** The world's single experience stream. */
  getStream(): ExperienceStream | undefined;
  /** Register a stream for this world (used by the server). */
  setStream(stream: ExperienceStream): void;
}

export interface WorldEntity {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly position: Vec3;
  readonly rotation: Quat;
  readonly bounds: ReturnType<typeof boundingBoxFromCenterSize>;
  readonly properties: Record<string, unknown>;
  readonly capabilities: string[];
}

export interface EntitySpec {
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
  private readonly entities = new Map<string, WorldEntity>();
  private readonly occupancies = new Map<string, Occupancy>();
  private readonly relationships = new Map<string, Relationship[]>();
  private readonly agentRegistry = new AgentRegistryImpl();
  private readonly mutex = new Mutex();
  private readonly stream?: ExperienceStream;

  constructor(
    readonly worldId: string,
    stream?: ExperienceStream,
  ) {
    this.stream = stream;
  }

  registerEntity(spec: EntitySpec): void {
    this.entities.set(spec.id, {
      id: spec.id,
      name: spec.name,
      type: spec.type,
      position: spec.position,
      rotation: spec.rotation,
      bounds: spec.bounds,
      properties: spec.properties,
      capabilities: spec.capabilities,
    });
  }

  registerAgentEntity(agent: AgentImpl): void {
    this.entities.set(agent.id, {
      id: agent.id,
      name: agent.name,
      type: 'agent',
      position: agent.position,
      rotation: agent.rotation,
      bounds: boundingBoxFromCenterSize(agent.position, vec3(0.2, 1.8, 0.2)),
      properties: { sessionId: agent.sessionId },
      capabilities: ['inspectable'],
    });
  }

  removeEntity(id: string): void {
    this.entities.delete(id);
  }

  getEntity(id: string): WorldEntity | undefined {
    return this.entities.get(id);
  }

  hasEntity(id: string): boolean {
    return this.entities.has(id);
  }

  updateEntityPosition(id: string, position: Vec3): void {
    const entity = this.entities.get(id);
    if (!entity) return;
    entity.position = { x: position.x, y: position.y, z: position.z };
  }

  entityIds(): string[] {
    return [...this.entities.keys()];
  }

  entitiesNear(position: Vec3, radius: number): string[] {
    const results: string[] = [];
    for (const entity of this.entities.values()) {
      const dx = entity.position.x - position.x;
      const dy = entity.position.y - position.y;
      const dz = entity.position.z - position.z;
      if (dx * dx + dy * dy + dz * dz <= radius * radius) {
        results.push(entity.id);
      }
    }
    return results;
  }

  relationshipsFor(...ids: string[]): Relationship[] {
    const results: Relationship[] = [];
    for (const rel of this.relationships.values()) {
      if (rel.subject === ids[0] || rel.object === ids[0]) results.push(rel);
    }
    return results;
  }

  addRelationship(rel: Relationship): void {
    this.relationships.set(relKey, [...(this.relationships.get(relKey) ?? []), rel]);
  }

  addOccupancy(occupancy: { kind: string; subject: string; object: string }): void {
    this.occupancies.set(`${occupancy.subject}:${occupancy.object}`, occupancy);
  }

  occupancies(): { kind: string; subject: string; object: string }[] {
    return [...this.occupancies.values()];
  }

  getAgentRegistry(): AgentRegistry {
    return this.agentRegistry;
  }

  getStream(): ExperienceStream | undefined {
    return this.stream;
  }

  setStream(stream: ExperienceStream): void {
    this.stream = stream;
  }
}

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

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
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

export function distVec3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function quatFromVec3(forward: Vec3): Quat {
  // Forward vector -> unit quaternion, identity when forward is zero.
  const len = Math.hypot(forward.x, forward.y, forward.z);
  if (len < 1e-6) return { x: 0, y: 0, z: 0, w: 1 };
  const nx = forward.x / len;
  const ny = forward.y / len;
  const nz = forward.z / len;
  const half = Math.asin(Math.min(1, Math.max(-1, ny)));
  return { x: nx * half, y: half, z: nz * half, w: Math.cos(half) };
}

export function defaultRotation(): Vec3 {
  return vec3(0, 0, -1);
}

export function boundingBoxFromCenterSize(center: Vec3, size: Vec3): { min: Vec3; max: Vec3; center: Vec3; size: Vec3 } {
  return {
    min: { x: center.x - size.x / 2, y: center.y - size.y / 2, z: center.z - size.z / 2 },
    max: { x: center.x + size.x / 2, y: center.y + size.y / 2, z: center.z + size.z / 2 },
    center,
    size,
  };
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

/**
 * Return a canonical, order-independent key for a relationship so that two
 * relationships that differ only in the order of subject/object are treated as
 * the same edge. This keeps lookups stable regardless of registration order.
 */
export function relationshipKey(rel: Relationship): string {
  const a = rel.subject;
  const b = rel.object;
  // For symmetric kinds (e.g., 'adjacentTo'), ensure order independence by sorting subjects/objects
  if (rel.kind === 'adjacentTo') {
    const sortedSubjects = [a, b].sort();
    return `${rel.kind}:${sortedSubjects[0]}:${sortedSubjects[1]}`;
  }
  return rel.kind === 'contains' || rel.kind === 'supports'
    ? `${rel.kind}:${a}->${b}`
    : `${rel.kind}:${a}:${b}`;
}