# Elsewhere

Elsewhere is a minimal, semantic 3D environment for a single autonomous agent.
It pairs a **semantic world model** (identity, meaning, relationships) with a
**Three.js scene graph** (rendering only). The agent inhabits the world through
a small, transport-independent **tool-call surface**, and every action and world
change flows through an **experience event stream**.

The guiding principle is *inhabitation, not manipulation*: the agent perceives
and acts with intent, but Milestone 1A does not include vision, physical
manipulation, or multi-agent systems.

## Milestone 1A — Agent Inhabitation

Milestone 1A materializes the seams and proves the core loop:

1. **A minimal environment** — a place (the garden), a few artifacts (lantern,
   bench, statue), and a light, registered in the semantic world model.
2. **Relationships** — `contains`, `supports`, `visibleFrom`, `interactsWith`
   give the world meaning and make `observe()` return meaningful context.
3. **An independent agent** — its own identity, position, orientation, viewpoint,
   and interaction state.
4. **Perception** — `observe` (structured environment), `inspect` (single
   entity), and `captureView` (raw visual stub).
5. **Actions** — `moveTo`, `lookAt`, `approach`, `interact`, returning structured
   results and emitting events.
6. **Experience events** — every action and world change is emitted as a
   well-formed, identifiable `ExperienceEvent`.
7. **Tool-call surface** — a stable schema (`observe`, `inspect`, `capture_view`,
   `move_to`, `look_at`, `approach`, `interact`).
8. **Entry harness** — `src/main.ts` bootstraps the world, agent, and a
   subscribe-on-events loop, and materializes the scene in Three.js.

## Architecture

```
                 ┌────────────────────────────┐
   Tool calls ──▶│   tools.ts (dispatch)      │
   (AgentToolCall)│  observe/inspect/...      │
   ─────────────▶│                            │
                 │   AgentActions             │  moveTo/lookAt/approach/interact
                 │   └─▶ ExperienceStream ──▶ │  (events)
                 │                            │
   WorldModel ◀──┤   SemanticPerception ◀─────┤
   (authoritative)│                            │
   entities/rels  └────────────────────────────┘
        │  scene ↔ semantic bridge (registry.ts)
        ▼
   SceneGraph (Three.js) — rendering only
```
*Milestone 1A.2 – Agent Inhabitation*:

> **Spatial occupancy** – The world model now tracks which space an entity occupies via an `occupies` relationship.  This allows the agent to reason about “where” things are without embedding position data in the entity itself.


### Layered modules

| Module | Responsibility |
| --- | --- |
| `src/world/WorldModel.ts` | Authoritative semantic model: entities, relationships, spatial math. Holds **no** Three.js objects. |
| `src/world/Relationships.ts` | Relationship kinds, validation, canonical keys. |
| `src/world/registry.ts` | One-way scene ↔ semantic conversion helpers. |
| `src/world/bootstrap.ts` | Populates a minimal environment (place, artifacts, light). |
| `src/events/ExperienceStream.ts` | Well-formed experience event stream + UUID7 generator. |
| `src/agent/Agent.ts` | Agent identity, state, capabilities. |
| `src/agent/AgentRegistry.ts` | Register/list/remove agents. |
| `src/agent/Perception.ts` | `observe`, `inspect`, `captureView`. |
| `src/agent/Actions.ts` | `moveTo`, `lookAt`, `approach`, `interact`. |
| `src/agent/tools.ts` | Transport-independent tool-call surface. |
| `src/scene/scene.ts` | Three.js scene graph (rendering only). |
| `src/main.ts` | Entry harness: bootstrap, agent, subscribe-on-events loop. |

## Design principles

- **Semantic model is authoritative** for identity and meaning; the scene graph
  is authoritative for rendered geometry. The bridge converts between them but
  never the reverse.
- **Multimodal perception** — three distinct interfaces (`observe`, `inspect`,
  `captureView`), never collapsed into one.
- **Actions return structured results**, never raw scene mutation.
- **Events are the seam to memory** — Elsewhere *produces* well-formed
  experiences; it does not store episodic memory.

## Getting started

## Universe

The **Universe** is the top‑level construct that groups one or more **Worlds**.  Each world has its own `WorldModel` and `ExperienceStream`.  The `Universe` class in `src/universe/Universe.ts` is responsible for:

- Bootstrapping a default world at startup.
- Creating new worlds (or cloning an existing one).
- Providing lookup for a world or its event stream by id.
- Listing all known worlds.

This allows the server to expose multiple isolated semantic worlds while
sharing a single runtime.


```bash
npm install      # install dependencies (three, vite, vitest, typescript)
npm run build    # type-check and bundle with esbuild
npm test         # run the vitest suite
npm run preview  # serve the built app locally
```

## Tests

The test suite (`test/*.test.ts`) covers:

- `world-model.test.ts` — entity/relationship registration, spatial math, bootstrap.
- `agent.test.ts` — agent identity/state, registry, event emission.
- `perception.test.ts` — observe/inspect/captureView semantics.
- `actions-tools.test.ts` — the full observe → act → observe cycle, including the
  agent observing, moving toward an entity, looking at it, interacting with it,
  and receiving the resulting events and updated observations.
- `registry-sync.test.ts` — the scene ↔ semantic sync boundary.
