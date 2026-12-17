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

```typescript
import { Vector3, Quaternion, Box3 } from 'three';

export interface WorldEntity {
  id: string;
  name: string;
  type: string; // e.g. 'place', 'furniture', 'artifact', 'lighting'

  position: Vector3;
  rotation: Quaternion;
  bounds: BoundingBox; // derived from a Box3

  properties: Record<string, unknown>;
  capabilities: string[]; // e.g. ['movable', 'inspectable', 'grabbable']
}

export interface BoundingBox {
  min: Vector3;
  max: Vector3;
  center: Vector3;
  size: Vector3;
}
```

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
  history: string[];         // relevant past events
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
- `inspect` → detailed information about a single entity.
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
│  External Agent Runtime (authoritative)                       │
│   • holds goals, memory, prompts, LLM                          │
│   • issues tool calls                                           │
└──────────────────────────────────┬────────────────────────────┘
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
└──────────────────────────────────────────────────────────────┘
```

Key rules:
- The **semantic model is the single source of truth** for the agent. The scene
  graph is a *provider* that registers entities into it.
- The **scene graph is the single source of truth for rendering**. The semantic
  model is a *view* over registered entities.
- Keep a **registration bridge** that maps scene objects → `WorldEntity` and
  events → `Relationship` updates. This is where you decide what is "meaningful."

---

## 5. Data & tool-call schema

### 5.1 Events (the memory seam)

```typescript
export interface ExperienceEvent {
  id: string;              // stable, unique, monotonic
  kind: string;            // e.g. 'agent-entered', 'agent-observed', 'agent-inspected'
  actor: 'agent' | 'human';
  agentId?: string;
  targetId?: string;
  targetName?: string;
  place?: string;          // human-readable place name, when relevant
  timestamp: number;
  description: string;     // the one-line log line above
}
```

Expose a simple subscribe/publish API so the runtime can attach a memory writer:

```typescript
export interface ExperienceStream {
  subscribe(handler: (e: ExperienceEvent) => void): () => void;
  emit(e: Omit<ExperienceEvent, 'id' | 'timestamp'>): void;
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

## 6. First milestone (do this now)

| feature | decision |
|---|---|
| Semantic world model | ✅ implement |
| Independent agent identity | ✅ implement |
| Independent viewpoint | ✅ implement |
| Perception API | ✅ implement |
| Action API | ✅ implement |
| Episodic event stream | ✅ implement |
| Incremental planning | ✅ implement (minimal: a planner hook that receives state + events) |
| Neighborhood-based context | 🟡 design for it (observe returns scoped entities) |
| Vision integration | 🔧 design for it, implement later (`captureView` stub) |
| Multiple agents | 🔧 design for it (registry is id-based) |
| LLM-owned memory log | ⛔ keep external runtime authoritative |
| Prompt-based state management | ⛔ keep external runtime authoritative |

**Deliverables for this milestone:**

1. Vite + Vitest + TypeScript project scaffold, running.
2. Semantic world model + relationships, with a minimal scene of a few entities
   (a place, a couple of artifacts, a light).
3. Agent registry: identity, position, orientation, viewpoint, interaction state.
4. Perception API: `observe`, `inspect`, `captureView` (captureView returns a
   simple placeholder frame).
5. Action API: `moveTo`, `lookAt`, `approach`, `interact` (interact is a stub that
   records intent + emits an event).
6. Event bus emitting the example experience lines.
7. A tool-call surface the external runtime can call.
8. Tests covering the seams.
9. A minimal WebXR entry point so a human can enter the space.

**Explicitly NOT in this milestone:** real vision models, object manipulation,
room rearrangement, creation, multi-agent coordination, persistent memory.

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
