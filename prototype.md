# Single-level prototype spec

Space Gravity Sorter (working title).

This spec turns the design notes in [notes.txt](notes.txt) into a plan for one playable level. It builds on the physics sandbox ([sandbox.html](sandbox.html), summarised in [rule snapshot.txt](rule%20snapshot.txt)) and the project brief ([CLAUDE.md](CLAUDE.md)).

**[new]** marks a rule proposed here rather than taken from the notes, the sandbox or CLAUDE.md. Numbers for new mechanics are first guesses, to be tuned. Distances are in world units, and the sandbox's pixel values carry over one-to-one.

## 1. What the prototype must answer

1. **Control.** Is steering material with touch gravity satisfying and precise enough?
2. **Growth.** Does the minimum collector size create a worthwhile gather-and-grow step, or does aggregation do the work without the player?
3. **Economy.** Does a single energy pool create real choices between pushing now and saving for a super spawn?
4. **Routing.** Do walls, an attractor, a repellor and a consumer make interesting routes?
5. **Chaos.** Do mixed materials make the field lively, or does it feel unfair?
6. **Cost.** Do about 120 bodies on a 120 Hz step run smoothly, including in a phone browser?

Out of scope: more levels, progression, menus, art, lighting, audio, the Unity port and native mobile builds.

## 2. The game in brief

Raw material sprays out of a repelling spawner and scatters across the field. The player bends gravity directly: hold to pull material towards the pointer, or push it away at a cost in energy. Bodies of the same material merge on contact, and bigger clumps pull harder, so growth snowballs. Collectors only take clumps above a minimum size, and every delivery earns energy. Energy pays for pushes and for super spawns, which release a large burst of material at once. Walls, attractors, repellors and consumers shape the routes, and consumers eat anything small enough.

### The notes, tidied

- **Spawning:** material spawns at regular intervals around a repellor, which scatters it.
- **Player tool:** clicking or touching the field creates a strong gravity force at that point. Left click pulls and right click pushes.
- **Energy:** pushing uses energy. Collectors grant energy when they collect.
- **Super spawn:** once energy reaches a threshold, the player can trigger a super spawn that releases a lot of material at once.
- **Objective:** coalesce the material and collect it, guiding it with gravity.
- **Collectors:** only collect material above a minimum size.
- **Aggregation:** as material clumps together it gains mass and pulls harder (`a = G·M/r²`), so growth snowballs. This ties into the minimum collector size. It also ties into consumers, because a clump can grow too big to be destroyed. Keep this pull short-range so the wells still govern large-scale motion. A cap or softening may be needed to stop runaway growth.
- **Obstacles:** hard boundaries, attractors, repellors, and consumers, which attract bodies and destroy them if they are small enough.
- **Materials:** many, with widely different properties, to create chaos. Some are rare and some common, and each gives a different amount of energy when collected.
- **Difficulty and progression:** come from the material mix, the spawn ratios and the layout of the field. Level design is key and comes later.

### Where this departs from CLAUDE.md

| Topic | CLAUDE.md | Notes and this spec |
|---|---|---|
| Player's main tool | Placing, moving and tuning wells | Touch gravity at the pointer |
| Pace | Open question | Real-time |
| Material supply | A fixed set of bodies | A spawner, plus super spawns |
| Wells | The player's tools | Obstacles placed by the level |
| Win condition | All material in the correct collector | Fill each collector's quota **[new]**, because the spawner never runs out |

Update CLAUDE.md once the prototype confirms this direction.

## 3. Core loop

1. The spawner emits material, and its repellor scatters it.
2. The player gathers material with pull. Same-material bodies merge, and mass pull makes clumps snowball.
3. A clump that reaches its collector's minimum size is **ready**. The player tows or throws it to the matching collector, routing around obstacles.
4. The collector takes it, fills its quota bar and pays out energy.
5. Energy buys pushes (precise control) or a super spawn (a burst of material: faster progress, more clutter).
6. Meanwhile the field keeps filling. Too many loose bodies for too long ends the run **[new]**.

The level is won when every collector has reached its quota.

## 4. Mechanics

### 4.1 Simulation foundation

Carried over from the sandbox unchanged:

- A fixed step of 1/120 s with velocity Verlet, so runs are deterministic. The speed control changes how many steps run per frame, never the step itself.
- Every force is an acceleration, summed in one `accel()` pass. Well and zone forces don't depend on a body's own mass, so a big clump falls exactly like a small one. Pair forces are divided by mass, so heavy bodies resist being shoved.
- Wells: `a = s * GM * coupling * r_vec / (r^2 + eps^2)^1.5`. Here `s` is +1 to attract and −1 to repel, and the softening `eps` is 12.
- Body radius comes from merge history, not mass. Every spawned body is a grain of radius 2, and a merge gives `min(16, bigger + 0.5 * smaller)`. Same-material bodies also merge when within 2.5 units of touching.
- A seeded random number generator (mulberry32) for anything random.

Changes:

- **Fixed world [new].** The world is 1600 × 900 units, scaled to fit the window. The sandbox sizes the field to the window, so the same layout plays differently on different screens.
- **Wall bounce by material [new].** A wall bounce uses the lower of the wall's restitution and the material's, which is the rule bodies already use with each other. Ice banks off walls and Slag sticks to them. Wall restitution is 0.7 (the sandbox uses 0.9), so the field calms down rather than playing like pinball.
- **No gravity boundary.** The sandbox's far-field boost is removed. Planets and repellors follow the same inverse-square law at every distance.

### 4.2 Materials

The notes ask for many materials with widely different properties. Coupling differences have to stay small, though, or differential precession stops sorting anything (see CLAUDE.md). So the wide differences should come from mass, bounce, pair rules, rarity and value.

This level uses the sandbox's three materials and adds rarity and value **[new]**:

| Material | Colour | Spawn share | Mass | Coupling | Restitution | Energy per unit mass | Character |
|---|---|---|---|---|---|---|---|
| Copper | orange `#ff9a3c` | 50% | 1.0 | 1.00 | 0.50 | 1 | Common baseline; easy to gather |
| Ice | cyan `#5fd8ff` | 35% | 0.8 | 0.95 | 0.80 | 1.5 | Light and bouncy; banks off walls; shies away from Copper |
| Slag | purple `#c47bff` | 15% | 1.6 | 1.10 | 0.20 | 4 | Rare, heavy and valuable; sticky; Ice clings to it |

All three merge with their own kind. Each material also gets a `touchCoupling` **[new]**, which sets how strongly it feels the player's tool. It starts at 1.0 for all three. It is the cheapest lever if a material needs to handle differently.

### 4.3 Spawner

*Notes: material spawns regularly around a repellor and scatters.*

A spawner is a repelling well with an emitter at its centre. Every `interval` seconds it emits `batch` bodies:

```
repeat batch times:
  mat = weightedPick(level.mix, rng)
  ang = rng() * 2π
  dir = (cos ang, sin ang)
  pos = spawner.pos + emitRadius * dir
  vel = (ejectSpeed + (2 * rng() - 1) * jitter) * dir
```

The repellor then speeds the bodies up and they scatter. With the values below, bodies leave at about 220 units/s. If nobody touches them, they reach the walls in 2–4 s. Tune for that feel rather than for the raw numbers.

| Parameter | Start |
|---|---|
| Repel strength (GM) | 6e5 |
| Interval and batch | 0.5 s, 8 grains (16 grains/s) |
| Body limit | 400; the spawner pauses there |
| Emit radius | 24 |
| Eject speed | 60 ± 20 units/s |

- The spawner glows for 0.3 s before each emission, so the player can see it coming.
- The schedule is level data, so later levels can script waves, such as a Slag-rich wave every 30 s.
- **Risk: camping.** Holding pull on the spawner might catch everything as it appears, which skips the scatter entirely. Watch for this in playtests. If it dominates, add a no-touch radius of about 120 units around the spawner.

### 4.4 Touch gravity: the player's tool

*Notes: clicking or touching the field creates a strong gravity force at that point. Left click pulls, right click pushes, and pushing uses energy.*

While the button or finger is held, a temporary well sits at the pointer and follows it. Releasing removes it. Pull is free. Push costs energy for every second it is held, and does nothing at zero energy.

```
r_vec = touch.pos - body.pos;   r = |r_vec|
fade  = r < R_t ? (1 - (r/R_t)^2)^2 : 0
a    += s * GM_t * touchCoupling * fade * r_vec / ((r^2 + eps_t^2)^1.5 * m^k)
a    -= D_t * (1 - r/R_t) * (v - v_touch)          // pull only, inside R_t
```

- **Local reach [new].** The force fades to zero at `R_t`, so the player can scoop up one cluster without dragging the whole field along.
- **Drag relative to the pointer [new].** Under gravity alone, a pulled body falls through the point and flies out the other side, and only collisions bleed off its speed. So pull also damps each body's velocity relative to the velocity of the touch point. A held cluster settles on the pointer and follows it when it moves (towing). When released, the cluster keeps that velocity (throwing). Push has no drag.
- **Inertia [new].** Dividing by `m^k` makes big clumps slower to steer. At k = 0 every body responds the same way, and at k = 1 the tool acts like a force. Start at 0.5. Fixed wells stay mass-independent, so orbits and precession are unaffected.
- **Smoothing [new].** The force ramps in over 0.1 s when pressed. `v_touch` is the touch point's smoothed velocity, clamped to 400 units/s, so a fast flick can't fling everything in reach.
- **Pull is indiscriminate.** It grabs every material in reach. The skill lies in separating what you grabbed. Merging only joins like with like, and pair rules push some materials apart. Collectors accept one material each, and consumers only eat small bodies. Push is the precise tool, which is why it costs energy.
- There is one touch point at a time in this prototype.

| Parameter | Start |
|---|---|
| Strength `GM_t` | 3e6 (peaks at about 700 units/s² for a body of mass 1) |
| Softening `eps_t` | 40 |
| Reach `R_t` | 260 |
| Drag `D_t` | 2.0 /s |
| Inertia exponent `k` | 0.5 |
| Push cost | 6 energy/s |

### 4.5 Coalescence: merging and mass pull

*Notes: aggregation feedback.*

Both parts are already in the sandbox, although [rule snapshot.txt](rule%20snapshot.txt) leaves out the mass pull.

- **Merge.** Two overlapping bodies of the same material become one. Masses add, momentum is conserved, the position moves to the mass-weighted centre and the radius is recomputed. Merging is perfectly inelastic, so it bleeds off energy. Same-material clouds therefore settle into clumps, while mixed clouds keep bouncing.
- **Mass pull.** Same-material bodies within 90 units pull on each other with `a = K_agg * m_other * (1 - d/R_agg)^2 / (d^2 + 64)`, where `K_agg` is 4000 and `R_agg` is 90. Bigger clumps pull harder, so growth snowballs.
- Different materials never merge. They bounce, using the lower of their two restitutions.

Some runaway growth is the point, because collectors want big clumps. It only becomes a problem if one clump vacuums up the field without the player's help. Fixes to try, in order:

1. Do nothing at first. The fixed 90-unit range already limits growth. Radius grows with √m, so a big clump reaches less far beyond its own surface. A clump of mass 100 has a radius of 34, which leaves it about 56 units of reach.
2. Cap the mass used in the pull: `m_eff = min(m, M_cap)` **[new]**.
3. Lower `K_agg`, or make it a per-level setting.

### 4.6 Pair interactions

The sandbox has a symmetric matrix of short-range rules (attract, repel or neutral), with a range of 60 and a strength of 500, divided by mass. This level keeps the sandbox defaults:

| Pair | Rule | Effect in play |
|---|---|---|
| Copper–Ice | Repel | A mixed handful pulled together splits into separate copper and ice sub-clumps instead of a jumble, which helps the player |
| Ice–Slag | Attract | Ice clings to Slag, because they bounce with a restitution of only 0.2. Slag clumps pick up Ice hitchhikers, which end up stranded at the Slag collector unless they are pushed off first |
| Copper–Slag | Neutral | None |

### 4.7 Collectors

*Notes: collectors only collect material above a minimum size, and collecting powers the energy bar.*

In the sandbox there is one collector per material. Within its reach, a collector pulls its own material and applies drag. It collects a body whose centre enters its core, and other materials pass through.

- **Minimum mass.** A body is **ready** when its mass is at least its collector's `minMass`. A collector pulls, drags and collects only ready bodies of its own material, and everything else passes through untouched **[new]**. If it pulled in undersized bodies too, it would merge them itself and the size rule would mean nothing.
- **Payout [new].** On collection, the body's mass is added to the collector's fill and the player gains `value[mat] * m^p` energy. Start with p = 1, and try 1.2 if bigger deliveries should pay more.
- **Quota [new].** Each collector has a target fill. A full collector still accepts material for the energy, but its bar stops.

Kept from the sandbox:

- a pull of 500 units/s² at the centre, fading to 0 at a reach of 110
- drag of 1.5 /s
- a core radius of 26

Minimum masses and quotas are set per level (section 6).

### 4.8 Energy

*Notes: pushing uses energy, which collectors grant.*

- There is one bar, from 0 to 100. The player starts with 20, so push can be tried straight away **[new]**.
- Energy is only earned by collecting (section 4.7).
- It is spent on push (6/s while held) and on super spawns (50 each).

Energy is the only currency, so every push delays the next super spawn.

### 4.9 Super spawn

*Notes: once energy reaches a threshold, the player can trigger a super spawn that releases a lot of material at once.*

- A super spawn becomes available at 50 energy and costs 50. The HUD button lights up, and Space triggers it.
- The spawner releases 40 bodies over 1 s, using the level's mix.
- **Why use it:** it fills quotas faster. A dense burst also merges quickly, because mass pull works best in a dense cloud.
- **Why not:** it uses energy that could pay for pushes, and 40 extra bodies can push the field over the clutter cap.
- **Tuning rule [new]:** a burst should only pay for itself when the player handles it well. With the values here, an average burst holds about 75 energy of material (Copper 20, Ice 16.8, Slag 38.4). So it breaks even when roughly two-thirds of it is collected. Keep that ratio when changing costs or values.
- **Variant:** if it feels flat, let the player choose the burst's material.

### 4.10 Obstacles

*Notes: hard boundaries, attractors, repellors and consumers.*

**Hard boundaries.** These are the outer edge, plus straight wall segments inside the field **[new: the sandbox only has the screen edges]**. Each body collides with a segment as a circle: push the body out along the normal, then reflect its normal velocity, scaled by restitution. Gravity passes through walls, so material can be pulled against a wall but not through it.

**Attractors.** These are fixed wells that pull (the sandbox's wells), placed by the level rather than the player. The sandbox's "affects" flags can limit an attractor to certain materials. Material that reaches an attractor tends to settle into orbit. So an attractor is both a gathering spot and a trap that material has to be pulled out of. It also works as a slingshot. Over time, a mixed orbit separates into bands, because each material couples slightly differently (differential precession, from CLAUDE.md).

**Repellors.** These are fixed wells that push (the sandbox's repel flag). They act as soft walls: fast material is deflected, but slow material can be towed past with pull. The spawner is also a repellor.

**Black holes.** The level's attractors are black holes. A body touching the event horizon (`10 * sqrt(GM / 1e6)`) loses 25% of its mass and size. Three proximity rings at 2, 3 and 4 horizon radii cost 18.75%, 12.5% and 6.25%. A body pays at most once a second, and diving deeper within that second only tops up the difference, so one dive costs 25% in total. A clump with fewer than 4 merges behind it is unaffected by the rings and swallowed whole on contact. The planet-off power pauses all of this.

**Consumers [new rules].** A consumer pulls every material, like an attractor. When a body touches its core:

- if the body's mass is below `eatMass`, the body is destroyed and its mass counts as lost
- otherwise the body bounces off, with a restitution of 0.6

An optional rule, off at first: a body too big to eat loses mass for every second it touches the core, and is eaten once it shrinks below `eatMass`.

Setting `eatMass` above a nearby collector's `minMass` forces a choice: grow the clump further, or take the long way round. A consumer can also be used deliberately, because feeding it junk is one way to stay under the clutter cap.

### 4.11 Winning, losing and score

- **Win:** every collector reaches its quota.
- **Lose [new]:** there are more than 120 loose bodies for 5 s in a row (the clutter cap). Merging, collecting and consumers all lower the count, so the cap rewards coalescing. It also bounds the O(n²) pair cost. Make it switchable, so early feel tests can run without it.
- **Score:** completion time, plus the mass lost to consumers and the energy spent. Star ratings can come later.

## 5. How the mechanics pull against each other

| Choice | For | Against |
|---|---|---|
| Grow a clump bigger | Ready to collect, safe from the consumer, worth more energy | Slower to steer, and takes time while the field fills |
| Pull | Free, and gathers quickly | Grabs every material in reach |
| Push | Precise: separates clumps, knocks them free, shields a route | Costs energy, which delays the next super spawn |
| Super spawn | Fast progress; dense bursts merge quickly | Costs energy, and can trip the clutter cap |
| Use the attractor | A gathering spot and a slingshot | Holds material in orbit until it is pulled out |
| Use the consumer | Disposes of junk | Eats undersized material, including valuable Slag |
| Chase Slag | Four times Copper's energy per unit mass | Rare, carries Ice hitchhikers, and its route passes the consumer |

Behaviour to look for in playtests (expected, not yet verified):

- Pulling a mixed cloud gives a cluster in which Copper and Ice sit apart and Slag carries Ice.
- Dense clouds, such as super-spawn bursts and attractor orbits, clump without help.
- Material orbiting the attractor separates into bands over time.
- Ice banks off walls, and Slag sticks to them.

## 6. The prototype level

The level has one of each element, and each collector's route is built around a different obstacle:

- **Copper** (common, low value): top-left, on an open route near the attractor. This is the easy route.
- **Slag** (rare, high value): top-right, behind the consumer.
- **Ice** (bouncy): bottom-right, in a pocket behind a wall, which has to be entered from above. Banking off the right-hand wall helps. A repellor sits on the low route.

```
+----------------------------------------------------------------+
|                                                                |
|                                                                |
|    [Cu]                                                 [Sl]   |
|                                                                |
|                                                                |
|                                               X                |
|                                                                |
|                                                                |
|                                S                               |
|                 A                                              |
|                                                                |
|                                                                |
|                                                    #           |
|                                                    #           |
|                                      R             #           |
|                                                    #    [Ic]   |
|                                                    #           |
|                                                    #           |
+----------------------------------------------------------------+
```

Key: `S` spawner, `A` attractor, `R` repellor, `X` consumer, `#` wall, and `[Cu]`, `[Sl]` and `[Ic]` for the collectors. The world is 1600 × 900, and one character is about 25 × 50 units.

| Element | Position | Settings | Purpose |
|---|---|---|---|
| Spawner S | (800, 400) | As in section 4.3 | Sprays material in every direction |
| Attractor A | (420, 470) | GM 3e6, all materials | Gathering basin and slingshot; forms precession bands |
| Repellor R | (960, 700) | GM 1e6, all materials | Soft wall on the low route to the Ice pocket |
| Consumer X | (1180, 270) | GM 1.5e6, core radius 20, eats below mass 8 | Guards the Slag route, and eats strays sprayed up and to the right |
| Wall | (1290, 600) to (1290, 900) | Restitution 0.7 | Forms the Ice pocket |
| Copper collector | (140, 140) | Minimum mass 6, quota 60 | The easy route |
| Slag collector | (1470, 130) | Minimum mass 6, quota 30 | The consumer eats anything below 8, so a Slag clump must reach 8 or go round |
| Ice collector | (1460, 790) | Minimum mass 5, quota 40 | Material must come over the wall |

Across the level, energy starts at 20, with a maximum of 100. The clutter cap is 120 bodies for 5 s. The spawn mix is 50% Copper, 35% Ice and 15% Slag.

**Pacing check.** At 2 bodies/s, the spawner releases about 60 Copper mass, 34 Ice mass and 29 Slag mass per minute. A player who delivers half of it fills all three quotas in 2–2.5 minutes. With learning time added, a first run should take 3–5 minutes.

**Size check.** A single body has a radius of about 5, a mass-6 clump about 9, and a mass-8 clump about 10.5. These differences are small on screen, which is why the size gauges in section 7 matter.

## 7. Controls, HUD and feedback

| Action | Mouse and keyboard | Touch (phone browser) |
|---|---|---|
| Pull | Hold the left button | Hold one finger |
| Push | Hold the right button | Switch the HUD toggle to Push, then hold |
| Super spawn | Space, or the HUD button | HUD button |
| Pause | P or Esc | HUD button |
| Restart | R | HUD button |
| Debug panel | D | None |

The HUD has:

- quota bars for each collector (top-left)
- a timer (top-centre)
- a clutter meter (top-right), which turns red near the cap and counts down when over it
- the energy bar, with a notch at the super-spawn cost, next to the super-spawn button (bottom-centre)
- the Pull/Push toggle (bottom-right, touch only)

Feedback uses cheap canvas effects, so no art is needed yet:

- Ready bodies get a thin white ring.
- Each collector shows a ghost circle the size of a minimum-mass body, so a clump can be compared at a glance. It also shows a fill arc for its quota.
- Each consumer shows a red ghost circle at its eat size. Anything smaller than the circle gets eaten.
- The touch point shows a ring at its reach. The ring is blue for pull, red for push, and grey when there's no energy to push.
- The spawner glows before each emission.
- Merging gives a small flash. Collecting gives a burst and a floating "+energy", and being eaten gives a dark puff.
- Trails work as in the sandbox.
- **Release preview (should have).** While pulling, show where the nearest ready clumps would go if released now. Look 2 s ahead, using wells only and no pair forces, which is cheap enough to run every frame. The sandbox's preview steps the whole simulation 720 times per frame, which is too slow with 100 or more bodies.

## 8. Build plan

### Where to build it

Build it in the browser, as `prototype.html` next to the sandbox, reusing the sandbox's sim core. Leave `sandbox.html` as it is for physics experiments. These rules are still guesses and are far cheaper to change in JavaScript, so port to Unity once the loop is proven. This prototype comes before CLAUDE.md's vertical slice (next step 4). It settles the rules, and the slice then adds lighting, particles and art.

### What the sandbox already provides

The sandbox already has:

- the fixed-step loop and velocity Verlet
- wells (pull, repel and material filters)
- the pair matrix, mass pull, merging and bouncing
- collectors with pull and drag
- edge walls
- the seeded random number generator
- the slider, matrix and material panels
- glow rendering and trails

Two sandbox tools become debug tools. The slingshot launch moves to Shift+drag, for setting up test situations. Dragging wells, double-clicking to add one and using the mouse wheel become an edit mode for tuning the layout, with a button that exports the level as JSON **[new]**.

### What's new

- the fixed world and scaling
- level data
- the spawner and super spawn
- the touch well
- collector minimum mass, quotas and payout
- energy
- consumers
- wall segments
- winning, losing and restarting
- the HUD and feedback
- stats and input recording

### Engineering rules

These rules keep the C# port direct and the runs repeatable:

- **Pure sim state.** Keep DOM code out of the sim, and keep every parameter in the state and level objects rather than in globals (the sandbox reads the globals `P`, `MATS`, `RULES`, `W` and `H`). The sim then maps onto `SimulationWorld`, `MaterialDef` and level assets, and can be cloned for previews and replays. The new pieces become `Spawner`, `Consumer`, `TouchWell` and `WallSegment` classes in the port.
- **Input on tick boundaries.** Sample the pointer once per sim tick and log each change as (tick, mode, x, y). The same seed and the same input log give the same run, so replays and the idle baseline (section 9) come for free.
- **Randomness only from the seeded generator**, called in a fixed order. Never call `Math.random` in sim code.
- **Stable order.** Keep iteration and removal order stable, as the sandbox already does.
- **Drag uses the pre-step velocity**, as the sandbox's collector drag does.
- **Body budget.** The clutter cap of 120 keeps each O(n²) pass to about 7,000 pairs, which is fine at 120 Hz. No spatial grid is needed yet.

### Milestones

1. **Feel:** the fixed world, wall segments, the spawner, and touch pull and push with no energy cost. Answers question 1.
2. **Loop:** minimum-size collectors, quotas, energy, the push cost and the HUD. Answers questions 2 and 3.
3. **Level:** the attractor, repellor and consumer, super spawns, and winning and losing. Answers questions 4 and 5.
4. **Ready to playtest:** a feedback pass, stats, input recording and replay, touch input and the release preview. Answers question 6.

## 9. Playtesting

Record these for each run:

- completion time
- mass delivered and lost per material
- energy earned, energy spent on push and energy spent on super spawns
- super spawns used
- merges
- peak body count
- time over the cap
- frame time

**Idle baseline [new].** Replay the level with no input for 5 minutes. Determinism makes this exact. If any quota fills on its own, that route is too easy. If the clutter cap ends the run in under a minute, the spawn rate is too high.

**Degenerate strategies to watch for:**

- Camping on the spawner with pull.
- Never pushing, which means push costs too much or does too little.
- Parking everything in the attractor's orbit and waiting for it to clump.
- Feeding everything to the consumer to stay under the cap. That's a fair tactic, but if it's the best one, the cap is too tight.
- Ignoring Slag, then spamming super spawns at the end.

**Ask players:**

- Could you tell which clumps were ready?
- Did you know why something got eaten?
- Did losses feel fair?
- Do you want another go?

**Ready to move to Unity when:**

- a first-time player finishes in 3–6 minutes and wants to play again
- every mechanic gets used
- no single strategy dominates
- 120 bodies run smoothly in a mid-range phone browser

## 10. Open questions

| Question | Options | Recommendation |
|---|---|---|
| Engine for this prototype | Browser, or straight to Unity | Browser |
| Push on touch screens | HUD toggle, two-finger hold or long press | HUD toggle first, then test the others |
| How the touch tool works | Hold and follow the pointer, or tap to drop a short-lived well | Hold and follow, which allows towing and throwing |
| What collectors accept | One material each, or anything above the minimum size | One material each, for this level |
| Lose condition | Clutter cap, timer or none | Clutter cap, switchable |
| Should heavy clumps resist the tool? | k = 0, 0.5 or 1 | Start at 0.5 and test all three |
| Super spawn contents | Level mix, player's choice or rare-rich | Level mix |
| Multi-touch | One touch point, or one per finger | One for now |

## 11. Later

**Difficulty levers** (the notes' mix, ratios and layout):

- the number and rarity of materials
- spawn rate, batch size and scripted waves
- quotas and minimum sizes
- consumer eat sizes
- the clutter cap
- the layout: walls, wells, collector positions, and wells that only affect some materials

**Materials with wide differences:**

- **Shards** never merge, so they suit collectors with no minimum size.
- **Volatile** splits in two above a mass limit, so it has to be delivered within a size window.
- **Dust** is very light. It feels the touch tool strongly but wells only weakly, so it drifts everywhere.
- **Iron** is heavy and has high coupling, so it sinks into wells.
- **Plasma** repels every other material, which makes mixed clouds hard to gather.
- **Catalyst** lets two different materials merge into a compound (from CLAUDE.md).

**Other mechanics:**

- consumers that grow as they eat
- collectors with a maximum size as well as a minimum
- collectors that take any material
- moving wells
- repellors that only affect one material, used as filter gates
