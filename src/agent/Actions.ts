import { Vec3 } from '../world/WorldModel';
import { Agent } from './Agent';
import { WorldModel } from '../world/WorldModel';
import { ExperienceStream } from '../events/ExperienceStream';
import { Mutex } from '../utils/Mutex';

/**
 * Actions are tools (§3.4). They return structured results, never raw scene
 * mutation. Self-actions move/look the agent; environment-actions are explicit
 * permissions against the world.
 */

export type ActionResult =
  | { ok: true; applied: boolean; message: string; changes: string[] }
  | { ok: false; applied: false; message: string; reason: string };

export interface Actions {
  moveTo(position: Vec3): Promise<ActionResult>;
  lookAt(entityId: string): Promise<ActionResult>;
  approach(entityId: string): Promise<ActionResult>;
  interact(entityId: string, action: string): Promise<ActionResult>;
}

export interface ActionsOptions {
  agent: Agent;
  world: WorldModel;
  stream?: ExperienceStream;
  /** Minimum distance to consider an approach successful. */
  approachThreshold?: number;
}

export function defaultActionResult(ok: boolean, message: string, changes: string[] = []): ActionResult {
  return ok ? { ok: true, applied: false, message, changes } : { ok: false, applied: false, message, reason: message };
}

/**
 * Agent actions. Movement mutates the agent's own position/orientation (a
 * self-action); interaction records intent and emits an event (§3.4, §3.5).
 */

export class AgentActions implements Actions {
  constructor(
    private readonly mutex: Mutex,
    private readonly agent: Agent,
    private readonly world: WorldModel,
    private readonly stream?: ExperienceStream,
    private readonly approachThreshold: number = 1.0,
  ) { }

  async moveTo(position: Vec3): Promise<ActionResult> {
    if (!this.agent.capabilities.canMove) {
      return { ok: false, applied: false, message: 'Agent lacks the move capability.', reason: 'no-move-capability' };
    }
    const release = await this.mutex.acquire();
    try {
      this.agent.setPosition(position);
      this.agent.setState('moving');
      const changes = [`position set to (${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)})`];
      this.stream?.emitActor('agent', this.agent.id, 'agent-moved', undefined, {
        target: 'self',
        position,
        changes,
      });
      return { ok: true, applied: true, message: `Moved to (${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)}).`, changes };
    }
    finally { release(); }


  }

  async lookAt(entityId: string): Promise<ActionResult> {
    if (!this.agent.capabilities.canLook) {
      return { ok: false, applied: false, message: 'Agent lacks the look capability.', reason: 'no-look-capability' };
    }
    const entity = this.world.getEntity(entityId);
    if (!entity) {
      return { ok: false, applied: false, message: `Unknown entity: ${entityId}.`, reason: 'unknown-entity' };
    }

    const release = await this.mutex.acquire();
    try {
      const direction = { x: entity.position.x - this.agent.position.x, y: entity.position.y - this.agent.position.y, z: entity.position.z - this.agent.position.z };
      const length = Math.sqrt(direction.x ** 2 + direction.y ** 2 + direction.z ** 2) || 1;

      this.agent.setViewpoint({ x: direction.x / length, y: direction.y / length, z: direction.z / length });
      this.agent.setState('inspecting');

      const changes = [`looking at ${entity.name} (${entityId})`];
      this.stream?.emitActor('agent', this.agent.id, 'agent-looked-at', entityId, { target: entityId, direction });
      return { ok: true, applied: true, message: `Looking at ${entity.name}.`, changes };
    }
    finally { release(); }

  }

  async approach(entityId: string): Promise<ActionResult> {
    if (!this.agent.capabilities.canMove) {
      return { ok: false, applied: false, message: 'Agent lacks the move capability.', reason: 'no-move-capability' };
    }
    const entity = this.world.getEntity(entityId);
    if (!entity) {
      return { ok: false, applied: false, message: `Unknown entity: ${entityId}.`, reason: 'unknown-entity' };
    }
    const currentDist = Math.sqrt(
      (entity.position.x - this.agent.position.x) ** 2 +
      (entity.position.y - this.agent.position.y) ** 2 +
      (entity.position.z - this.agent.position.z) ** 2,
    );
    if (currentDist <= this.approachThreshold) {
      return { ok: true, applied: false, message: `Already adjacent to ${entity.name}.`, changes: [] };
    }
    // Move halfway toward the entity (no physics; intent + partial application).
    const mid = {
      x: (this.agent.position.x + entity.position.x) / 2,
      y: (this.agent.position.y + entity.position.y) / 2,
      z: (this.agent.position.z + entity.position.z) / 2,
    };
    this.agent.setPosition(mid);
    this.agent.setState('approaching');
    const changes = [`approached ${entity.name}, now ${(currentDist / 2).toFixed(2)} units away`];
    this.stream?.emitActor('agent', this.agent.id, 'agent-approached', entityId, { target: entityId, from: this.agent.position, to: mid });
    return { ok: true, applied: true, message: `Approached ${entity.name}.`, changes };
  }

  async interact(entityId: string, action: string | undefined): Promise<ActionResult> {
    if (!this.agent.capabilities.canInteract) {
      return { ok: false, applied: false, message: 'Agent lacks the interact capability.', reason: 'no-interact-capability' };
    }
    const entity = this.world.getEntity(entityId);
    if (!entity) {
      return { ok: false, applied: false, message: `Unknown entity: ${entityId}.`, reason: 'unknown-entity' };
    }
    const requiredCapability =
      action === 'inspect' ? 'inspectable' :
        action === 'grab' ? 'grabbable' :
          undefined;

    if (!requiredCapability || !entity.capabilities.includes(requiredCapability)) {
      return {
        ok: false,
        applied: false,
        message: `${entity.name} does not support ${action}.`,
        reason: 'not-interactable',
      };
    }
    this.agent.setState('acting');
    // §M2 deliverable 5: interact initially records intent and emits an event
    // rather than manipulating objects.
    this.stream?.emitActor('agent', this.agent.id, 'agent-interacted', entityId, {
      target: entityId,
      action,
      entityName: entity.name,
    });
    return { ok: true, applied: false, message: `Intent recorded: ${action} ${entity.name}.`, changes: [`intent: ${action} ${entity.name}`] };
  }
}
