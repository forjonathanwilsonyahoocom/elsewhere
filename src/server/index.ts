import Fastify, { FastifyInstance } from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import { bootstrapWorld } from '../world/bootstrap';
import { AgentRegistry, createAgentRegistry } from '../agent/AgentRegistry';
import { AgentActions } from '../agent/Actions';
import { ExperienceStream } from '../events/ExperienceStream';
import { createToolDispatcher } from '../agent/tools';
import { WorldModel } from '../world/WorldModel';
import { Mutex } from '../utils/Mutex';
import { SemanticPerception } from '../agent/Perception';
import { AgentOptions } from '../agent/Agent';

// Helper to subscribe a session to a specific agent's events
subscribeToAgent(sessionId: string, agentId: string): boolean {
  const session = sessions.get(sessionId);
  if (!session) {
    console.error(`Session ${sessionId} not found.`);
    return false;
  }
  const agent = registry.get(agentId);
  if (!agent) {
    console.error(`Agent ${agentId} not found.`);
    return false;
  }
  // The stream already handles all actor events globally. This function primarily
  // verifies the existence of both the session and the agent.
  return true;
}

const sessions = new Map<string, Session>();
export const registry: AgentRegistry = createAgentRegistry(); // global registry for agents

export const server: FastifyInstance = Fastify({ logger: false });

/**
 * POST /agents
 *
 * Body:
 *   {
 *     name: string,            // optional; defaults to a UUID‑derived name
 *     capabilities?: string[], // optional; defaults to ['movable','inspectable']
 *   }
 *
 * Response:
 *   { id: string, name: string, capabilities: string[] }
 */
server.post('/agents', async (req, reply) => {
  const { name, capabilities, worldId } = req.body as Partial<AgentOptions>;

  // Build a minimal spec – the registry will fill defaults
  const spec: AgentOptions = {
    id: uuidv4(),
    worldId: worldId ?? 'w',
    name: name ?? `Agent-${uuidv4().slice(0, 6)}`,
    capabilities: capabilities ?? { canMove: true, canLook: true, canInteract: true, canObserve: true },
    // Other fields are optional and get defaulted by `createAgentRegistry`
  };

  // Register and return
  const agent = registry.register(spec);

  reply.send({
    id: agent.id,
    name: agent.name,
    capabilities: agent.capabilities,
  });
});



// List agents
server.get('/agents', async (_req, reply) => {
  reply.send({ agents: registry.agentIds() });
});

// Create session
server.post('/sessions', async (req, reply) => {
  const { agentId, worldId } = req.body as { agentId?: string; worldId?: string };

  if (!agentId) {
    reply.status(400).send({ error: 'agentId required' });
    return;
  }
  const agent = registry.get(agentId);
  if (!agent) {
    reply.status(404).send({ error: 'agent not found' });
    return;
  }
  const wid = worldId ?? 'default';
  const { world } = await bootstrapWorld({ worldId: wid, mutex: new Mutex() }); // Await bootstrap
  const stream = new ExperienceStream(wid, undefined);
  const mutex = new Mutex();
  // Import real AgentActions for proper behavior
  const actions = new AgentActions(mutex, agent, world, stream);
  const perceptions = new SemanticPerception(world, stream)
  const dispatcher = createToolDispatcher(agent, perceptions, actions);
  const sid = uuidv4();
  const session: Session = { id: sid, agentId, worldId: wid, world, stream, dispatcher };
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
  const result = await session.dispatcher.dispatch(call);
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
  }, 5000); // close after 5 s (adjust as needed)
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