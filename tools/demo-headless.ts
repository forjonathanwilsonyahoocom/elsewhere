// tools/demo-headless.ts
import { Universe } from '../src/universe/Universe';
import { AgentRegistry } from '../src/agent/AgentRegistry';
import { ExperienceStream } from '../src/events/ExperienceStream';
import { SemanticPerception } from '../src/agent/Perception';
import { AgentActions } from '../src/agent/Actions';
import { createToolDispatcher } from '../src/agent/tools';
import { Mutex } from '../src/utils/Mutex';
import { vec3 } from '../src/world/WorldModel';



async function run() {

  const universe = new Universe();
  const world = universe.getWorld('demo');
  const stream = new ExperienceStream('demo', undefined);
  const registry = world.getAgentRegistry();

  const agent = registry.register({
    id: 'demo-agent',
    name: 'Demo Agent',
    worldId: 'demo',
    position: vec3(0, 1.6, 6),
    viewpoint: vec3(0, 0, -1),
  });

  const perception = new SemanticPerception(world, stream);
  const actions = new AgentActions(new Mutex(), agent, world, stream);
  const dispatcher = createToolDispatcher(agent, perception, actions);

  // Subscribe to events
  stream.subscribe(e => console.log(`[event] ${e.kind} (${e.actorId})`));

  // Demo sequence
  console.log('Observing...');
  const obs = await dispatcher.dispatch({ tool: 'observe', args: { agentId: agent.id } });
  console.log('Observe result:', obs.result);

  console.log('Moving...');
  await dispatcher.dispatch({ tool: 'move_to', args: { x: 2, y: 1.6, z: 2 } });

  console.log('Looking...');
  await dispatcher.dispatch({ tool: 'look_at', args: { entityId: 'floating-lantern' } });

  console.log('Interacting...');
  await dispatcher.dispatch({ tool: 'interact', args: { entityId: 'floating-lantern', action: 'inspect' } });

  console.log('Done.');
}

run().catch(err => console.error(err));