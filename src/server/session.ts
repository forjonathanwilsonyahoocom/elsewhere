export interface Session {
  id: string;
  agentId: string;
  worldId: string;
  world: import('../world/WorldModel').WorldModel;
  stream: import('../events/ExperienceStream').ExperienceStream;
  dispatcher: import('../agent/tools').AgentToolDispatcher;
}
