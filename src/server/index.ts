import Fastify from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import { bootstrapWorld } from '../world/bootstrap';
import { AgentRegistry, createAgentRegistry } from '../agent/AgentRegistry';
import { ExperienceStream } from '../events/ExperienceStream';
import { createToolDispatcher } from '../agent/tools';
import { AgentImpl } from '../agent/Agent';
import { WorldModel } from '../world/WorldModel';
import { Mutex } from '../utils/Mutex';

// In-memory session store
interface Session {
  id: string;
  agentId: string;
  worldId: string;
  world: WorldModel;
  stream: ExperienceStream;
  dispatcher: ReturnType<typeof createToolDispatcher>;
}

const sessions = new Map<string, Session>();
export const registry = createAgentRegistry(); // global registry for agents

const server = Fastify({ logger: false });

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
  const { world } = bootstrapWorld({ worldId: wid });
  const stream = new ExperienceStream(wid, undefined);
  const mutex = new Mutex();
  const dispatcher = createToolDispatcher(agent, world, {
    observe: async (id) => ({ /* placeholder */ }),
    inspect: async (id) => ({ /* placeholder */ }),
    captureView: async (id) => ({ /* placeholder */ }),
  }, {
    moveTo: async (p) => ({ ok: true, applied: true, changes: [], reason: '' }),
    lookAt: async (id) => ({ ok: true, applied: true, changes: [], reason: '' }),
    approach: async (id) => ({ ok: true, applied: true, changes: [], reason: '' }),
    interact: async (id, action) => ({ ok: true, applied: true, changes: [], reason: '' }),
  });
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
  const result = session.dispatcher.dispatch(call);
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
  });
});

export default server;
