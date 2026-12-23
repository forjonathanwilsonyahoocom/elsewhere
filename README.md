# Elsewhere

Elsewhere is a minimal, semantic 3D environment for multiple autonomous agents.
It pairs a **semantic world model** (identity, meaning, relationships) with a
**Three.js scene graph** (rendering only). The agent inhabits the world through
a small, transport-independent **tool-call surface**, and every action and world
change flows through an **experience event stream**.

The guiding principle is *inhabitation, not manipulation*: the agent perceives
and acts with intent, but Milestone 1A does not include vision, physical
manipulation, or multi-agent systems.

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
