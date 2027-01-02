import { WorldModel } from '../world/WorldModel';
import { Relationship } from '../world/Relationships';
import { Vec3 } from '../world/WorldModel';
import { ExperienceStream } from '../events/ExperienceStream';

/**
 * Perception is multimodal by design (§3.3). Three distinct interfaces, never
 * collapsed into one:
 *   - observe   -> structured environmental information about a place/region.
 *   - inspect   -> detailed information about a single entity.
 *   - captureView -> raw visual evidence (not pre-structured).
 */

export type CaptureFormat = 'image' | 'depth' | 'rgba' | 'points'

export interface WorldObservation {
  entities: string[]; // ids of entities in scope
  relationships: Relationship[];
  semanticSummary: string; // human-readable context
}

export interface EntityDescription {
  entity: {
    id: string;
    name: string;
    type: string;
    position: Vec3;
    rotation: { x: number; y: number; z: number; w: number };
    bounds: {
      min: Vec3;
      max: Vec3;
      center: Vec3;
      size: Vec3;
    };
    properties: Record<string, unknown>;
    capabilities: string[];
  };
  relationships: Relationship[];
}

export interface SemanticPerceptionOptions {
  world: WorldModel;
  /** Default perception radius. */
  radius?: number;
}

export class SemanticPerception {
  private readonly world: WorldModel;
  private radius: number;

  constructor(world: WorldModel, _agent?: any) {
    this.world = world;
    // GAP 3 fix: configurable radius (default 10)
    this.radius = 10;
  }

  /** Set the perception radius. */
  setRadius(radius: number): void {
    this.radius = radius;
  }

  getRadius(): number {
    return this.radius;
  }

  observe(observerId: string): Promise<string[]> {
    const center = observerId ? this.world.getEntity(observerId)?.position : undefined;
    if (!center) {
      // No position registered – return all entity IDs in the world
      return Promise.resolve([...this.world.entityIds()]);
    }
    const entities = this.world.entitiesNear(center, this.radius);
    const relationships = this.world.relationshipsFor(...entities);
    const summary = this.summarize(entities, relationships);

    // Emit via the helper
    this.world.getStream()?.emitActor(
      'agent',        // actorType
      observerId,     // actorId
      'observe',      // kind
      undefined,      // targetId
      { observation: summary }, // payload
    );

    return Promise.resolve(entities);
  }

  /** GAP 4 fix: emit with observerId as actorId, not the entity's own id. */
  inspect(observerId: string, entityId: string): Promise<EntityDescription> {
    const entity = this.world.getEntity(entityId);
    if (!entity) {
      return Promise.reject(new Error(`Entity ${entityId} not found`));
    }
    const relationships = this.world.relationshipsFor(entityId);

    // Emit via the helper — actorId is observerId (GAP 4 fix)
    this.world.getStream()?.emitActor(
      'agent',
      observerId,     // GAP 4: emit with observer as actor
      'inspect',
      entityId,       // targetId
      { entity: { id: entity.id, name: entity.name } },
    );

    return Promise.resolve({
      entity: {
        id: entity.id,
        name: entity.name,
        type: entity.type,
        position: entity.position,
        rotation: entity.rotation,
        bounds: {
          min: entity.bounds.min,
          max: entity.bounds.max,
          center: entity.bounds.center,
          size: entity.bounds.size,
        },
        properties: entity.properties,
        capabilities: entity.capabilities,
      },
      relationships,
    });
  }

  /** GAP 5 fix: bind caller to world's shared ExperienceStream (read-only). */
  selectPerceptionStream(_targetAgentId: string): Promise<{ ok: boolean; stream?: ExperienceStream; error?: string }> {
    const stream = this.world.getStream();
    if (!stream) {
      return Promise.resolve({ ok: false, error: 'No shared stream available' });
    }
    // Return the world's shared ExperienceStream for read-only access
    return Promise.resolve({ ok: true, stream });
  }

  /** captureView returns raw visual data from the agent's current viewpoint. */
  captureView(observerId: string): Promise<{ format: CaptureFormat; data: Record<string, unknown> }> {
    const entity = this.world.getEntity(observerId);
    if (!entity) {
      return Promise.resolve({ format: 'image', data: {} });
    }
    // Emit observation event via stream
    this.world.getStream()?.emitActor(
      'agent',
      observerId,
      'capture_view',
      undefined,
      { position: entity.position },
    );
    return Promise.resolve({ format: 'image', data: { position: entity.position } });
  }

  private summarize(entities: string[], relationships: Relationship[]): string {
    const names = entities.map((id) => this.world.getEntity(id)?.name)
      .filter((n): n is string => Boolean(n));
    if (names.length === 0) return 'An empty region.';
    const relKinds = [...new Set(relationships.map((r) => r.kind))];
    const relPart = relKinds.length ? ` with relationships: ${relKinds.join(', ')}.` : '';
    const noun = names.length === 1 ? 'entity' : 'entities';
    return `A region containing ${names.length} ${noun}: ${names.join(', ')}.${relPart}`;
  }
}
