import { AgentImpl, AgentOptions, createAgent } from './Agent';
import { ExperienceStream } from '../events/ExperienceStream';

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

  constructor(private readonly stream?: ExperienceStream) {}

  register(options: AgentOptions): AgentImpl {
    const { agent } = createAgent(options);
    this.registeredAgents.set(agent.id, agent);
    // GAP 6 fix: emit agent-created BEFORE agent-registered
    this.stream?.emitActor('agent', agent.id, 'agent-created', undefined, { name: agent.name });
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

export function createAgentRegistry(stream?: ExperienceStream): AgentRegistry {
  return new AgentRegistryImpl(stream);
}
