import { Vec3, Quat, vec3, quatFromVec3, defaultRotation, boundingBoxFromCenterSize } from '../world/Vec';
import { Relationship } from '../world/Relationships';
import { ExperienceStream } from '../events/ExperienceStream';
import { SemanticPerception } from './Perception';
import { WorldModel, WorldModelImpl } from '../world/WorldModel';
import { AgentRegistry, AgentRegistryImpl } from './AgentRegistry';

export interface AgentOptions {
  id: string;
  name: string;
  worldId: string;
  position?: Vec3;
  viewpoint?: Vec3;
  rotation?: Quat;
  capabilities?: string[];
  properties?: Record<string, unknown>;
}

export interface Agent {
  readonly id: string;
  readonly name: string;
  readonly worldId: string;
  readonly position: Vec3;
  readonly rotation: Quat;
  readonly bounds: ReturnType<typeof boundingBoxFromCenterSize>;
  readonly properties: Record<string, unknown>;
  readonly capabilities: string[];
  readonly state: 'idle' | 'moving' | 'looking' | 'interacting' | 'observing';
  setState(state: 'idle' | 'moving' | 'looking' | 'interacting' | 'observing'): void;
  /** Register this agent in the world as an occupant. */
  register(): void;
  /** Remove this agent from the world. */
  unregister(): void;
  /** Observe entities within the observation radius. */
  observe(): Promise<string[]>;
  /** Inspect a specific entity and receive its full state. */
  inspect(entityId: string): Promise<{ entity: { id: string; name: string; type: string; position: Vec3; rotation: Quat; properties: Record<string, unknown>; capabilities: string[] }; relationships: Relationship[] }>;
  /** Select another agent's perception stream. */
  selectPerceptionStream(agentId: string): Promise<PerceptionStreamSelection>;
  /** Get the world model this agent belongs to. */
  getWorldModel(): WorldModel;
  /** Get the agent registry for this agent's world. */
  getAgentRegistry(): AgentRegistry;
  /** Get the world's experience stream. */
  getStream(): ExperienceStream | undefined;
}

export interface PerceptionStreamSelection {
  readonly ok: boolean;
  readonly error?: string;
  readonly stream?: ExperienceStream;
  readonly unsubscribe: () => void;
}

export class AgentImpl implements Agent {
  private state: 'idle' | 'moving' | 'looking' | 'interacting' | 'observing' = 'idle';
  private perception: SemanticPerception;
  private world: WorldModel;
  private registry: AgentRegistry;
  private stream: ExperienceStream | undefined;

  constructor(options: AgentOptions) {
    this.id = options.id;
    this.name = options.name;
    this.worldId = options.worldId;
    this.position = options.position ?? vec3(0, 1.6, 0);
    this.rotation = options.rotation ?? quatFromVec3(options.viewpoint ?? defaultRotation());
    this.bounds = boundingBoxFromCenterSize(this.position, vec3(0.2, 1.8, 0.2));
    this.properties = options.properties ?? {};
    this.capabilities = options.capabilities ?? [
      'canMove', 'canLook', 'canInteract', 'canObserve',
    ];
    this.world = new WorldModelImpl('garden');
    this.registry = new AgentRegistryImpl(this.world);
    this.perception = new SemanticPerception(this.world, this);
    this.stream = undefined;
  }

  get id(): string { return this.id; }
  get name(): string { return this.name; }
  get worldId(): string { return this.worldId; }
  get position(): Vec3 { return this.position; }
  get rotation(): Quat { return this.rotation; }
  get bounds(): ReturnType<typeof boundingBoxFromCenterSize> { return this.bounds; }
  get properties(): Record<string, unknown> { return this.properties; }
  get capabilities(): string[] { return this.capabilities; }
  get state(): 'idle' | 'moving' | 'looking' | 'interacting' | 'observing' { return this.state; }

  setState(state: 'idle' | 'moving' | 'looking' | 'interacting' | 'observing'): void {
    this.state = state;
  }

  register(): void {
    this.world.registerAgentEntity(this);
  }

  unregister(): void {
    this.world.removeEntity(this.id);
  }

  observe(): Promise<string[]> {
    return this.perception.observe('garden');
  }

  inspect(entityId: string): Promise<{ entity: { id: string; name: string; type: string; position: Vec3; rotation: Quat; properties: Record<string, unknown>; capabilities: string[] }; relationships: Relationship[] }> {
    return this.perception.inspect(entityId);
  }

  selectPerceptionStream(agentId: string): Promise<PerceptionStreamSelection> {
    return this.perception.selectPerceptionStream(agentId);
  }

  getWorldModel(): WorldModel { return this.world; }
  getAgentRegistry(): AgentRegistry { return this.registry; }
  getStream(): ExperienceStream | undefined { return this.stream; }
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