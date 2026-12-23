import * as fs from 'fs';
import * as path from 'path';
import { WorldModel } from './WorldModel';
import { Vec3, Quat, WorldEntity } from './WorldModel';
import { Relationship, relationshipKey } from './Relationships';
import { Occupies, occupancyKey } from './Occupancy';

/**
 * A serializable snapshot of a WorldModel. This is the persistence boundary:
 * the WorldModel's in-memory state is converted to this plain structure so it
 * can be written to disk and restored later.
 */
export interface WorldSnapshot {
  worldId: string;
  entities: Record<string, WorldEntity>;
  relationships: Record<string, Relationship>;
  occupancies: Record<string, Occupies>;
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
  private snapshot: WorldSnapshot;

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
    const world = new WorldModel(worldId);
    for (const [id, entity] of Object.entries(this.snapshot.entities)) {
      world.registerEntity(entity);
    }
    for (const [key, rel] of Object.entries(this.snapshot.relationships)) {
      world.addRelationship(rel);
    }
    for (const [key, occ] of Object.entries(this.snapshot.occupancies)) {
      world.addOccupancy(occ);
    }
    if (this.snapshot.defaultEntranceId) {
      world.setDefaultEntrance(this.snapshot.defaultEntranceId);
    }
    return world;
  }

  /** Produce a snapshot for the given world. */
  snapshotFor(world: WorldModel): WorldSnapshot {
    return {
      worldId: world.worldId,
      entities: Object.fromEntries(world.entityIds().map((id) => [id, world.getEntity(id)!])),
      relationships: Object.fromEntries(world.relationships().map((rel) => [relationshipKey(rel), rel])),
      occupancies: Object.fromEntries(world.occupancies().map((occ) => [occupancyKey(occ), occ])),
      defaultEntranceId: world.defaultEntranceId,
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