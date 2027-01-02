import { bootstrapWorld } from '../world/bootstrap';
import { WorldModel } from '../world/WorldModel';
import { ExperienceStream } from '../events/ExperienceStream';

export class Universe {
  /** Map of worldId → world data */
  private worlds = new Map<string, { world: WorldModel; stream: ExperienceStream }>();

  constructor() {
    // Bootstrap a default world as soon as the universe is created
    const defaultId = 'default';
    const { world } = bootstrapWorld({ worldId: defaultId });

    // Create an empty event stream for this world (no session yet)
    const stream = new ExperienceStream(defaultId);

    // Wire the stream to the world before adding it to the map
    world.setStream(stream);

    this.worlds.set(defaultId, { world, stream });
  }

  /** Retrieve the underlying WorldModel for a given world id.  
   * If the id is unknown we fall back to the default world so callers
   * never get `undefined`. */
  getWorld(id: string): WorldModel {
    const entry = this.worlds.get(id);
    if (entry) return entry.world;
    // fall back to default
    const def = this.worlds.get('default');
    if (!def) throw new Error('Default world missing');
    return def.world;
  }

  /** Retrieve the event stream for a given world id.  
   * If the id is unknown we fall back to the default stream. */
  getStream(id: string): ExperienceStream {
    const entry = this.worlds.get(id);
    if (entry) return entry.stream;
    const def = this.worlds.get('default');
    if (!def) throw new Error('Default event stream missing');
    return def.stream;
  }

  /** Create a new world (or clone the default) */
  createWorld(id: string, sourceId?: string): void {
    if (this.worlds.has(id)) throw new Error(`World ${id} already exists`);
    const src = sourceId ? this.worlds.get(sourceId)?.world : undefined;
    if (!src) throw new Error(`Source world ${sourceId} not found`);
    const { world: newWorld } = bootstrapWorld({ worldId: id });
    const stream = new ExperienceStream(id);
    // Wire the stream to the world before adding it to the map
    newWorld.setStream(stream);
    this.worlds.set(id, { world: newWorld, stream });
  }

  /** List all known world ids */
  listWorlds(): string[] {
    return [...this.worlds.keys()];
  }

  /** Return an array of every `WorldModel` registered in this universe */
  getAllWorlds(): WorldModel[] {
    // `this.worlds` is a Map<string, { world: WorldModel; stream: ExperienceStream }>
    // We just need the `world` property from each value.
    return Array.from(this.worlds.values()).map((entry) => entry.world);
  }
}
