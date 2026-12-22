import { Vec3, Quat, vec3, quatFromVec3, defaultRotation } from '../world/WorldModel';
import { ExperienceStream } from '../events/ExperienceStream';

export type AgentState = 'idle' | 'approaching' | 'moving' | 'inspecting' | 'acting';

export interface AgentCapabilities {
  canMove: boolean;
  canLook: boolean;
  canInteract: boolean;
  canObserve: boolean;
}

export interface Agent {
  readonly id: string;
  readonly name: string;
  readonly capabilities: AgentCapabilities;
  readonly position: Vec3;
  readonly rotation: Quat;
  state: AgentState;
  readonly viewpoint: Vec3; // forward direction the agent is looking along
  readonly sessionId?: string;
  readonly worldId: string;

  /** Set the agent's position (self-action). */
  setPosition(position: Vec3): void;
  /** Set the agent's orientation (self-action). */
  setRotation(rotation: Quat): void;
  /** Set the agent's forward viewpoint direction. */
  setViewpoint(forward: Vec3): void;
  /** Transition the agent to a new interaction state. */
  setState(state: AgentState): void;
}

export interface AgentOptions {
  id: string;
  name: string;
  position?: Vec3;
  rotation?: Quat;
  viewpoint?: Vec3;
  capabilities?: Partial<AgentCapabilities>;
  worldId: string;
  sessionId?: string;
  stream?: ExperienceStream; // Added stream for event emission
}

export function defaultCapabilities(): AgentCapabilities {
  return { canMove: true, canLook: true, canInteract: true, canObserve: true };
}

export class AgentImpl implements Agent {
  readonly id: string;
  readonly name: string;
  readonly capabilities: AgentCapabilities;
  readonly worldId: string;
  readonly sessionId?: string;
  readonly stream?: ExperienceStream; // Added stream reference

  position: Vec3;
  rotation: Quat;
  state: AgentState = 'idle';
  viewpoint: Vec3;

  constructor(options: AgentOptions) {
    this.id = options.id;
    this.name = options.name;
    this.capabilities = { ...defaultCapabilities(), ...options.capabilities };
    this.worldId = options.worldId;
    this.sessionId = options.sessionId;
    this.stream = options.stream; // Initialize stream

    this.position = options.position ?? vec3(0, 1.6, 0);
    this.rotation = options.rotation ?? quatFromVec3(defaultRotation());
    this.viewpoint = options.viewpoint ?? vec3(0, 0, -1);
  }

  setPosition(position: Vec3): void {
    this.position = position;
    // Emit agent-moved event
    if (this.stream) {
      this.stream.emitActor('agent', this.id, 'agent-moved', this.worldId, { position: this.position });
    }
  }

  setRotation(rotation: Quat): void {
    this.rotation = rotation;
    // Emit agent-moved event
    if (this.stream) {
      this.stream.emitActor('agent', this.id, 'agent-moved', this.worldId, { rotation: this.rotation });
    }
  }

  setViewpoint(forward: Vec3): void {
    this.viewpoint = forward;
  }

  setState(state: AgentState): void {
    this.state = state;
  }
}

/**
 * Factory that creates an agent and, optionally, wires it to an experience
 * stream so that state transitions can be surfaced as events.
 */
export function createAgent(
  options: AgentOptions,
  stream?: ExperienceStream,
): { agent: AgentImpl; stream?: ExperienceStream } {
  const agent = new AgentImpl(options);
  if (stream) {
    stream.emitActor('agent', agent.id, 'agent-created', undefined, { name: agent.name });
  }
  return { agent, stream };
}
