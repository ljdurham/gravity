# Level 0: First Orbit

A complete, short level with a start and an end: one black hole, one injector, three collectors and a fixed supply of material. It turns the "Level 0" testing notes in [notes.txt](notes.txt) into something buildable.

**[proposed]** marks a rule or number that isn't in the notes and needs checking in play.

## The goal

Fill all three collectors before the supply runs out. The black hole wears down whatever comes near it, so the player has to build clumps and get them clear.

## Layout

World 1600 × 900, no internal walls.

```
+--------------------------------------------------------------+
|                                                              |
|   [Copper]                                         [Slag]    |
|                                                              |
|                                                              |
|                              (@)                             |
|                                                              |
|                                                              |
|                                                    [Ice]     |
|                               >>>                            |
+--------------------------------------------------------------+
```

| Element | Position | Settings |
|---|---|---|
| Black hole `(@)` | (800, 450) | GM 3e6; horizon and three proximity rings as in the current prototype |
| Injector `>>>` | (800, 790) | Fires to the right at 50 units/s |
| Copper collector | (180, 150) | Minimum clump 10, quota 24 |
| Ice collector | (1420, 750) | Minimum clump 8, quota 14 |
| Slag collector | (1420, 150) | Minimum clump 12, quota 20 |

Minimum and quota are both in **mass**, the number shown on a clump. A collector ignores clumps below its minimum.

Material leaves the injector on an orbit that dips into the rings. Left alone, it gets worn down and never reaches a collector.

## Material supply

The injector holds a fixed queue of **19 packets**. Each launch sends the next one.

| Material | Grains per packet | Mass per grain | Packets | Total mass | Quota | Can lose |
|---|---|---|---|---|---|---|
| Copper | 6 | 1.0 | 8 | 48 | 24 | about half |
| Ice | 6 | 0.8 | 6 | 28.8 | 14 | about half |
| Slag | 5 | 1.6 | 5 | 40 | 20 | half |

No single packet reaches its collector's minimum, so **every delivery needs at least two packets of the same material merged**.

### Launch order

| # | Material | What it teaches |
|---|---|---|
| 1–2 | Copper, Copper | Merge two packets, then deliver the clump |
| 3–4 | Ice, Copper | Keep materials apart: Copper and Ice repel |
| 5–6 | Slag, Ice | The third material; Ice clings to Slag |
| 7–12 | Copper, Slag, Ice, Copper, Slag, Copper | Hold one material while working another |
| 13–16 | Ice, Copper, Slag, Ice | Recover from losses |
| 17–19 | Copper, Slag, Ice | Last chance |

As one line: `C C I C S I C S I C S C I C S I C S I`

The HUD shows the next three packets, so the player can decide when to launch.

## Controls

| Action | Mouse | Touch | Cost |
|---|---|---|---|
| Pull | Hold left button | Hold one finger | Free |
| Push burst | Right click | Push toggle, then tap | 4 energy |
| Black hole off | Double-click | Double-tap | 10 energy **[proposed]** |
| Launch next packet | Launch button or Space | Launch button | Free |

### Push burst

A single strong kick on right click, not a held force. It is for breaking material off the black hole.

- Every body within 150 units is thrown directly away from the pointer at up to 300 units/s, fading towards the edge of that radius. **[proposed]**
- Bodies caught in the burst ignore the black hole for 1 s: no gravity and no bites. **[proposed]**
- It affects only what it catches. The rest of the field carries on as normal.

### Black hole off

The black hole's gravity and bites stop everywhere for 2 s. It costs more than a push because it saves the whole field.

### Launching

- The player chooses when to launch, so they can wait until similar material is in range.
- There is at least 1 s between launches.
- If nothing is launched for 20 s, the next packet fires by itself, so the level always ends. **[proposed]**

## Energy

| Rule | Value |
|---|---|
| Starting energy **[proposed]** | 24 |
| Maximum **[proposed]** | 40 |
| Earned per mass delivered **[proposed]** | Copper 1, Ice 1.5, Slag 2 |

An action the player can't afford does nothing, and the energy bar flashes.

## Start and end

**Start.** A title card shows the three quotas and the controls. The field is empty, and nothing moves until the player presses **Start**. The first packet waits for the launch button.

**Win.** All three quotas are filled. The level ends at once.

**Lose.** Either of these:

- A quota can no longer be met: what has been delivered, plus that material in the field and in the queue, is less than the quota.
- 60 s have passed since the last packet launched.

**End screen.** Result, time taken, mass delivered and lost per material, energy spent, and **Retry**.

The quickest early warning is the first losing rule, so the HUD shows each material's remaining supply next to its quota.

## Doing nothing must not win

I ran this layout and queue through the current sim with no steering:

| Test | Runs | Wins | Collectors filled |
|---|---|---|---|
| Steady launch every 0.5 to 20 s | 13 | 0 | None |
| Random launch timings | 200 | 0 | None |

The runs included merging, pair rules, mass pull and black-hole bites, with each packet injected as a line of grains 5 units apart.

This depends strongly on the injector speed. At 60 and 75 units/s some runs filled a collector by luck. **Repeat the test after changing the injector, the black hole or a collector.**

**Not yet tested:** whether a player can win. Push, energy and the win and lose rules don't exist yet. If it proves too hard, lower the quotas first, because that doesn't affect the table above as much as moving things does.

## What the prototype needs

Already there: merging, the black hole and its rings, pull, collector minimum size and mass labels.

To build:

1. Load this level in place of the current one.
2. Injector with a packet queue, launch button and next-three preview.
3. Push burst, replacing the held right-click push.
4. Energy: earning, spending and the bar. Black hole off changes from free, 1 s, to 10 energy, 2 s.
5. Collector quotas with progress display, and a white ring on clumps big enough to collect.
6. Start screen, win and lose checks, end screen and retry.

Mass labels currently appear only on fairly large clumps. This level asks the player to compare mass with a minimum, so lower the label threshold if clumps near 8 to 12 show no number.

## Questions to answer in play

- Does the push burst feel clearly different from pull?
- Is 4 energy a fair price, and do players still have energy when they need it?
- Do players wait to line packets up, or just launch as fast as they can?
- When a run is lost, is it clear why?
