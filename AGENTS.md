# Elsewhere — Agent of Record

> An experiment in VR. A shared virtual space you can enter with WebXR, and an
> agent can inhabit as an independent participant. Agent inhabitation is a
> **first-class architectural requirement from day one** — not a chatbot bolted
> onto a VR app later.

This file is the plan and the source of truth for how we build. Read it before
writing code.

---

## 0. The core idea

Two ways of being *in* Elsewhere:

| Who | How they are present | What they need |
|---|---|---|
| **Human** | WebXR headset / pointer, live viewpoint, hands | Movement, look, grab, drop |
| **Agent** | Independent identity + viewpoint, controlled via tool calls | Perceive, act, be perceived |

The agent is **not** a UI layer over the human's view. It is a first-class
resident of the world with its own identity, position, viewpoint, and state.
The agent's control plane is a set of **tool calls** issued by an external agent
runtime. Elsewhere never owns the agent's memory, goals, or prompts.

implement the tool interface independently of its transport.

Something like:

```text
External Agent Runtime
        |
   AgentToolCall
        |
   Tool Dispatcher
        |
   Capability Interfaces
        |
   Elsewhere
```

---

## 1. Guiding principles

1. **Separation of concerns.** The Three.js scene graph describes *how* the
   world is rendered. The semantic world model describes *what* exists, *where*,
   *what it means*, and *what can happen there*. These are related but different.
   Never make the agent's world model identical to the scene graph.
2. **Design for capability, build incrementally.** Establish every seam in the
   first milestone. Implement only what the table in §6 says to implement.
3. **The agent interacts via tools, never by reaching into Three.js.** Any agent
   capability is an explicit, named tool. There is no unrestricted access to the
   scene.
4. **Perception is multimodal by design.** Structured scene info is *one* of
   several modalities. The API must not assume structured data is enough for every
   task.
5. **Events are the seam to memory.** Elsewhere produces well-formed,
   identifiable experiences. It does **not** store episodic memory. An external
   runtime consumes the event stream.

---

## 2. Tech stack

| Concern | Choice |
|---|---|
| Language | TypeScript |
| Build / dev server | Vite |
| Tests | Vitest |
| 3D runtime | three.js (`@types/three`) |
| Agent tooling | Plain TS interfaces + a tool-call schema (see §5) |

Keep dependencies minimal. Prefer small, composable modules over a monolith.

---

## 3. The five architectural requirements

### 3.1 The agent is an independent participant

The agent has its own:

- **Identity** — a stable `id`, name, and a set of capabilities/permissions.
- **Position & orientation** — a real `Vector3` + `Quaternion` in world space.
- **Viewpoint** — a camera that represents *what the agent sees*, independent of
  any human's camera.
- **Interaction state** — what the agent is currently doing (idle, approaching,
  inspecting, acting, moving).

The rendering of the agent (a floating presence, a mesh, a marker) is an
implementation detail. Even if v1 renders it as "nothing but a presence," the
underlying architecture must support a full independent entity.

### 3.2 The environment exposes a semantic world model

Every meaningful object has a **stable identity** and an **accessible description**.
The actual Three.js objects are implementation details behind this model.

Vector3, Quaternion, and Box3 are convenient internally, but we will not expose them to the agent API

```typescript

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface BoundingBox {
  min: Vec3;
  max: Vec3;
  center: Vec3;
  size: Vec3;
}

export interface WorldEntity {
  id: string;
  name: string;
  type: string; // e.g. 'place', 'furniture', 'artifact', 'lighting'

  position: Vec3;
  rotation: Quat;
  bounds: BoundingBox; // derived from a Box3 

  properties: Record<string, unknown>;
  capabilities: string[]; // e.g. ['movable', 'inspectable', 'grabbable']
}

```
The runtime will likely communicate using JSON.

You don't want serialization and deserialization of Three.js objects becoming a recurring concern.

Internally, convert these to native Three.js objects where necessary.

**Relationships** between entities (the graph that gives the world meaning):

```typescript
export type Relationship =
  | { kind: 'contains';     subject: string; object: string }
  | { kind: 'adjacentTo';   subject: string; object: string }
  | { kind: 'connectedTo';  subject: string; object: string }
  | { kind: 'visibleFrom';  subject: string; object: string }
  | { kind: 'supports';     subject: string; object: string }
  | { kind: 'interactsWith';subject: string; object: string };
```

Because the semantic model is decoupled from Three.js, you can swap rendering
engines without breaking the agent's understanding of the world.

### 3.3 Perception is multimodal from the beginning

Three distinct interfaces. Do not collapse them into one.

```typescript
export interface WorldObservation {
  // structured environmental information about a place or region
  entities: string[];        // ids of entities in scope
  relationships: Relationship[];
  semanticSummary: string;   // human-readable context
}

export interface EntityDescription {
  entity: WorldEntity;
  detailedNotes: Record<string, unknown>;
}

export interface VisualObservation {
  // raw visual evidence (image / frame) — NOT assumed to be pre-structured
  format: 'image' | 'depth' | 'rgba' | 'points';
  width: number;
  height: number;
  data: ...;                 // implementation-defined payload
  capturedAt: number;        // timestamp
}

export interface WorldPerception {
  observe(observerId: string): Promise<WorldObservation>;
  inspect(entityId: string): Promise<EntityDescription>;
  captureView(observerId: string): Promise<VisualObservation>;
}
```

The distinction matters:
- `observe` → structured environmental information.
- `inspect` → detailed information about a single entity as it exists in the world.
- `captureView` → visual evidence (raw, not pre-interpreted).

### 3.4 Movement and interaction are capabilities

Actions are **tools**. They return structured results, never raw scene mutation.

```typescript
export type ActionResult =
  | { ok: true; applied: boolean; message: string; changes: string[] }
  | { ok: false; applied: false; message: string; reason: string };

export interface AgentActions {
  // self-actions
  moveTo(position: Vector3): Promise<ActionResult>;
  lookAt(entityId: string): Promise<ActionResult>;
  approach(entityId: string): Promise<ActionResult>;

  // environment-actions (each is an explicit permission)
  interact(entityId: string, action: string): Promise<ActionResult>;
}
```

Distinguish **self-actions** (the agent moves/looks) from **environment-actions**
(the agent touches the world). Environment actions are explicit permissions — not
unrestricted access to the scene.

### 3.5 The environment generates a meaningful event stream

Every meaningful thing that happens produces an identifiable, well-formed event.
These are **potential episodic memories** — Elsewhere does not store them, it
emits them so an external memory system can consume them.

```text
Agent entered Elsewhere
Agent observed Central Garden
Agent inspected Floating Lantern
Human moved Lantern
Agent noticed environmental change
Agent and Human visited Observatory
```

Event shape (see §5 schema). Events are the seam to memory.

---

## 4. The seam architecture

```
┌──────────────────────────────────────────────────────────────┐
│  External Agent Runtime (authoritative)                      │
│   • holds goals, memory, prompts, LLM                        │
│   • issues tool calls                                        │
└──────────────────────────────────┬───────────────────────────┘
                                   │ tool calls
┌──────────────────────────────────▼────────────────────────────┐
│  Elsewhere — Agent Control Plane (tools)                       │
│   • AgentRegistry  (identity, position, viewpoint, state)      │
│   • WorldModel     (entities, relationships — semantic)        │
│   • Perception     (observe / inspect / captureView)           │
│   • Actions        (moveTo / lookAt / approach / interact)     │
│   • EventBus       (emits experiences)                         │
└──────────────────────────────────┬────────────────────────────┘
                                   │ subscription
┌──────────────────────────────────▼────────────────────────────┐
│  Three.js Scene Graph (rendering only)                         │
│   • cameras, meshes, lights, XR input                          │
│   • does NOT hold the semantic model                           │
└────────────────────────────────────────────────────────────────┘
```

Key rules:
- The **semantic model is authoritative for entity identity, meaning, capabilities, and relationships**. It is the agent's authoritative  interface to the world.
- The **scene graph is authoritative for rendered geometry and visual state**.
- A synchronization bridge keeps the semantic model's spatial representation consistent with the rendered world.
- The agent interacts with the semantic model and perception APIs, never directly with Three.js scene objects.

### Architectural Clarifications

- An agent is a participant in the world and is represented as an occupant in the semantic world model.
- `AgentRegistry` owns agent identity and registration. `WorldModel` owns world presence, occupancy, and physical state. Registration must coordinate these responsibilities without creating duplicate sources of truth.
- Agents must be able to observe other agents through the same general perception mechanisms used to observe other world entities.
- Observation, inspection, and perception-stream selection are distinct capabilities:
  - **Observe:** discover other agents and their generally observable state.
  - **Inspect:** request additional observable details about a particular agent.
  - **Select perception stream:** access another agent's perceptual output through an appropriate subscription mechanism.
- Access to another agent's perception stream does not imply unrestricted access to its private state, internal reasoning, or memory.
- Agent identity and capabilities should not be conflated with the general `WorldEntity` representation.
- Independent agents should have independent state and control. Operations on one agent must not inadvertently mutate or block another agent.
- Reuse existing event and concurrency mechanisms where possible. Do not introduce parallel infrastructure without an implementation need.
- Do not introduce human-specific concepts as part of this milestone. The result should establish a general agent participation model that can subsequently support humans and autonomous agents through different control interfaces.


## Three independent concepts

1. Intelligence (Controller)

The thing making decisions. Could be:
- An LLM.
- A human.
- A deterministic program.
- Another agent.
- A hybrid system.

Elsewhere doesn't need to know which.

2. Agent (Inhabitant)

An independently existing entity in the world.

It has:
- Identity.
- Position and orientation.
- Perception.
- Capabilities.
- State.
- Experience history.

An agent exists independently of whoever controls it.

3. Session (Access relationship)

A means of interacting with an agent.

A controller can establish sessions with multiple agents, and multiple controllers can establish sessions with the same agent.

Conceptually:

```text
       Intelligence A          Intelligence B
        (LLM)                    (Human)
          |                         |
     +----+----+                    |
     |         |                    |
  Session 1  Session 2          Session 3
     |         |                    |
     v         v                    v
   Agent A   Agent B <---------- Agent B
     |         |                    |
     +---------+--------------------+
               |
             World
```

---

## 5. Data & tool-call schema

### 5.1 Events (the memory seam)

```typescript
interface ExperienceEvent {
  id: string; //use UUID7 time including uuids 
  kind: string;

  actorType: 'agent' | 'human' | 'environment';
  actorId: string;

  targetId?: string;

  worldId: string;
  sessionId?: string;
  correlationId?: string;

  timestamp: number;

  payload: Record<string, unknown>;
}
```

Expose a simple subscribe/publish API so the runtime can attach a memory writer:

```typescript
export interface ExperienceStream {
  subscribe(handler: (e: ExperienceEvent) => void): () => void;
  emit(e: ExperienceEvent): void;
}
```

### 5.2 Tool-call schema (what the runtime calls)

The runtime issues calls against a single surface. Keep it small and extensible.

```typescript
export interface AgentToolCall {
  tool: string;                 // e.g. 'observe', 'inspect', 'move_to', 'look_at', 'approach', 'interact'
  args: Record<string, unknown>;
  session?: string;             // optional correlation id
}

export interface AgentToolResult {
  ok: boolean;
  tool: string;
  result: unknown;              // WorldObservation | EntityDescription | ActionResult | ...
  error?: string;
}
```

Add tools one at a time. The schema is stable; the tool list grows.

---
## Milestone 1A: Agent Inhabitation

**Goal:** Establish that an independent agent can inhabit, perceive, and act within a Three.js world without requiring an LLM or external agent runtime.

1. Create a minimal Three.js environment.
2. Establish the semantic world model and register a small set of entities.
3. Instantiate an independent agent with its own identity and state.
4. Give the agent an independent position, orientation, and viewpoint.
5. Implement perception APIs allowing the agent to observe the environment and inspect individual entities.
6. Implement basic agent actions: movement, orientation, and interaction intent.
7. Emit structured experience events for agent actions and resulting world changes.

## Milestone 1A.2: Persistent Spatial World
**Goal:** Establish a persistent world model whose spatial state exists independently of application runtime, agent instances, external controllers, and rendering systems.
1. Establish persistent world identity.
2. Introduce first-class spatial domains (spaces).
3. Support spatial coordinates relative to individual spaces.
4. Establish persistent spatial occupancy for entities and agents.
5. Support spatial queries across all occupants within a space.
6. Support explicit relationships between spaces, including visibility and traversal connections.
7. Ensure movement updates authoritative spatial occupancy.
8. Ensure world and occupancy state survive runtime termination and reconstruction.
9. Keep persistence and spatial authority independent of Three.js.
Non-goals
- Distributed simulation.
- Physical collision or physics.
- Complete geometric representation of spaces.
- Full geographic information systems.
- Multi-world federation.
- Agent connectivity and external sessions.
- Autonomous inhabitants.
Success criterion
A world can be created, populated with spaces, entities, and agents, modified through spatial actions, shut down, and reconstructed with its spatial state intact.

No agent runtime or Three.js scene needs to be running for that state to exist.

## Milestone 1A.5: Agent Connectivity

Goal: Establish a generic, externally accessible interface through which independent controllers can interact with persistent agents inhabiting an Elsewhere world, without requiring a specific agent runtime, framework, or integration.
1. Establish agent identity independently of external controllers.
2. Introduce sessions as persistent access relationships between controllers and agents.
3. Expose agent state and perception through a generic interface.
4. Expose agent capabilities through a structured action interface.
5. Support multiple agents per controller.
6. Support multiple independent sessions referencing the same agent, with shared agent state and identifiable action provenance.
7. Preserve experience events and action provenance across external interactions.
8. Establish predictable behavior for concurrent actions.
9. Demonstrate interaction using a generic HTTP/JSON npm client like fetch, without an LLM.
Non-goals:
- LLM integration.
- MCP implementation.
- Agent orchestration.
- Autonomous planning.
- Controller-specific SDKs.
- Sophisticated multi-controller arbitration

**Success criterion:** A test or simple harness can instantiate an agent, have it observe the world, move toward an entity, look at it, interact with it, and receive the resulting events and updated observations.

## Milestone 1B.2: Multiple independent agents 
1. establish that multiple agents can each register a session 
2. agent registration causes entry into the world as an occupant
3. perception includes occupant agents for observe and inspect
4. 2 or more agents can occupy the world, observe and inspect each other
5. agent A can inspect B and discover agent B position
6. agent should be able to select another agents perception stream


**Success criterion:** A test can instantiate multiple agents, have them independently observe the world, inspect each other and move towards each other

### Required integration scenario:
1. Instantiate two independent agents in the same world.
2. Register both agents and verify that both become world occupants.
3. Move Agent B to a known location.
4. Have Agent A observe the world and discover Agent B.
5. Have Agent A inspect Agent B and discover its current position.
6. Have Agent A select Agent B's perception stream.
7. Move Agent A toward Agent B's location.
8. Verify that both agents independently retain their state and that the semantic world model reflects their resulting positions.


**Success criterion:** A test can instantiate multiple agents, have them independently observe the world, inspect each other and move towards each other

### Architectural Clarifications (Updated)
- An agent is a participant in the world and is represented as an occupant in the semantic world model.
- `AgentRegistry` owns agent identity and registration. `WorldModel` owns world presence, occupancy, and physical state. Registration must coordinate these responsibilities without creating duplicate sources of truth.
- Agents must be able to observe other agents through the same general perception mechanisms used to observe other world entities.
- Observation, inspection, and perception-stream selection are distinct capabilities:
  - **Observe:** discover other agents and their generally observable state.
  - **Inspect:** request additional observable details about a particular agent, including position, rotation, and viewpoint.
  - **Select perception stream:** access another agent's perceptual output through an appropriate subscription mechanism.
- Access to another agent's perception stream does not imply unrestricted access to its private state, internal reasoning, or memory.
- Agent identity and capabilities should not be conflated with the general `WorldEntity` representation.
- Independent agents should have independent state and control. Operations on one agent must not inadvertently mutate or block another agent.
- Reuse existing event and concurrency mechanisms where possible. Do not introduce parallel infrastructure without an implementation need.
- Do not introduce human-specific concepts as part of this milestone. The result should establish a general agent participation model that can subsequently support humans and autonomous agents through different control interfaces.


## Milestone 1B.5: Human and Machine Agent Coexistence

**Goal:** Establish that humans and autonomous agents are participants in the same world, represented through a common agent model but operating through different perception and control interfaces.

1. **Represent humans as agents.**
   - Humans are registered in the AgentRegistry, like autonomous agents.
   - Human and machine agents share the same world presence, identity, and interaction model.
   - Differences in agent type do not require separate world representations.

2. **Introduce alternate control interfaces.**
   - Add WebXR entry and a minimal human viewpoint.
   - Allow a human agent to navigate and interact with the environment through WebXR.
   - Preserve autonomous agent control through its existing perception and action interfaces.

3. **Support shared world interaction.**
   - Allow both human and machine agents to interact with world objects.
   - Synchronize changes between control interfaces, the rendering layer, and the semantic world model.
   - Ensure actions from either agent type produce consistent world-state changes.

4. **Support cross-agent perception.**
   - Allow autonomous agents to observe and inspect human agents.
   - Allow human agents to perceive other agents and relevant world state.
   - Keep agent viewpoints independent while sharing the same underlying world.

5. **Emit structured events.**
   - Emit events for relevant agent actions and environmental changes.
   - Make human actions and their resulting world-state changes available to autonomous agents through the existing observation model.

6. **Verify coexistence.**
   - Verify that a human and one or more autonomous agents can inhabit the same world.
   - Verify that each can independently perceive, navigate, and interact.
   - Verify that actions from either control interface are reflected consistently in shared world state.
   
**Success criterion:** A human and agent can occupy the same environment, independently navigate and observe it, and see each other's actions reflected in the shared world.

## Milestone 2: Connect inference-backbone

**Goal:** Connect Elsewhere to an external agent runtime, using inference-backbone as the initial implementation.

Elsewhere provides the world, perception, actions, and experience events. The external runtime provides the agent's reasoning, planning, goals, prompts, and memory.

| Feature | Decision |
|---|---|
| Semantic world model | ✅ Implement |
| Independent agent identity | ✅ Implement |
| Independent viewpoint | ✅ Implement |
| Perception API | ✅ Implement |
| Action API | ✅ Implement |
| Episodic experience event stream | ✅ Implement |
| Incremental planning | ✅ Implement minimally; provide a planner hook receiving current state and relevant events |
| Neighborhood-based context | 🟡 Design for it; `observe` returns scoped entities and relationships |
| Vision integration | 🔧 Design for it; initially provide a `captureView` stub |
| Multiple agents | 🔧 Design for it; use an ID-based agent registry |
| Agent memory | ⛔ External runtime remains authoritative |
| Prompt and reasoning state | ⛔ External runtime remains authoritative |

**Deliverables:**

1. A working Vite + Vitest + TypeScript project scaffold.
2. A semantic world model and relationship system, populated with a minimal environment containing a place, a few artifacts, and a light.
3. An agent registry supporting independent identity, position, orientation, viewpoint, and interaction state.
4. A perception API:
   - `observe`: Return a scoped representation of the agent's surroundings.
   - `inspect`: Return detailed semantic information about an entity.
   - `captureView`: Provide a placeholder visual observation, establishing the interface for future image-based perception.
5. An action API:
   - `moveTo`
   - `lookAt`
   - `approach`
   - `interact` (initially records intent and emits an event rather than manipulating objects).
6. A structured experience event stream for agent actions, human actions, and relevant environmental changes.
7. A transport-independent tool-call interface that an external runtime can invoke.
8. Tests covering the interfaces and synchronization boundaries between the world model, rendering layer, perception, actions, and events.
9. A minimal WebXR entry point for human access to the environment.

**Explicitly out of scope:**

- Integration with a real vision model.
- Full object manipulation and physics-driven interaction.
- Room rearrangement or world creation.
- Multi-agent coordination.
- Persistent agent memory or internally managed episodic knowledge.
- LLM-driven planning or autonomous behavior within Elsewhere.

These capabilities may be introduced in later milestones without changing the fundamental separation between the world and the external agent runtime.
---

## 7. Suggested directory layout

```
elsewhere/
├── AGENTS.md            # this file
├── package.json
├── tsconfig.json
├── vite.config.ts
├── index.html
├── src/
│   ├── main.ts          # app bootstrap / entry
│   ├── xr/
│   │   └── webxr.ts     # human entry (WebXR) — minimal
│   ├── world/
│   │   ├── WorldModel.ts        # entities + relationships (semantic)
│   │   ├── Relationships.ts     # relationship types + helpers
│   │   └── registry.ts          # scene <-> semantic registration bridge
│   ├── agent/
│   │   ├── Agent.ts             # identity, position, viewpoint, state
│   │   ├── AgentRegistry.ts     # multiple agents by id
│   │   ├── Perception.ts        # observe / inspect / captureView
│   │   ├── Actions.ts           # moveTo / lookAt / approach / interact
│   │   └── tools.ts             # tool-call surface for the runtime
│   ├── events/
│   │   └── ExperienceStream.ts  # subscribe / emit
│   └── scene/
│       └── scene.ts            # THREE scene graph (rendering only)
└── test/
    ├── world-model.test.ts
    ├── agent.test.ts
    └── perception.test.ts
```

---

## 8. What NOT to do (guardrails)

- ❌ Don't let the agent reach into the Three.js scene directly.
- ❌ Don't store episodic memory inside Elsewhere.
- ❌ Don't build the semantic model *as* the scene graph.
- ❌ Don't collapse the three perception methods into one.
- ❌ Don't give the runtime unrestricted scene access.
- ❌ Don't implement vision, manipulation, or multi-agent now.

---

## 9. Roadmap (after this milestone)

- **M1 (this file):** all seams above.
- **M2:** real `captureView` (frame extraction), neighborhood context queries,
      a minimal planner hook.
- **M3:** object manipulation as an explicit tool + permission model.
- **M4:** multiple agents, coordination, shared viewpoints.
- **M5:** vision integration (vision model over `VisualObservation`).
- **M6:** richer episodic memory via the external runtime (Elsewhere stays a
      producer, never a store).

---

## 10. How to work on this

1. Read this file top to bottom before coding.
2. Keep the **seams** clean — that is the product.
3. Prefer tiny, testable modules.
4. When tempted to "just do it in the scene," stop and ask: *which seam should
   this go through?*
5. Run the test suite (`npm test`) after meaningful changes.
