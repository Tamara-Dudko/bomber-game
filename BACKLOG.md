# Bomber Game backlog

20 new features, based on v1.6. None of them exists in the game yet.

**Scope:** a single-player game for desktop browsers, with no time pressure. So there are no touch controls, level timers, sudden death or local multiplayer (removed: F03, F04, F14; their IDs are not reused).

- **Priority:** P1 gives the most for the effort, P2 adds depth, P3 is ambitious or niche.
- **Size:** S (small, contained), M (several parts of the game), L (new system), XL (reworks core assumptions).
- **Basis:** a number refers to [Sources](#sources). "Idea" means my own proposal or general knowledge of the genre, not confirmed by a fetched page.

## P1

| ID | Feature | Size | Done when | Basis |
|---|---|---|---|---|
| F01 | Score and high score | S | Enemies, crates and cleared levels give points; the best score survives a reload. | 4 |
| F02 | Sound effects and mute | S | Bomb, blast, pickup, damage and level clear have sounds; the mute choice is remembered. | Idea |
| F05 | Bomb kick powerup | M | Walking into a bomb slides it until it hits a wall, crate, bomb or enemy. | 6 |
| F06 | Shield powerup | S | The next hit removes the shield instead of a life. | 3 |
| F16 | Pass-through powerup | M | Timed walking through crates or bombs. If it ends while the player is inside one, they can walk out but not into another. While inside a crate, blasts don't hurt the player. | 6 |
| F23 | Difficulty setting | M | Easy, Normal and Hard set starting lives, enemy speed and how often enemies notice bombs. | Idea |

## P2

| ID | Feature | Size | Done when | Basis |
|---|---|---|---|---|
| F07 | Hidden exit door | S | A door is under one crate and opens once all enemies are dead; entering it ends the level. | 4 |
| F08 | Pierce bomb powerup | S | Blasts pass through crates and destroy every crate in range. | 6 |
| F09 | Skull curse | M | A skull item gives one timed bad effect (slow, short range, auto-drop or reversed controls), shown in the HUD. | Idea |
| F10 | Phantom enemy | M | A new enemy type walks through crates and looks clearly different. | Idea |
| F11 | Boss fights at levels 5 and 10 | L | Each boss takes several hits, has its own attack and shows a health bar. | 2, 3 |
| F12 | Save progress and level select | M | A start menu offers Continue and any unlocked level, with defined lives and upgrades. | Idea |
| F13 | Settings and accessibility | L | Keys can be remapped; enemy types differ by shape as well as colour; animations can be reduced. | Idea |
| F21 | Line bomb powerup | S | A key places all available bombs in a row in the facing direction, without trapping the player. | Idea |
| F22 | Optional level goals | M | Untimed goals, such as losing no life or destroying every crate, give bonus points. Needs F01. | Idea |

## P3

| ID | Feature | Size | Done when | Basis |
|---|---|---|---|---|
| F15 | Bomb throw powerup | M | A carried bomb can be thrown over walls and lands on a free cell. | 3, 6 |
| F17 | Themed worlds with ice floors | L | Levels change look by world; on ice the player slides. | 2, 5 |
| F18 | Conveyor belts and warp tunnels | L | Floor tiles move or teleport entities and bombs, and enemy AI accounts for them. | Idea |
| F19 | Daily challenge | M | Everyone gets the same map and drops for a given date. | Idea |
| F20 | Battle mode against computer bombers | XL | Up to three AI opponents place bombs; the last one alive wins. | 2 |

## Groundwork (not counted in the 20)

Doing these first avoids rework.

| Task | Needed by |
|---|---|
| Item registry: drop weight, effect, reset rule and icon in one place | F05, F06, F08, F09, F15, F16, F21 |
| Input-to-action layer instead of hardcoded keys | F09, F13, F15, F21 |
| Menu screen | F12, F13, F19, F20, F23 |
| Shared storage for saved data | F01, F02, F12, F13 |
| Moving bombs (today a bomb is fixed to one cell); build with F05 | F15, F18 |
| Per-entity movement rules (what can pass what) | F10, F16 |
| Support for more than one bomber (the game assumes one) | F20 |
| Floor layer under the grid | F17, F18 |
| Seeded random numbers, with drops rolled per crate at level start | F19 |

F19 also needs F01 to be worth playing, and F22 needs it for bonus points. F07 and F11 must agree on whether boss levels have an exit. Decide whether F23 keeps separate high scores per difficulty.

## Constraints to check before starting an item

- **Drop rates:** bomb 14%, range 14%, speed 12%, life 5%, remote 5%, nothing 50%. Seven new pickups at 5% each would leave only 15% empty, and tests fix the current thresholds.
- **Crates stop blasts** and their tiles hurt nobody, so anything standing inside a crate is immune. **Decided:** the player keeps this immunity with F16. Whether the phantom enemy (F10) is immune too is still open.
- **Enemies die in one hit** and collision assumes they are smaller than a cell (F11).
- **Difficulty (F23):** basic enemies ignore bombs, so on levels 1 and 2 only lives and speed would differ.
- **Enemy limit:** eight spawn points and at most eight enemies.
- **Fast movement (F17, F18):** enemies turn only near a cell centre, so speeds well above 180 can skip turns.
- **Speed cap (F23):** enemy speed is capped at 180, so faster enemies on Hard are partly clipped at high levels.
- **Maxed items (F19):** a maxed powerup is suppressed when its crate breaks. Pre-rolled drops must keep that rule or drop it on purpose.
- **Level end (F07, F22):** a level ends when the last enemy dies, so "destroy every crate" can only be finished while an enemy is alive, unless F07 or F22 changes that.
- **Upgrades persist** through death and level changes; new timed effects must be reset in `loadLevel`. Losing a life does not call it, so each timed effect (F09, F16) also needs a rule for death.

## Known issues (not features)

- A Space press as the last enemy dies skips the Level Cleared screen.
- Hunters and dodgers can finish a step into a new blast, because they only turn at cell centres.

## Suggested order

1. Shared storage, then F01 and F02.
2. Item registry, then F06.
3. Moving bombs with F05.
4. Per-entity movement rules, then F16.
5. Menu screen, then F23.

## Sources

1. [Bomberman series](https://en.wikipedia.org/wiki/Bomberman) (general background)
2. [Super Bomberman](https://en.wikipedia.org/wiki/Super_Bomberman)
3. [Super Bomberman 2](https://en.wikipedia.org/wiki/Super_Bomberman_2)
4. [Bomberman (1983)](https://en.wikipedia.org/wiki/Bomberman_(1983_video_game))
5. [Super Bomberman R](https://en.wikipedia.org/wiki/Super_Bomberman_R)
6. [Neo Bomberman](https://en.wikipedia.org/wiki/Neo_Bomberman)
