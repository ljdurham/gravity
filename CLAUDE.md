# CLAUDE.md — Space Gravity Sorter (working title)

## Project overview

A space-themed physics puzzle game built on **multi-point gravity wells** and **material-specific interactions** on a 2D plane. The game is rendered in 2D but should *appear* 3D, using simple sprites plus particles, dynamic lighting, normal maps and post-processing.

The core fantasy: the player places and manipulates gravity wells to steer, separate, merge and deliver orbiting materials. Small physical differences between materials produce emergent, readable behaviour.

**Platforms:** mobile (iOS and Android) and PC/desktop. Cross-platform is a hard requirement.

## Tech stack (current direction)

- **Engine:** Unity Personal, with the 2D URP (Universal Render Pipeline) template. Godot 4 is the fallback if Unity doesn't work out.
- **Language:** C#
- **Editor:** VS Code with Claude
- **Builds:** Android Studio (Android) and Xcode (iOS), plus a desktop build from Unity
- **Rendering features to use:** 2D Lights (point, spot, global), normal-mapped sprites, shadow casters, Particle System, Shader Graph for glow, bloom post-processing, trail renderers for orbit paths, parallax background layers

**Early prototyping:** a throwaway browser sandbox (HTML canvas and JS) to tune the feel of the physics before committing to engine code. The maths should port directly to C#.

## Core concept

### Gravity wells
- Several point-gravity wells on the plane, each pulling (or pushing) bodies with `a = G·M / r²`.
- Wells can be typed: a well may affect only certain materials, or affect them with different strengths. Some wells may repel.
- Wells are the player's main tool: placing, moving, toggling and adjusting their strength.

### Materials
Each material type has:

| Property | Meaning |
|---|---|
| `mass` | How strongly it pulls on other bodies and resists being pushed |
| `wellCoupling[wellType]` | Multiplier on how strongly it feels each well type (e.g. copper 1.00g, ice 0.95g) |
| `restitution` | Bouncy vs sticky on collision |
| `mergesWithSame` | Whether same-type bodies coalesce on contact |
| `color` / visuals | Readability: each material must be instantly identifiable |

### Interaction matrix ("periodic table")
- A matrix of pairwise rules between material types: **attract**, **repel**, **attract-and-bounce**, or **neutral**.
- **The same material coalesces**: masses add and momentum is conserved, so the merged body's orbit changes.
- Pair interactions should be **short-range**, so large-scale orbits are still governed by the wells.
- The matrix is revealed to the player gradually across levels: one material, then two that repel, then catalysts that bind others, and so on.

### Key emergent mechanic: differential precession
Materials with slightly different well coupling, starting in the same orbit, gradually drift apart because their orbits precess at different rates. A mixed cloud separates into bands, like a centrifuge. This is the natural **sorting** mechanic: patience and well placement control how fast things separate.

## Gameplay loop ideas

1. **Sort to collectors:** route each material into its matching collector. This is the primary loop.
2. **Slingshot delivery:** launch material and use gravity assists to reach a target.
3. **Purify a stream:** build a gauntlet of wells that strips contaminants from a mixed incoming stream.
4. **Build a body:** coalesce enough of one material to form a planet or star while repelling materials disrupt it.
5. **Chain reactions:** merges change mass, which changes orbits, which knocks other bodies loose.

Preferred win condition style: "all material ends up in the correct collector", rather than "achieve a stable orbit", because stable orbits are often only temporary.

## Physics implementation notes

- **Custom simulation, not engine gravity.** Unity's built-in physics assumes uniform gravity. Write the n-body and well forces ourselves and drive the transforms directly.
- **Integrator:** a symplectic method (velocity Verlet or leapfrog). **Never plain Euler**, because orbits spiral outward.
- **Fixed timestep:** the simulation must be deterministic and frame-rate independent. Run it in `FixedUpdate` or in our own fixed-step accumulator loop.
- **Determinism matters:** the same inputs must give the same outcome, so puzzles are solvable and repeatable. Avoid nondeterministic ordering and float drift sources where possible.
- **Engine collision:** Unity colliders can still be used as triggers and sensors (collectors, hazards), but movement comes from our sim.
- **Predicted path preview:** run the same simulation forward N steps and draw a dotted trajectory. This is essential for planning in a chaotic system.
- **Performance:**
  - Well forces cost O(bodies × wells), which is cheap.
  - Pairwise material interactions are O(n²). That is fine up to a few hundred bodies on mobile. Beyond that, use a uniform spatial grid, since the interactions are short-range anyway.
  - Optionally add a softening term (`r² + ε²`) to avoid singularities near wells.
- **Merging:** combine mass, conserve momentum (`v = (m1·v1 + m2·v2) / (m1 + m2)`), and grow the radius per merge. Size is deliberately not tied to mass, so sand-sized grains build visible clumps quickly (the prototype uses `min(max, bigger + grow × smaller)`).

## Running and testing the prototype

The playable prototype is [prototype.html](prototype.html) (code in `proto/`). Open it in a browser; there is no build step. It needs Node.js only for the tools below, and no packages.

- `node tools/headless.js [seconds] [seed]`: runs the sim with no input, reports body count, clump sizes, collections and step cost, and checks determinism. Run it after any sim or tuning change.
- `node tools/screenshot.js [seconds] [out.png]`: lets the game run in headless Edge, saves a screenshot and reports page errors. Use it to check visual changes.

Python is not installed.

## Design risks to keep in mind

- **Chaos vs puzzle solvability:** n-body systems are chaotic. Mitigate with determinism, limited body counts, short-range pair forces, optional light damping, and path previews.
- **Readability:** colour per material, glow or trails for velocity, and a subtle field visualisation (lines or distortion) for well strength.
- **Tuning coupling differences:** if they're too close, nothing separates; if they're too far apart, sorting is trivial. Expect heavy playtesting here.
- **Mobile performance:** budget particle counts and lighting cost; test on low-end Android early.

## Suggested architecture (Unity)

- `SimulationWorld`: owns the fixed-step loop, body list, wells and integrator. Pure C# where practical (easy to unit test, and reusable for path prediction).
- `Body`: position, velocity, mass, material reference.
- `MaterialDef` (ScriptableObject): material properties.
- `InteractionMatrix` (ScriptableObject): pairwise rules between materials.
- `GravityWell` (MonoBehaviour plus data): type, strength, position, player-editable flags.
- `TrajectoryPreview`: clones the sim state and steps it forward to draw a predicted path.
- `Collector`: trigger zone that accepts specific materials and reports level progress.
- `BodyView`: a visual-only component (sprite, trail, particles, light) that follows sim state, keeping rendering decoupled from physics.

Keep simulation logic separate from MonoBehaviours, so it can be tested headlessly and run in a forward-prediction mode.

## Next steps

1. Build a browser sandbox: draggable wells, 3 materials, an editable interaction matrix, sliders for coupling and mass, and a pause/step control.
2. Play with it to confirm the separation and merge dynamics feel good.
3. Set up the Unity 2D URP project and port the sim core to C# with a fixed-step loop.
4. Build a first vertical slice: one level of "sort to collectors" with 2 materials and 2 wells, plus lighting, particles and a trajectory preview.
5. Make test builds on Android and iOS early to catch platform issues.

## Open questions

- Final engine choice (Unity vs Godot): Unity is the current lean.
- How the player interacts with wells: place from a limited inventory, move fixed wells, or adjust strength only?
- Real-time play vs plan-then-run (set up the wells, then press play)?
- Art direction and the specific material set (names, colours, lore).
- Monetisation and distribution model.