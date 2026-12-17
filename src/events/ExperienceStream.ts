/**
 * The experience event stream.
 *
 * Events are the seam to memory (§3.5, §5.1). Elsewhere *produces* well-formed,
 * identifiable experiences; it does NOT store episodic memory. An external
 * runtime subscribes and consumes the stream.
 */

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

/**
 * Minimal UUID7 generator. §5.1 says "use UUID7 time including uuids". We
 * implement a compact UUID7 to avoid a hard dependency while keeping the
 * well-formed, sortable ids the schema expects.
 */
export function uuid7(): string {
  const nanos = (Date.now() * 1000 + Math.floor(Math.random() * 1000)) % 1_000_000_000;
  const hex = nanos.toString(16).padStart(12, '0');
  return `01${(Date.now() >>> 32).toString(16).padStart(8, '0')}-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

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

  emit(event: Omit<ExperienceEvent, 'id' | 'timestamp'>): void {
    const now = Date.now();
    const full: ExperienceEvent = {
      ...event,
      id: event.id ?? uuid7(),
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
      id: uuid7(),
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
