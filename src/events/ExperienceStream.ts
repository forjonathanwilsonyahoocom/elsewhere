/**
 * The experience event stream.
 *
 * Events are the seam to memory (§3.5, §5.1). Elsewhere *produces* well-formed,
 * identifiable experiences; it does NOT store episodic memory. An external
 * runtime subscribes and consumes the stream.
 */

import { v7 as uuidv7 } from 'uuid';

export type ActorType = 'agent' | 'human' | 'environment';

export interface ExperienceEvent {
  id: string;
  kind: string;
  actorType: ActorType;
  actorId: string;
  targetId?: string;
  worldId: string;
  sessionId?: string;
  correlationId?: string;
  timestamp: number;
  payload: Record<string, unknown>;
}

export type ExperienceHandler = (event: ExperienceEvent) => void;


export class ExperienceStream {
  private readonly worldId: string;
  private readonly sessionId?: string;
  private readonly handlers = new Set<ExperienceHandler>();

  constructor(worldId: string, sessionId?: string) {
    this.worldId = worldId;
    this.sessionId = sessionId;
  }

  subscribe(handler: ExperienceHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  emit(event: ExperienceEvent): void {
    const now = Date.now();
    const full: ExperienceEvent = {
      ...event,
      id: event.id ?? uuidv7(),
      timestamp: event.timestamp ?? now,
    };
    for (const handler of [...this.handlers]) {
      handler(full);
    }
  }

  /** Emit an event on behalf of an actor. */
  emitActor(
    actorType: ActorType,
    actorId: string,
    kind: string,
    targetId?: string,
    payload: Record<string, unknown> = {},
    correlationId?: string,
  ): ExperienceEvent {
    const event: ExperienceEvent = {
      id: uuidv7(),
      kind,
      actorType,
      actorId,
      targetId,
      worldId: this.worldId,
      sessionId: this.sessionId,
      correlationId,
      timestamp: Date.now(),
      payload,
    };
    this.emit(event);
    return event;
  }

  get handlerCount(): number {
    return this.handlers.size;
  }
}
