import { Vec3, Quat, vec3, quatFromVec3, defaultRotation, boundingBoxFromCenterSize } from '../world/Vec';
import { Relationship } from '../world/Relationships';
import { ExperienceStream } from '../events/ExperienceStream';
import { SemanticPerception } from './Perception';
import { WorldModel, WorldModelImpl } from '../world/WorldModel';
import { AgentRegistry, AgentRegistryImpl } from './AgentRegistry';

/** Capability flags for agent abilities. */
export interface CapabilityFlags {
  canMove: boolean;
  canLook: boolean;
  canInteract: boolean;
  canObserve: boolean;
}

export interface AgentOptions {
  id: string;
  name: string;
  worldId: string;
  position?: Vec3;
  viewpoint?: Vec3;
  rotation?: Quat;
  capabilities?: string[] | CapabilityFlags;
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
  readonly capabilities: CapabilityFlags;
  readonly state: 'idle' | 'moving' | 'looking' | 'interacting' | 'observing';
  setPosition(position: Vec3): void;
  setViewpoint(viewpoint: Vec3): void;
  setState(state: 'idle' | 'moving' | 'looking' | 'interacting' | 'observing'): void;
  register(): void;
  unregister(): void;
  observe(): Promise<string[]>;
  inspect(entityId: string): Promise<{ entity: { id: string; name: string; type: string; position: Vec3; rotation: Quat; properties: Record<string, unknown>; capabilities: string[] }; relationships: Relationship[] }>;
  selectPerceptionStream(targetAgentId: string): Promise<{ ok: boolean; stream?: ExperienceStream; error?: string; unsubscribe?: () => void }>;
  /** Wire the semantic world to this agent's perception. */
  setWorld(world: WorldModel): void;
}

export class AgentImpl implements Agent {
  readonly id: string;
  readonly name: string;
  readonly worldId: string;
  position: Vec3;
  rotation: Quat;
  properties: Record<string, unknown>;
  bounds: ReturnType<typeof boundingBoxFromCenterSize>;
  readonly capabilities: CapabilityFlags;

  private _state: 'idle' | 'moving' | 'looking' | 'interacting' | 'observing' = 'idle';
  private _viewpoint: Vec3 | undefined;

  /** Get the current viewpoint direction. */
  getViewpoint(): Vec3 | undefined {
    return this._viewpoint;
  }

  /** Shared world model (may be shared across agents). */
  world: WorldModel;
  /** Agent-specific registry (kept for backward compat, but uses shared world when available). */
  readonly registry: AgentRegistry;
  /** Perception module. */
  perception: SemanticPerception;
  /** Optional event stream for this agent. */
  readonly stream?: ExperienceStream;

  constructor(options: AgentOptions, sharedWorld?: WorldModel, sharedStream?: ExperienceStream) {
    this.id = options.id;
    this.name = options.name;
    this.worldId = options.worldId;
    this.position = options.position ?? vec3(0, 1.6, 0);
    this.rotation = options.rotation ?? quatFromVec3(defaultRotation());
    this._viewpoint = options.viewpoint ?? vec3(0, 0, -1);
    this.bounds = boundingBoxFromCenterSize(this.position, vec3(0.2, 1.8, 0.2));
    this.properties = options.properties ?? {};

    // Convert capabilities to CapabilityFlags
    if (options.capabilities) {
      if (Array.isArray(options.capabilities)) {
        // string[] format: default all to true
        this.capabilities = {
          canMove: true,
          canLook: true,
          canInteract: true,
          canObserve: true,
        };
      } else {
        // CapabilityFlags format
        this.capabilities = options.capabilities;
      }
    } else {
      this.capabilities = {
        canMove: true,
        canLook: true,
        canInteract: true,
        canObserve: true,
      };
    }

    // Use shared world if provided, otherwise create isolated one (backward compat)
    if (sharedWorld) {
      this.world = sharedWorld;
    } else {
      this.world = new WorldModelImpl('garden');
    }
    this.registry = new AgentRegistryImpl(sharedStream);
    this.perception = new SemanticPerception(this.world, this);
    this.stream = sharedStream;
  }

  get state(): 'idle' | 'moving' | 'looking' | 'interacting' | 'observing' { return this._state; }

  setState(state: 'idle' | 'moving' | 'looking' | 'interacting' | 'observing'): void {
    this._state = state;
  }

  setPosition(position: Vec3): void {
    this.position = position;
    this.bounds = boundingBoxFromCenterSize(this.position, vec3(0.2, 1.8, 0.2));
  }

  setViewpoint(viewpoint: Vec3): void {
    this._viewpoint = viewpoint;
  }

  register(): void {
    this.world.registerAgentEntity(this);
  }

  unregister(): void {
    this.world.removeEntity(this.id);
  }

  observe(): Promise<string[]> {
    return this.perception.observe(this.id);
  }

  inspect(entityId: string): Promise<{ entity: { id: string; name: string; type: string; position: Vec3; rotation: Quat; properties: Record<string, unknown>; capabilities: string[] }; relationships: Relationship[] }> {
    return this.perception.inspect(this.id, entityId);
  }

  selectPerceptionStream(targetAgentId: string): Promise<{ ok: boolean; stream?: ExperienceStream; error?: string; unsubscribe?: () => void }> {
    return this.perception.selectPerceptionStream(targetAgentId).then((res) => {
      if (res.ok && res.stream) {
        const unsub = res.stream.subscribe(() => {});
        return { ...res, unsubscribe: unsub };
      }
      return res;
    });
  }

  /** Wire the semantic world to this agent's perception. */
  setWorld(world: WorldModel): void {
    this.world = world;
    this.perception = new SemanticPerception(world, this);
  }
}

export function createAgent(options: AgentOptions, sharedWorld?: WorldModel, sharedStream?: ExperienceStream): { agent: AgentImpl } {
  const agent = new AgentImpl(options, sharedWorld, sharedStream);
  // Emit agent-created event if a stream is available
  sharedStream?.emitActor('agent', agent.id, 'agent-created', undefined, { name: agent.name });
  return { agent };
}

/**
 * Default capability flags for new agents.
 */
export function defaultCapabilities(): CapabilityFlags {
  return { canMove: true, canLook: true, canInteract: true, canObserve: true };
}

/**
 * Helper to compute entities within perception radius.
 */
export function entitiesInRadius(world: WorldModel, position: Vec3, radius: number): string[] {
  const results: string[] = [];
  for (const entity of world.entities()) {
    const dx = entity.position.x - position.x;
    const dy = entity.position.y - position.y;
    const dz = entity.position.z - position.z;
    if (dx * dx + dy * dy + dz * dz <= radius * radius) {
      results.push(entity.id);
    }
  }
  return results;
}

/**
 * Helper to compute relationships for given entity IDs.
 */
export function relationshipsFor(world: WorldModel, ...ids: string[]): Relationship[] {
  const results: Relationship[] = [];
  for (const rel of world.relationships()) {
    if (rel.subject === ids[0] || rel.object === ids[0]) results.push(rel);
  }
  return results;
}

/**
 * Helper to add a relationship to the world.
 */
export function addRelationship(world: WorldModel, rel: Relationship): void {
  world.addRelationship(rel);
}

/**
 * Helper to add occupancy for an agent entity.
 */
export function addOccupancy(world: WorldModel, subject: string, object?: string): void {
  const entranceId = world.getDefaultEntranceId() ?? 'default-entrance';
  world.addOccupancy({ kind: 'occupies', subject, object: object || entranceId });
}

/**
 * Compute distance between two Vec3 values.
 */
export function distance(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Canonical key for a relationship.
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
