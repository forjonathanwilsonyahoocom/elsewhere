
## 1.  Design memo – `doc/occupancy-design.md`

> **Purpose**  
>  The semantic world model must keep track of *where* an entity is located, without tying that information to the rendering engine.  
> 
> **Chosen model**  
>  *Occupancy* is a **separate world‑level relationship** (`kind: 'occupies'`) that links an entity (`subject`) to a space (`object`).  
>  - **Why separate?**  
>    * Keeps the entity definition free of positional data (entities can be “dormant” or just metadata).  
>    * Allows a single space to host multiple occupants (e.g., a room, a container, a portal).  
>    * Supports future features such as portals, stored objects, and dormant agents without changing the entity schema.  
>  - **Fields**  
>    * `subject` – entity id that occupies the space.  
>    * `object` – space id that is being occupied.  
>    * Optional `position` / `rotation` – local pose relative to the space.  
>  - **Performance**  
>    * Occupancies are stored in a `Map<string, Occupies>` keyed by `occupies:<subject>:<object>`.  
>    * Queries (`occupantsInSpace`, `spaceOfEntity`) are O(n) over the occupancy set, which is acceptable for the current scale and can be replaced with an index later if needed.  
>  - **Persistence**  
>    * Occupancies are part of the `WorldModel` state and are cleared on `clear()`; they survive a bootstrap because the bootstrap recreates them.  
>  - **Future‑proofing**  
>    * The model can be extended with `contains`/`supports` semantics for nested spaces, or with a `portal` kind that links two spaces.  
>    * Because occupancy is a relationship, it can coexist with other relationship kinds without schema changes.

