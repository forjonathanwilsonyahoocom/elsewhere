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
  detailedNotes: Record<string, unknown>;
}

export interface VisualObservation {
  format: CaptureFormat;
  width: number;
  height: number;
  data: unknown; // implementation-defined payload
  capturedAt: number;
}

export interface Perception {
  observe(observerId: string): Promise<WorldObservation>;
  inspect(entityId: string): Promise<EntityDescription>;
  captureView(observerId: string): Promise<VisualObservation>;
}

/**
 * Semantic perception backed by the WorldModel. This is the structured
 * modality. It reads the semantic world model and produces scoped
 * observations around an observer's position.
 */
export class SemanticPerception implements Perception {
  constructor(
    private readonly world: WorldModel,
    private readonly stream?: ExperienceStream,
  ) { }

  async observe(observerId: string): Promise<WorldObservation> {
    const position = this.world.getEntity(observerId)?.position;
    let entities = position ? this.world.entitiesNear(position, 10) : this.world.entityIds();
    
    // Filter entities to include only agents, as required by Milestone 1B.2
    entities = entities.filter(id => this.world.getEntity(id)?.type === 'agent');

    const relationships = this.world.relationshipsFor(...entities);
    const summary = this.summarize(entities, relationships);

    const observation: WorldObservation = { entities, relationships, semanticSummary: summary };

    // Emit via the helper
    this.stream?.emitActor(
      'agent',        // actorType
      observerId,     // actorId
      'observe',      // kind
      undefined,      // targetId
      { observation }, // payload
    );

    return observation;
  }

  async inspect(entityId: string): Promise<EntityDescription> {
    const entity = this.world.getEntity(entityId);
    if (!entity) {
      throw new Error(`Unknown entity: ${entityId}`);
    }
    const notes: Record<string, unknown> = {
      relationships: this.world.relationshipsFor(entityId).map((r) => r.kind),
      capabilities: entity.capabilities,
      // Include full state for inspection
      position: entity.position,
      rotation: entity.rotation,
      viewpoint: entity.viewpoint,
    };
    const description: EntityDescription = { entity, detailedNotes: notes };

    // Emit agent-inspected event
    this.stream?.emitActor(
      'agent',        // actorType
      entityId,       // actorId
      'inspect',      // kind
      entityId,       // targetId
      { description }, // payload
    );

    return description;
  }

  async captureView(_observerId: string, format: CaptureFormat = 'rgba'): Promise<VisualObservation> {
    // Stub: establishes the interface for future image-based perception (§3.3,
    // §M2). Returns a well-formed but empty visual observation.
    const visual: VisualObservation = {
      format,
      width: 0,
      height: 0,
      data: null,
      capturedAt: Date.now(),
    };

    // Emit via the helper
    this.stream?.emitActor(
      'agent',        // actorType
      _observerId,    // actorId
      'captureView',  // kind
      undefined,      // targetId
      { visual },     // payload
    );

    return visual;
  }

  private summarize(entities: string[], relationships: Relationship[]): string {
    const names = entities
      .map((id) => this.world.getEntity(id)?.name)
      .filter((n): n is string => Boolean(n));
    if (names.length === 0) return 'An empty region.';
    const relKinds = [...new Set(relationships.map((r) => r.kind))];
    const relPart = relKinds.length ? ` with relationships: ${relKinds.join(', ')}.` : '';
    const noun = names.length === 1 ? 'entity' : 'entities';
    return `A region containing ${names.length} ${noun}: ${names.join(', ')}.${relPart}`;
  }
}
