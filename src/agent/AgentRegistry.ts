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

  constructor(private readonly stream?: ExperienceStream, private readonly world: WorldModel) {}

  register(options: AgentOptions): AgentImpl {
    const { agent } = createAgent(options, this.stream);
    
    // 1. Define WorldEntity for the agent
    const entity = {
      id: agent.id,
      name: agent.name,
      type: 'agent',
      position: agent.position,
      rotation: agent.rotation,
      viewpoint: agent.viewpoint,
      bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 }, center: agent.position, size: { x: 1, y: 2, z: 1 } }, // Placeholder bounds
      properties: { capabilities: agent.capabilities },
      capabilities: ['movable', 'inspectable', 'observeable'], // Default agent capabilities
    };
    
    // 2. Register agent in WorldModel (thread-safe) and handle async flow
    this.world.registerAgentEntity(entity).then(e => {
      // 3. Emit agent-created event
      this.stream?.emitActor('agent', agent.id, 'agent-registered', this.world.worldId, { name: agent.name, position: agent.position });
    }).catch(err => console.error("Error registering agent in WorldModel:", err));

    // 4. Add Occupies relation to default world
    const occupancy = { subject: agent.id, object: this.world.worldId };
    this.world.addOccupancy(occupancy).then(() => {
      // Registration complete
      this.registeredAgents.set(agent.id, agent);
    }).catch(err => console.error("Error adding occupancy:", err));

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

export function createAgentRegistry(stream?: ExperienceStream, world: WorldModel): AgentRegistry {
  return new AgentRegistryImpl(stream, world);
}
