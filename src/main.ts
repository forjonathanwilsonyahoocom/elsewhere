import * as THREE from 'three';
import { bootstrapWorld } from './world/bootstrap';
import { vec3FromThree, vec3ToThree, quatToThree } from './world/registry';
import { ExperienceStream } from './events/ExperienceStream';
import { createAgentRegistry } from './agent/AgentRegistry';
import { SemanticPerception } from './agent/Perception';
import { AgentActions } from './agent/Actions';
import { SceneGraphImpl, makeBoxMesh } from './scene/scene';
import { Mutex } from './utils/Mutex';
import { vec3, quatFromVec3 } from './world/WorldModel';

/**
 * Minimal entry / harness (§Milestone 1A step 9).
 *
 * Bootstraps the semantic world, an independent agent, and a subscribe-on-events
 * loop. It also materializes the world in a Three.js scene graph and, on each
 * tick, syncs the agent's position/orientation into the scene. This is the
 * "simple harness" the success criterion asks for: instantiate an agent, have
 * it observe, move, look, interact, and receive events + updated observations.
 */

export interface ElsewhereHarness {
  /** Run one world tick (sync agent -> scene). */
  tick(): void;
  /** Tear down subscriptions. */
  dispose(): void;
  runDemo(): Promise<void>;
}

export function createHarness(domElement: HTMLElement): Promise<ElsewhereHarness> {
  const { world } = bootstrapWorld({ worldId: 'elsewhere-1', sessionId: 'demo-session' });

  const stream = new ExperienceStream('elsewhere-1', 'demo-session');
  const registry = createAgentRegistry(stream);
  const perception = new SemanticPerception(world);
  const mutex = new Mutex()

  // Register an independent agent with its own identity, position, orientation,
  // and viewpoint (§3.1).
  const agent = registry.register({
    id: 'agent-1',
    name: 'Elsewhere Resident',
    position: vec3(0, 1.6, 6),
    rotation: quatFromVec3({ x: 0, y: 0, z: 0 }),
    viewpoint: vec3(0, 0, -1),
    capabilities: { canMove: true, canLook: true, canInteract: true, canObserve: true },
    worldId: 'elsewhere-1',
    sessionId: 'demo-session',
  });

  const actions = new AgentActions(mutex, agent, world, stream);

  // --- Three.js scene graph (rendering only) ------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(domElement.clientWidth, domElement.clientHeight);
  domElement.appendChild(renderer.domElement);

  const scene = new SceneGraphImpl(domElement);

  // Materialize a few artifacts as meshes so the scene is not empty.
  const meshSpecs: Array<{ id: string; size: [number, number, number]; color: number }> = [
    { id: 'bench', size: [2, 0.6, 0.8], color: 0x888888 },
    { id: 'statue', size: [0.8, 2.0, 0.8], color: 0xcccccc },
    { id: 'lantern-light', size: [0.1, 0.1, 0.1], color: 0xffd27f },
  ];
  for (const spec of meshSpecs) {
    const entity = world.getEntity(spec.id);
    if (entity) {
      scene.registerMesh(spec.id, makeBoxMesh(vec3(...spec.size), spec.color));
      scene.syncTransform(spec.id, vec3FromThree(vec3ToThree(entity.position)), quatToThree(quatFromVec3(entity.rotation)));
    }
  }

  // --- Subscribe-on-events loop -------------------------------------------
  const seen: string[] = [];
  const unsubscribe = stream.subscribe((event) => {
    seen.push(`${event.kind}(${event.actorId})`);
  });

  return Promise.resolve({
    // --- Demo: agent observes, moves, looks, interacts ----------------------
    async runDemo() {
      const observation = await perception.observe(agent.id);
      console.log(`[elsewhere] Agent observed ${observation.entities.length} entities: ${observation.entities.join(', ')}`);

      const lookResult = await actions.lookAt('floating-lantern');
      console.log(`[elsewhere] ${lookResult.message}`);

      const interactResult = await actions.interact('floating-lantern', 'inspect');
      console.log(`[elsewhere] ${interactResult.message}`);

      console.log(`[elsewhere] Agent received ${seen.length} events: ${seen.join('; ')}`);
    },

    tick() {
      // Sync the agent's semantic position/orientation into the scene graph.
      const q = quatToThree(agent.rotation);
      scene.camera.position.copy(vec3ToThree(agent.position));
      scene.camera.quaternion.copy(q);
      renderer.render(scene.scene, scene.camera);
    },
    dispose() {
      unsubscribe();
      renderer.dispose();
    },
  });
}

// Only auto-run when executed directly (not when imported by tests).
if (import.meta.url === `file://${import.meta.url}`) {
  const dom = document.getElementById('root');
  if (dom) {
    createHarness(dom).then(async (harness) => {
      await harness.runDemo();
      // Keep the loop alive in a browser context.
      let frame = 0;
      const loop = () => {
        frame = requestAnimationFrame(loop);
        console.log(frame)
        harness.tick();
      };
      loop();
    });
  }
}
