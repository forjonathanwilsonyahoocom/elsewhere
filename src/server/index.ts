import Fastify, { FastifyInstance } from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import { AgentActions } from '../agent/Actions';
import { ExperienceStream } from '../events/ExperienceStream';
import { AgentToolDispatcher, createToolDispatcher } from '../agent/tools';
import { WorldModel } from '../world/WorldModel';
import { Mutex } from '../utils/Mutex';
import { SemanticPerception } from '../agent/Perception';
import { Agent, AgentOptions } from '../agent/Agent';
import { Universe } from '../universe/Universe';

// In-memory session store
interface Session {
  id: string;
  agentId: string;
  worldId: string;
  world: WorldModel;
  stream: ExperienceStream;
  dispatcher: AgentToolDispatcher | null;
}

const sessions = new Map<string, Session>();
// agentRegistry usage removed; replaced with session.world.getAgentRegistry()

export const server: FastifyInstance = Fastify({ logger: false });

export const universe = new Universe();

//add agent on session id
server.post('/agents/:sessionId', async (req, reply) => {
  const { sessionId } = req.params as { sessionId: string };
  const { name, capabilities, worldId, id } = req.body as Partial<AgentOptions>;

  const session = sessions.get(sessionId);

  if (!session) {
    reply.status(404).send({ error: 'session not found' });
    return;
  }

  let agent: Agent | undefined;
  if (session.agentId == "unassigned") {

    if (id) {
      // agentRegistry removed; replaced with session.world.getAgentRegistry()
    }

    if (!agent) {

      const spec: AgentOptions = {
        id: id ?? `agent-${name}-${uuidv4()}`,
        worldId: worldId ?? 'default',
        name: name ?? `Agent-${uuidv4().slice(0, 6)}`,
        capabilities: capabilities ?? { canMove: true, canLook: true, canInteract: true, canObserve: true },
        sessionId: sessionId
        // Other fields are optional and get defaulted by `createAgentRegistry`
      };
      // Register and return
      const registry = session.world.getAgentRegistry();
      agent = registry.register(spec);
      session.world.registerAgentEntity(agent);
    }
    const mutex = new Mutex();
    // Import real AgentActions for proper behavior
    const actions = new AgentActions(mutex, agent, session.world, session.stream);
    const perceptions = new SemanticPerception(session.world, session.stream)
    const dispatcher = createToolDispatcher(agent, perceptions, actions);
    session.dispatcher = dispatcher
    session.agentId = agent.id
  } else {
    // agentRegistry.get removed; replaced with session.world.getAgentRegistry()
    if (!agent) {
      reply.status(404).send({ error: 'session bound to non registered agent' });
      return;
    }
  }

  reply.send({
    id: agent.id,
    name: agent.name,
    capabilities: agent.capabilities,
  });
});



// List agents
// Add a new route that returns all worlds and their registered agents
server.get('/agents', async (_req, reply) => {
  // We need a helper on Universe that gives us all worlds
  const allWorlds = universe.getAllWorlds(); // ← assume this returns a Map<string, WorldModel>

  const result: Record<string, any> = {};

  for (const [worldId, world] of allWorlds.entries()) {
    // Grab the registry that owns the agents in this world
    const registry = world.getAgentRegistry();
    const agents = registry.agents(); // ← assume this returns an array of Agent

    // Build a lightweight representation of each agent
    result[worldId] = agents.map((a) => ({
      id: a.id,
      name: a.name,
      capabilities: a.capabilities,
      state: a.state, // optional, whatever you expose
    }));
  }

  reply.send(result);
});

// Create session
server.post('/sessions', async (req, reply) => {
  const { worldId } = req.body as { worldId?: string };


  const wid = worldId ?? 'default';
  const world = universe.getWorld(wid);
  const stream = universe.getStream(wid);

  const sid = uuidv4();
  const session: Session = { id: sid, agentId: "unassigned", worldId: wid, world, stream, dispatcher: null };
  sessions.set(sid, session);
  reply.send({ sessionId: sid });
});

// Tool call
server.post('/sessions/:sessionId/tool-calls', async (req, reply) => {
  const { sessionId } = req.params as { sessionId: string };
  const session = sessions.get(sessionId);
  if (!session) {
    reply.status(404).send({ error: 'session not found' });
    return;
  }
  const call = req.body as any;
  if (!session.dispatcher) {
    reply.status(404).send({ error: 'no tool dispatcher found, you need to register an agent for this session' });
    return
  }
  const result = await session.dispatcher.dispatch(call);  // ← await!
  reply.send(result);
});

// Event stream
server.get('/sessions/:sessionId/events', async (req, reply) => {
  const { sessionId } = req.params as { sessionId: string };
  const session = sessions.get(sessionId);
  if (!session) {
    reply.status(404).send({ error: 'session not found' });
    return;
  }
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  const handler = (event: any) => {
    const data = JSON.stringify(event);

    reply.raw.write(`data: ${data}\n\n`);
  };
  const unsub = session.stream.subscribe(handler);

  reply.raw.on('close', () => {
    unsub();
    reply.raw.end();        // ensure no dangling writes
  });

  setTimeout(() => {
    unsub();
    reply.raw.end();
  }, 5000); // close after 5 s (adjust as needed)
});

/* ────────────────────────────────────────────────────────
   Helper that starts the server on a free port
   ──────────────────────────────────────────────────────── */
export async function startServer(
  options: { port?: number } = {}
): Promise<{ server: FastifyInstance; url: string; port: number }> {
  // Fastify v4: { address: string; port: number }
  // Fastify v3/v2: string (e.g. "127.0.0.1:3000")
  const listenResult = await server.listen({
    port: options.port ?? 0,
  }) as string | { address: string; port: number };

  // Normalize the result to always have a port number
  let actualPort: number;

  if (typeof listenResult === 'string') {
    const match = listenResult.match(/:(\d+)$/);
    actualPort = match ? parseInt(match[1], 10) : 0;
  } else {
    // At this point TypeScript knows listenResult is the object form
    actualPort = listenResult.port;
  }

  const url = `http://localhost:${actualPort}`;
  return { server, url, port: actualPort };
}

/* exported default (for manual start) */
export default server;