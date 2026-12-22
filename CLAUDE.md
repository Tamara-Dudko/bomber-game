# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm test                        # run all tests (vitest, single pass)
npm run test:watch              # vitest in watch mode
npx vitest run -t "pickItemType"  # run tests matching a name pattern
npm run dev                     # start dev server at http://localhost:3000 (opens browser)
```

## Architecture

The codebase is split into two deliberate layers:

**`game-core.js`** — pure ES module, no DOM or canvas. Exports all constants (`CELL`, `COLS`, `ROWS`, `HITBOX_INSET`, timers, caps), utility functions (`buildGrid`, `dirVec`, `rectsOverlap`, `cellCenter`, `getLevelConfig`, `pickItemType`), and the `Entity` base class. Everything here is unit-testable in Node.js.

**`game.js`** — browser-only. Imports from `game-core.js` and owns the `Game` class (game loop, state machine, all entities) and inline rendering. Cannot be unit tested because it requires a canvas and DOM.

**`game.test.js`** — Vitest tests that cover `game-core.js` exports only. Tests run in Node.js with no DOM setup needed.

### Key details worth knowing

- **Hitbox vs visual size**: `Entity.size = CELL - HITBOX_INSET * 2 = 26px`. Entities are smaller than their grid cell for collision purposes; drawing methods use `entity.size` and position accordingly.
- **Grid layout**: hard walls sit at border cells and all interior cells where both row and col are even. Soft blocks fill the rest stochastically based on `softDensity`.
- **Spawn safety**: `buildGrid` pre-clears a 3-cell L-shape around every spawn point (player + all 8 enemy candidates) so entities never start inside blocks.
- **Enemy rendering**: enemies use `drawGhost`; the player uses `drawCharacter`. Both methods live inside the `Game` class in `game.js`. `dirVec` returns cardinal unit vectors (`dx`/`dy` are never both non-zero), so the pupil offset uses separate x (`r*0.09`) and y (`r*0.12`) multipliers to stay within the eye ellipse's axes.
- **Game state machine** values: `"playing"`, `"levelClear"`, `"dead"`, `"won"`, `"gameover"`.
- **Version**: defined as the constant `VERSION` in `game.js` and injected into `#version` in the DOM. The canonical version field is in `package.json`.

## Workflow Rules

**Before every change or fix:**
1. Spawn a Plan subagent to investigate the requirement and produce a step-by-step implementation plan before writing any code.
2. Unless instructed otherwise, ensure local `main` is current (`git pull origin main`) and branch from it before making changes.

**For every change or fix:**
3. Update `game.test.js` for any behavior changed in `game-core.js`. If the change is confined to `game.js` (rendering/game loop, which cannot be unit tested), state that explicitly rather than skipping silently.
4. Run `npm test` and confirm all tests pass before committing.
5. Run `/code-review` on the diff; address all confirmed findings before pushing or creating a PR.
6. Increment the minor version number in both `VERSION` in `game.js` and the `version` field in `package.json` (e.g. `1.1` → `1.2`). Major version bumps (e.g. `1.2` → `2.0`) are made only when explicitly requested by the user.
