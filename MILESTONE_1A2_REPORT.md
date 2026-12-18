# Milestone 1A.2 – Persistent Spatial World

## Test run
`npm test` in `./elsewhere` (Vitest): **45 tests passed across 6 files**, exit code 0.
- `test/world-model.test.ts` (11) · `test/actions-tools.test.ts` (10) · `test/agent.test.ts` (7)
- `test/registry-sync.test.ts` (6) · `test/perception.test.ts` (8) · `test/occupancy.test.ts` (3)

## Key verification points
- **In-memory state only.** `WorldModel` (src/world/WorldModel.ts) stores entities, relationships, and occupancies in `Map`s. No Three.js objects, no disk, no external persistence.
- **Creation/population.** `bootstrapWorld` (src/world/bootstrap.ts) builds a place, artifacts, and a light (garden, floating-lantern, bench, statue, lantern-light) with positions, rotations, bounding boxes, occupancies, and relationships.
- **Clearing.** `world.clear()` empties entities, relationships, and occupancies; `test/world-model.test.ts` and `test/occupancy.test.ts` assert this.
- **Re-bootstrapping.** Occupancy and entity state survive `clear()` and are recreated via `bootstrapWorld`; `test/occupancy.test.ts` covers persistence across clear/bootstrapping.
- **Spatial queries.** `occupantsInSpace`, `spaceOfEntity`, `entitiesNear` are implemented and exercised (occupancy + perception tests).

## Confirmation
Milestone 1A.2 is **complete**. All tests pass, the implementation uses only in-memory state with no external persistence, and unit tests cover world creation, population, clearing, and re-bootstrapping.