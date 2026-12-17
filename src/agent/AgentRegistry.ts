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
  private readonly agents = new Map<string, AgentImpl>();

  constructor(private readonly stream?: ExperienceStream) {}

  register(options: AgentOptions): AgentImpl {
    const { agent } = createAgent(options, this.stream);
    this.agents.set(agent.id, agent);
    return agent;
  }

  get(id: string): AgentImpl | undefined {
    return this.agents.get(id);
  }

  has(id: string): boolean {
    return this.agents.has(id);
  }

  agentIds(): string[] {
    return [...this.agents.keys()];
  }

  remove(id: string): AgentImpl | undefined {
    return this.agents.delete(id);
  }

  agents(): AgentImpl[] {
    return [...this.agents.values()];
  }
}

export function createAgentRegistry(stream?: ExperienceStream): AgentRegistry {
  return new AgentRegistryImpl(stream);
}
