import * as fs from 'fs';
import * as path from 'path';
import { WorldModel, WorldEntity, Occupancy, WorldModelImpl } from './WorldModel';
import { Relationship, relationshipKey } from './Relationships';

/**
 * A serializable snapshot of a WorldModel. This is the persistence boundary:
 * the WorldModel's in-memory state is converted to this plain structure so it
 * can be written to disk and restored later.
 */
export interface WorldSnapshot {
  worldId: string;
  entities: Record<string, WorldEntity>;
  relationships: Record<string, Relationship>;
  occupancies: Record<string, Occupancy>;
  defaultEntranceId: string | undefined;
}

/**
 * Persistence layer for the semantic world model.
 *
 * A WorldStore owns a file on disk and can create WorldModels that are
 * reconstructed from it. This lets a world survive runtime termination:
 * clear the in-memory model, then reconstruct it later with its spatial state
 * intact.
 */
export class WorldStore {
  private path: string;
  public snapshot: WorldSnapshot;

  constructor(path: string) {
    this.path = path;
    this.snapshot = this.read(this.path);
  }

  /** Save the given world's current state to the store's file. */
  save(world: WorldModel): void {
    this.snapshot = this.snapshotFor(world);
    this.write(this.path, this.snapshot);
  }

  /**
   * Create a WorldModel reconstructed from the stored snapshot.
   *
   * @param worldId - The id to give the reconstructed world. If it is the same
   * as the stored worldId the state is restored exactly; otherwise the stored
   * state is copied into the new world.
   */
  createWorldModel(worldId: string): WorldModel {
    const world = new WorldModelImpl(worldId);
    for (const entity of Object.values(this.snapshot.entities)) {
      world.registerEntity(entity);
    }
    for (const rel of Object.values(this.snapshot.relationships)) {
      world.addRelationship(rel);
    }
    for (const occ of Object.values(this.snapshot.occupancies)) {
      world.addOccupancy(occ);
    }
    if (this.snapshot.defaultEntranceId) {
      world.setDefaultEntranceId(this.snapshot.defaultEntranceId);
    }
    return world;
  }

  /** Produce a snapshot for the given world. */
  snapshotFor(world: WorldModel): WorldSnapshot {
    const entityIds = Array.from((world as any).entityIds?.() ?? []) as string[];
    return {
      worldId: world.worldId,
      entities: Object.fromEntries(entityIds.map((id) => [id, world.getEntity(id)!]) as Iterable<[string, WorldEntity]>),
      relationships: Object.fromEntries(world.relationships().map((rel) => [relationshipKey(rel), rel]) as [string, Relationship][]),
      occupancies: Object.fromEntries(world.occupancies().map((occ) => [`${occ.subject}:${occ.object}`, occ]) as [string, Occupancy][]),
      defaultEntranceId: world.getDefaultEntranceId(),
    };
  }

  private read(path: string): WorldSnapshot {
    try {
      const data = JSON.parse(fs.readFileSync(path, 'utf8'));
      return {
        worldId: data.worldId ?? '',
        entities: data.entities ?? {},
        relationships: data.relationships ?? {},
        occupancies: data.occupancies ?? {},
        defaultEntranceId: data.defaultEntranceId ?? undefined,
      };
    } catch {
      // No file yet – start with an empty snapshot.
      return {
        worldId: '',
        entities: {},
        relationships: {},
        occupancies: {},
        defaultEntranceId: undefined,
      };
    }
  }

  private write(filePath: string, snapshot: WorldSnapshot): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(snapshot, null, 2));
  }
}