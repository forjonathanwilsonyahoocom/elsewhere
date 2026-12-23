import { AgentImpl, AgentOptions, createAgent } from './Agent';
import { ExperienceStream } from '../events/ExperienceStream';
import { WorldModel } from '../world/WorldModel';

export interface AgentRegistry {
  register(options: AgentOptions): AgentImpl;
  get(id: string): AgentImpl | undefined;
  has(id: string): boolean;
  agentIds(): string[];
  /** Remove an agent and return the removed agent, if present. */
  remove(id: string): AgentImpl | undefined;
  /** All registered agents. */
  agents(): AgentImpl[];
}


export class AgentRegistryImpl implements AgentRegistry {
  private readonly registeredAgents = new Map<string, AgentImpl>();

  constructor(private readonly stream?: ExperienceStream, private readonly world?: WorldModel) {}

  register(options: AgentOptions): AgentImpl {
    const { agent } = createAgent(options, this.stream);
    this.registeredAgents.set(agent.id, agent);
    // Register agent in world model
    this.world?.registerAgentEntity(agent);
    // Add default occupancy relation if world has default space
    if (this.world) {
      const defaultSpace = this.world.getDefaultEntranceId();
      if (defaultSpace) {
        this.world.addOccupancy({ kind: 'occupies', subject: agent.id, object: defaultSpace });
      }
    }
    // Emit agent-registered event
    this.stream?.emitActor('agent', agent.id, 'agent-registered', undefined, { name: agent.name });
    return agent;
  }

  get(id: string): AgentImpl | undefined {
    return this.registeredAgents.get(id);
  }

  has(id: string): boolean {
    return this.registeredAgents.has(id);
  }

  agentIds(): string[] {
    return [...this.registeredAgents.keys()];
  }

  remove(id: string): AgentImpl | undefined {
    const agent = this.registeredAgents.get(id);
    if (agent) this.registeredAgents.delete(id);
    return agent;
  }

  agents(): AgentImpl[] {
    return [...this.registeredAgents.values()];
  }
}

export function createAgentRegistry(stream?: ExperienceStream, world?: WorldModel): AgentRegistry {
  return new AgentRegistryImpl(stream, world);
}
