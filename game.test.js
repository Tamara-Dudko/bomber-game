import { describe, it, expect } from "vitest";
import {
  COLS, ROWS, CELL, TILE, MAX_LEVEL, HITBOX_INSET,
  PLAYER_SPAWN, ENEMY_SPAWN_CANDIDATES,
  MAX_BOMBS, MAX_BOMB_RANGE, MAX_SPEED_MUL,
  getLevelConfig, isWallCell, buildGrid, cellCenter, rectsOverlap, dirVec, Entity,
  pickItemType, REMOTE_DURATION,
  CENTER_TOLERANCE, ENEMY_MAX_SPEED, cellKey, getEnemyRoster, enemySpeed, enemySenses,
  pickAwareEnemies, threatsFor, blastCells, dangerCells, canPassBomb, atCellCentre, chooseDirection,
  explosionTiles, lethalTiles, MAX_FRAME_DT,
  canHurt, keyAction, RESTART_DELAY, DEATH_DURATION,
  getPowerupCaps, maxedItemTypes, upgradeStats,
} from "./game-core.js";

// ---------------------------------------------------------------------------
// level-based powerup limits
// ---------------------------------------------------------------------------
const startStats = { maxBombs: 1, bombRange: 2, speedMul: 1 };

describe("getPowerupCaps", () => {
  it("rises evenly from level 1 to the overall maximums at the last level", () => {
    const caps = Array.from({ length: MAX_LEVEL }, (_, i) => getPowerupCaps(i + 1));
    expect(caps.map((c) => c.bomb)).toEqual([2, 2, 3, 4, 4, 5, 6, 6, 7, 8]);
    expect(caps.map((c) => c.range)).toEqual([3, 3, 4, 4, 5, 5, 6, 6, 7, 8]);
    expect(caps.map((c) => c.speed)).toEqual([1.15, 1.22, 1.29, 1.36, 1.43, 1.51, 1.58, 1.65, 1.72, 1.8]);
    expect(caps[MAX_LEVEL - 1]).toEqual({ bomb: MAX_BOMBS, range: MAX_BOMB_RANGE, speed: MAX_SPEED_MUL });
    expect(getPowerupCaps(MAX_LEVEL + 1)).toEqual(caps[MAX_LEVEL - 1]);
  });
});

describe("maxedItemTypes", () => {
  it("caps nothing at the start", () => {
    expect(maxedItemTypes(startStats, 1).size).toBe(0);
  });

  it("suppresses types at the level cap until the cap rises", () => {
    const atCap = { maxBombs: 2, bombRange: 3, speedMul: 1.15 };
    expect([...maxedItemTypes(atCap, 1)].sort()).toEqual(["bomb", "range", "speed"]);
    // level 2 raises only the speed cap
    expect([...maxedItemTypes(atCap, 2)].sort()).toEqual(["bomb", "range"]);
    expect([...maxedItemTypes(atCap, 3)]).toEqual([]);
  });
});

describe("upgradeStats", () => {
  it("adds one step below the cap", () => {
    expect(upgradeStats(startStats, "bomb", 1)).toEqual({ maxBombs: 2 });
    expect(upgradeStats(startStats, "range", 1)).toEqual({ bombRange: 3 });
    expect(upgradeStats(startStats, "speed", 1)).toEqual({ speedMul: 1.15 });
  });

  it("adds nothing at the cap, even if several items were lying around", () => {
    expect(upgradeStats({ ...startStats, maxBombs: 2 }, "bomb", 1)).toEqual({});
    expect(upgradeStats({ ...startStats, speedMul: 1.15 }, "speed", 1)).toEqual({});
  });

  it("stops a step at the cap", () => {
    expect(upgradeStats({ ...startStats, speedMul: 1.15 }, "speed", 2)).toEqual({ speedMul: 1.22 });
  });

  it("reaches exactly the overall speed maximum", () => {
    let player = { ...startStats };
    for (let i = 0; i < 8; i++) player = { ...player, ...upgradeStats(player, "speed", MAX_LEVEL) };
    expect(player.speedMul).toBe(MAX_SPEED_MUL);
  });

  it("leaves life and remote items alone", () => {
    expect(upgradeStats(startStats, "life", 1)).toEqual({});
    expect(upgradeStats(startStats, "remote", 1)).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// canHurt
// ---------------------------------------------------------------------------
describe("canHurt", () => {
  it("hurts a playing, vulnerable player", () => {
    expect(canHurt("playing", 5000, 1000)).toBe(true);
    expect(canHurt("playing", 1000, 1000)).toBe(true);
  });

  it("does not hurt during invulnerability", () => {
    expect(canHurt("playing", 999, 1000)).toBe(false);
  });

  it("never hurts outside play, so lives cannot go negative", () => {
    for (const state of ["lost", "won", "levelClear", "paused"]) {
      expect(canHurt(state, 5000, 0)).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// keyAction
// ---------------------------------------------------------------------------
describe("keyAction", () => {
  const ended = { msSinceEnd: RESTART_DELAY };

  it("maps the in-game keys", () => {
    expect(keyAction("playing", "Space")).toBe("bomb");
    expect(keyAction("playing", "KeyE")).toBe("detonate");
    expect(keyAction("playing", "KeyP")).toBe("pause");
    expect(keyAction("playing", "Escape")).toBe("pause");
    expect(keyAction("playing", "Enter")).toBeNull();
    expect(keyAction("playing", "ArrowLeft")).toBeNull();
  });

  it("mutes from any state", () => {
    for (const state of ["playing", "paused", "levelClear", "lost", "won"]) {
      expect(keyAction(state, "KeyM", { key: "m" })).toBe("mute");
    }
    expect(keyAction("playing", "Semicolon", { key: "M" })).toBe("mute"); // AZERTY M
    expect(keyAction("playing", "KeyM", { key: "," })).toBeNull(); // AZERTY comma
    expect(keyAction("playing", "KeyM", { key: "ь" })).toBe("mute"); // Cyrillic layout
    expect(keyAction("playing", "KeyM", { repeat: true })).toBeNull();
    expect(keyAction("playing", "KeyM", { modified: true })).toBeNull();
  });

  it("only resumes while paused", () => {
    expect(keyAction("paused", "KeyP")).toBe("resume");
    expect(keyAction("paused", "Escape")).toBe("resume");
    for (const code of ["Space", "Enter", "KeyE"]) {
      expect(keyAction("paused", code)).toBeNull();
    }
  });

  it("continues to the next level on Space or Enter", () => {
    expect(keyAction("levelClear", "Space")).toBe("nextLevel");
    expect(keyAction("levelClear", "Enter")).toBe("nextLevel");
    expect(keyAction("levelClear", "KeyP")).toBeNull();
  });

  it("restarts from either end screen", () => {
    for (const state of ["lost", "won"]) {
      expect(keyAction(state, "Space", ended)).toBe("restart");
      expect(keyAction(state, "Enter", ended)).toBe("restart");
      expect(keyAction(state, "KeyE", ended)).toBeNull();
      expect(keyAction(state, "KeyP", ended)).toBeNull();
    }
  });

  it("waits before allowing a restart", () => {
    expect(keyAction("lost", "Space", { msSinceEnd: RESTART_DELAY - 1 })).toBeNull();
    expect(keyAction("lost", "Space")).toBeNull();
    expect(RESTART_DELAY).toBeGreaterThan(DEATH_DURATION);
  });

  it("ignores held-key repeats and modifier combinations", () => {
    expect(keyAction("levelClear", "Space", { repeat: true })).toBeNull();
    expect(keyAction("playing", "Space", { repeat: true })).toBeNull();
    expect(keyAction("playing", "KeyP", { modified: true })).toBeNull();
    expect(keyAction("lost", "Enter", { ...ended, modified: true })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// getLevelConfig
// ---------------------------------------------------------------------------
describe("getLevelConfig", () => {
  it("level 1 starts with 3 enemies", () => {
    expect(getLevelConfig(1).enemyCount).toBe(3);
  });

  it("enemy count grows with level but caps at 8", () => {
    for (let l = 1; l <= MAX_LEVEL; l++) {
      const { enemyCount } = getLevelConfig(l);
      expect(enemyCount).toBeGreaterThanOrEqual(3);
      expect(enemyCount).toBeLessThanOrEqual(8);
    }
    expect(getLevelConfig(MAX_LEVEL).enemyCount).toBe(8);
  });

  it("chaseBias increases with level and caps at 0.7", () => {
    const bias1 = getLevelConfig(1).chaseBias;
    const bias5 = getLevelConfig(5).chaseBias;
    const bias10 = getLevelConfig(10).chaseBias;
    expect(bias5).toBeGreaterThan(bias1);
    expect(bias10).toBeLessThanOrEqual(0.7);
  });

  it("softDensity increases with level and caps at 0.72", () => {
    const d1 = getLevelConfig(1).softDensity;
    const d10 = getLevelConfig(10).softDensity;
    expect(d10).toBeGreaterThan(d1);
    expect(d10).toBeLessThanOrEqual(0.72);
  });

  it("enemy speed increases with level", () => {
    expect(getLevelConfig(5).enemySpeedBase).toBeGreaterThan(getLevelConfig(1).enemySpeedBase);
  });
});

// ---------------------------------------------------------------------------
// isWallCell
// ---------------------------------------------------------------------------
describe("isWallCell", () => {
  it("all border cells are walls", () => {
    for (let c = 0; c < COLS; c++) {
      expect(isWallCell(0, c)).toBe(true);
      expect(isWallCell(ROWS - 1, c)).toBe(true);
    }
    for (let r = 0; r < ROWS; r++) {
      expect(isWallCell(r, 0)).toBe(true);
      expect(isWallCell(r, COLS - 1)).toBe(true);
    }
  });

  it("interior even-row + even-col cells are walls", () => {
    expect(isWallCell(2, 2)).toBe(true);
    expect(isWallCell(4, 6)).toBe(true);
    expect(isWallCell(6, 4)).toBe(true);
  });

  it("interior odd-row or odd-col cells are not walls", () => {
    expect(isWallCell(1, 1)).toBe(false);
    expect(isWallCell(1, 2)).toBe(false);
    expect(isWallCell(2, 1)).toBe(false);
    expect(isWallCell(3, 5)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// buildGrid
// ---------------------------------------------------------------------------
describe("buildGrid", () => {
  it("produces a grid with correct dimensions", () => {
    const grid = buildGrid(1);
    expect(grid.length).toBe(ROWS);
    for (const row of grid) expect(row.length).toBe(COLS);
  });

  it("every wall cell in the grid is TILE.WALL", () => {
    const grid = buildGrid(1);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (isWallCell(r, c)) expect(grid[r][c]).toBe(TILE.WALL);
      }
    }
  });

  it("every grid value is a valid tile type", () => {
    const valid = new Set(Object.values(TILE));
    const grid = buildGrid(3);
    for (const row of grid) {
      for (const cell of row) expect(valid.has(cell)).toBe(true);
    }
  });

  it("player spawn [1,1] is always TILE.EMPTY", () => {
    for (let i = 0; i < 10; i++) {
      const grid = buildGrid(1);
      expect(grid[PLAYER_SPAWN[0]][PLAYER_SPAWN[1]]).toBe(TILE.EMPTY);
    }
  });

  it("all enemy spawn candidates have clear cells", () => {
    for (let i = 0; i < 5; i++) {
      const grid = buildGrid(1);
      for (const [r, c] of ENEMY_SPAWN_CANDIDATES) {
        // Spawn cell itself must be clear (not a hard wall or soft block)
        expect(grid[r][c]).toBe(TILE.EMPTY);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// cellCenter
// ---------------------------------------------------------------------------
describe("cellCenter", () => {
  it("cell [0,0] center is at (CELL/2, CELL/2)", () => {
    const c = cellCenter(0, 0);
    expect(c.x).toBe(CELL / 2);
    expect(c.y).toBe(CELL / 2);
  });

  it("cell [1,2] center is at the correct pixel position", () => {
    const c = cellCenter(1, 2);
    expect(c.x).toBe(2 * CELL + CELL / 2);
    expect(c.y).toBe(1 * CELL + CELL / 2);
  });

  it("adjacent cells have centers exactly CELL pixels apart", () => {
    const a = cellCenter(3, 3);
    const b = cellCenter(3, 4);
    expect(b.x - a.x).toBe(CELL);
    expect(b.y - a.y).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// rectsOverlap
// ---------------------------------------------------------------------------
describe("rectsOverlap", () => {
  it("clearly overlapping rects return true", () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toBe(true);
  });

  it("rect fully inside another returns true", () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 20, h: 20 }, { x: 5, y: 5, w: 5, h: 5 })).toBe(true);
  });

  it("edge-touching rects (zero overlap) return false", () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(false);
  });

  it("separated rects return false", () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 5, h: 5 }, { x: 10, y: 10, w: 5, h: 5 })).toBe(false);
  });

  it("is symmetric", () => {
    const a = { x: 0, y: 0, w: 15, h: 15 };
    const b = { x: 10, y: 10, w: 15, h: 15 };
    expect(rectsOverlap(a, b)).toBe(rectsOverlap(b, a));
  });
});

// ---------------------------------------------------------------------------
// dirVec
// ---------------------------------------------------------------------------
describe("dirVec", () => {
  it("up → dy=-1, dx=0", () => expect(dirVec("up")).toEqual({ dx: 0, dy: -1 }));
  it("down → dy=1, dx=0", () => expect(dirVec("down")).toEqual({ dx: 0, dy: 1 }));
  it("left → dx=-1, dy=0", () => expect(dirVec("left")).toEqual({ dx: -1, dy: 0 }));
  it("right → dx=1, dy=0", () => expect(dirVec("right")).toEqual({ dx: 1, dy: 0 }));
  it("unknown direction → zero vector", () => expect(dirVec("none")).toEqual({ dx: 0, dy: 0 }));
});

// ---------------------------------------------------------------------------
// Entity
// ---------------------------------------------------------------------------
describe("Entity", () => {
  it("spawns centered on its grid cell", () => {
    const e = new Entity(1, 1, 150);
    const c = cellCenter(1, 1);
    expect(e.x + e.size / 2).toBeCloseTo(c.x);
    expect(e.y + e.size / 2).toBeCloseTo(c.y);
  });

  it("size equals CELL minus two insets", () => {
    const e = new Entity(1, 1, 150);
    expect(e.size).toBe(CELL - HITBOX_INSET * 2);
  });

  it("starts alive facing down", () => {
    const e = new Entity(1, 1, 150);
    expect(e.alive).toBe(true);
    expect(e.dir).toBe("down");
  });

  it("centerRow and centerCol match spawn cell", () => {
    const e = new Entity(3, 5, 150);
    expect(e.centerRow).toBe(3);
    expect(e.centerCol).toBe(5);
  });

  it("rect() returns the hitbox at the correct position and size", () => {
    const e = new Entity(2, 4, 100);
    const r = e.rect();
    expect(r.x).toBe(e.x);
    expect(r.y).toBe(e.y);
    expect(r.w).toBe(e.size);
    expect(r.h).toBe(e.size);
  });
});

// ---------------------------------------------------------------------------
// power-up cap constants
// ---------------------------------------------------------------------------
describe("power-up cap constants", () => {
  it("MAX_BOMBS is 8",           () => expect(MAX_BOMBS).toBe(8));
  it("MAX_BOMB_RANGE is 8",      () => expect(MAX_BOMB_RANGE).toBe(8));
  it("MAX_SPEED_MUL is 1.8",     () => expect(MAX_SPEED_MUL).toBe(1.8));
  it("REMOTE_DURATION is 60000", () => expect(REMOTE_DURATION).toBe(60000));
});

// ---------------------------------------------------------------------------
// pickItemType
// ---------------------------------------------------------------------------
describe("pickItemType", () => {
  // baseline — no maxed types
  it("roll 0.00 returns bomb",   () => expect(pickItemType(0.00)).toBe("bomb"));
  it("roll 0.13 returns bomb",   () => expect(pickItemType(0.13)).toBe("bomb"));
  it("roll 0.14 returns range",  () => expect(pickItemType(0.14)).toBe("range"));
  it("roll 0.27 returns range",  () => expect(pickItemType(0.27)).toBe("range"));
  it("roll 0.28 returns speed",  () => expect(pickItemType(0.28)).toBe("speed"));
  it("roll 0.39 returns speed",  () => expect(pickItemType(0.39)).toBe("speed"));
  it("roll 0.40 returns life",   () => expect(pickItemType(0.40)).toBe("life"));
  it("roll 0.44 returns life",   () => expect(pickItemType(0.44)).toBe("life"));
  it("roll 0.45 returns remote", () => expect(pickItemType(0.45)).toBe("remote"));
  it("roll 0.49 returns remote", () => expect(pickItemType(0.49)).toBe("remote"));
  it("roll 0.50 returns null",   () => expect(pickItemType(0.50)).toBeNull());
  it("roll 0.99 returns null",   () => expect(pickItemType(0.99)).toBeNull());

  // suppression — maxed types skipped
  it("maxed bomb: bomb roll → null",
    () => expect(pickItemType(0.00, new Set(["bomb"]))).toBeNull());
  it("maxed range: range roll → null",
    () => expect(pickItemType(0.14, new Set(["range"]))).toBeNull());
  it("maxed speed: speed roll → null",
    () => expect(pickItemType(0.28, new Set(["speed"]))).toBeNull());
  it("maxed remote: remote roll → null",
    () => expect(pickItemType(0.45, new Set(["remote"]))).toBeNull());

  // only the matched type is suppressed
  it("bomb maxed does not suppress range roll",
    () => expect(pickItemType(0.14, new Set(["bomb"]))).toBe("range"));
  it("range maxed does not suppress bomb roll",
    () => expect(pickItemType(0.00, new Set(["range"]))).toBe("bomb"));

  // maybeSpawnItem never adds "life" to maxedTypes, so life always spawns in practice.
  // pickItemType itself WILL suppress life if a caller explicitly passes it — documented here.
  it("life roll with bomb/range/speed maxed → life (maybeSpawnItem never passes life in maxedTypes)",
    () => expect(pickItemType(0.40, new Set(["bomb", "range", "speed"]))).toBe("life"));
  it("life roll with life explicitly in maxedTypes → null (caller responsibility to avoid this)",
    () => expect(pickItemType(0.40, new Set(["life"]))).toBeNull());

  // maybeSpawnItem also never adds "remote" to maxedTypes: remote is time-based (not level-capped),
  // so each pickup simply resets the 60-second timer and can always drop.
  it("remote roll with all capped types maxed → remote (maybeSpawnItem never passes remote in maxedTypes)",
    () => expect(pickItemType(0.45, new Set(["bomb", "range", "speed"]))).toBe("remote"));
  it("remote roll with remote explicitly in maxedTypes → null (suppression works if caller passes it)",
    () => expect(pickItemType(0.45, new Set(["remote"]))).toBeNull());

  // all capped types maxed
  it("all capped types maxed: bomb roll → null",
    () => expect(pickItemType(0.00, new Set(["bomb", "range", "speed"]))).toBeNull());
  it("all capped types maxed: range roll → null",
    () => expect(pickItemType(0.14, new Set(["bomb", "range", "speed"]))).toBeNull());
  it("all capped types maxed: speed roll → null",
    () => expect(pickItemType(0.28, new Set(["bomb", "range", "speed"]))).toBeNull());

  // explicit empty Set is equivalent to omitting the second arg
  it("explicit empty Set behaves like no second arg",
    () => expect(pickItemType(0.00, new Set())).toBe("bomb"));
});

// ---------------------------------------------------------------------------
// enemy helpers
// ---------------------------------------------------------------------------

// "#" wall, "x" soft block, "." empty
const toGrid = (rows) =>
  rows.map((row) => [...row].map((ch) => (ch === "#" ? TILE.WALL : ch === "x" ? TILE.SOFT : TILE.EMPTY)));

const bombAt = (row, col, extra = {}) => ({
  row, col, range: 2, placedAt: 0, remote: false, exploded: false, aware: new Set(), ...extra,
});

describe("enemy level tuning", () => {
  it("level 1 is forgiving", () => {
    expect(getLevelConfig(1).awareness).toBeCloseTo(0.15);
    expect(getLevelConfig(1).reactionMs).toBe(900);
  });

  it("awareness rises and reaction shortens, within limits", () => {
    for (let l = 2; l <= MAX_LEVEL; l++) {
      const prev = getLevelConfig(l - 1);
      const next = getLevelConfig(l);
      expect(next.awareness).toBeGreaterThanOrEqual(prev.awareness);
      expect(next.awareness).toBeLessThanOrEqual(0.75);
      expect(next.reactionMs).toBeLessThanOrEqual(prev.reactionMs);
      expect(next.reactionMs).toBeGreaterThanOrEqual(350);
    }
  });
});

describe("getEnemyRoster", () => {
  const count = (level, type) => getEnemyRoster(level).filter((t) => t === type).length;

  it("matches enemyCount on every level", () => {
    for (let l = 1; l <= MAX_LEVEL; l++) {
      expect(getEnemyRoster(l).length).toBe(getLevelConfig(l).enemyCount);
    }
  });

  it("introduces hunters at level 3 and dodgers at level 5", () => {
    expect([count(2, "hunter"), count(3, "hunter"), count(7, "hunter")]).toEqual([0, 1, 2]);
    expect([count(4, "dodger"), count(5, "dodger"), count(8, "dodger")]).toEqual([0, 1, 2]);
  });

  it("lists hunters first, then dodgers, then basics", () => {
    expect(getEnemyRoster(10)).toEqual(
      ["hunter", "hunter", "dodger", "dodger", "basic", "basic", "basic", "basic"]
    );
  });
});

describe("enemySpeed / enemySenses", () => {
  it("applies the type multiplier", () => {
    expect(enemySpeed(100, "basic", () => 0)).toBeCloseTo(100);
    expect(enemySpeed(100, "hunter", () => 0)).toBeCloseTo(90);
    expect(enemySpeed(100, "dodger", () => 0)).toBeCloseTo(110);
  });

  it("caps speed", () => {
    expect(enemySpeed(500, "dodger", () => 1)).toBe(ENEMY_MAX_SPEED);
  });

  it("dodger notices more and reacts faster, with awareness capped", () => {
    const config = { awareness: 0.7, reactionMs: 500 };
    expect(enemySenses(config, "hunter")).toEqual({ awareness: 0.7, reactionMs: 500 });
    expect(enemySenses(config, "dodger")).toEqual({ awareness: 0.85, reactionMs: 300 });
  });

  it("basic enemies never notice bombs, on any level", () => {
    for (let l = 1; l <= MAX_LEVEL; l++) {
      const { awareness } = enemySenses(getLevelConfig(l), "basic");
      expect(pickAwareEnemies(["a"], () => awareness, () => 0).size).toBe(0);
    }
  });
});

describe("pickAwareEnemies / threatsFor", () => {
  it("keeps the enemies whose roll is under their chance", () => {
    const rolls = [0.1, 0.9, 0.4];
    const aware = pickAwareEnemies(["a", "b", "c"], () => 0.5, () => rolls.shift());
    expect([...aware]).toEqual(["a", "c"]);
  });

  it("only noticed, timed, live bombs count, after the reaction delay", () => {
    const enemy = {};
    const aware = new Set([enemy]);
    const seen = bombAt(1, 1, { aware });
    const bombs = [
      seen,
      bombAt(1, 2, { aware, remote: true }),
      bombAt(1, 3, { aware, exploded: true }),
      bombAt(1, 4),
      bombAt(1, 5, { aware, placedAt: 1 }),
    ];
    expect(threatsFor(bombs, enemy, 500, 500)).toEqual([seen]);
  });
});

describe("blastCells", () => {
  const keys = (cells) => cells.map(({ row, col }) => cellKey(row, col)).sort();

  it("stops before walls and on soft blocks without changing the grid", () => {
    const rows = ["#####", "#.x.#", "#...#", "#...#", "#####"];
    const grid = toGrid(rows);
    const bomb = bombAt(1, 1, { range: 3 });
    const { cells, soft, chained } = blastCells(grid, bomb, [bomb]);
    expect(keys(cells)).toEqual(["1,1", "1,2", "2,1", "3,1"]);
    expect(soft).toEqual([{ row: 1, col: 2 }]);
    expect(chained).toEqual([]);
    expect(grid).toEqual(toGrid(rows));
  });

  it("stops a ray on another bomb and reports it", () => {
    const grid = toGrid(["######", "#....#", "######"]);
    const first = bombAt(1, 1, { range: 3 });
    const second = bombAt(1, 2);
    const { cells, chained } = blastCells(grid, first, [first, second]);
    expect(keys(cells)).toEqual(["1,1", "1,2"]);
    expect(chained).toEqual([second]);
  });
});

describe("dangerCells", () => {
  it("is empty with no threats", () => {
    expect(dangerCells(toGrid(["###", "#.#", "###"]), [], []).size).toBe(0);
  });

  it("follows chain reactions into unnoticed remote bombs", () => {
    const grid = toGrid(["#######", "#.....#", "#######"]);
    const first = bombAt(1, 1, { range: 1 });
    const second = bombAt(1, 2, { range: 2, remote: true });
    const danger = dangerCells(grid, [first], [first, second]);
    expect([...danger].sort()).toEqual(["1,1", "1,2", "1,3", "1,4"]);
  });

  it("lets a chained blast pass back through the spent bomb", () => {
    const grid = toGrid(["#########", "#.......#", "#########"]);
    const first = bombAt(1, 3, { range: 1 });
    const second = bombAt(1, 4, { range: 3 });
    expect(dangerCells(grid, [first], [first, second]).has("1,1")).toBe(true);
  });

  it("lets a later blast pass through a crate an earlier one burnt", () => {
    const rows = ["######", "#.x..#", "######"];
    const grid = toGrid(rows);
    const early = bombAt(1, 1, { range: 1 });
    const late = bombAt(1, 3, { range: 2, placedAt: 100 });
    expect(dangerCells(grid, [late, early], [early, late]).has("1,1")).toBe(true);
    expect(grid).toEqual(toGrid(rows));
  });
});

describe("crates absorb the blast", () => {
  it("marks only the crate's tile as harmless", () => {
    const tiles = explosionTiles([{ row: 1, col: 1 }, { row: 1, col: 2 }], [{ row: 1, col: 2 }], 500);
    expect(tiles).toEqual([
      { row: 1, col: 1, until: 500, lethal: true },
      { row: 1, col: 2, until: 500, lethal: false },
    ]);
  });

  it("only live, lethal tiles can hurt, even where a harmless one overlaps", () => {
    const harmful = { row: 1, col: 1, until: 500, lethal: true };
    const tiles = [
      { row: 1, col: 1, until: 500, lethal: false },
      harmful,
      { row: 1, col: 2, until: 100, lethal: true },
    ];
    expect(lethalTiles(tiles, 100)).toEqual([harmful]);
  });

  it("shields the far side from a whole chain reaction", () => {
    const grid = toGrid(["########", "#.x....#", "########"]);
    const first = bombAt(1, 3, { range: 1 });
    const second = bombAt(1, 4, { range: 3 });
    expect(dangerCells(grid, [first], [first, second]).has("1,1")).toBe(false);
  });
});

describe("canPassBomb", () => {
  it("lets an enemy standing on the bomb leave in any direction", () => {
    const e = new Entity(1, 1, 100);
    e.x -= 3;
    expect(canPassBomb(e, e.x + 2, e.y, 1, 1)).toBe(true);
    expect(canPassBomb(e, e.x - 2, e.y, 1, 1)).toBe(true);
  });

  it("only lets an enemy clipping the bomb cell back away", () => {
    const e = new Entity(1, 1, 100);
    e.x += 8; // right edge is 1px inside cell [1,2]
    expect(canPassBomb(e, e.x + 1, e.y, 1, 2)).toBe(false);
    expect(canPassBomb(e, e.x - 1, e.y, 1, 2)).toBe(true);
  });
});

describe("atCellCentre", () => {
  it("accepts small offsets on both axes and rejects larger ones", () => {
    const e = new Entity(1, 1, 100);
    e.x += CENTER_TOLERANCE;
    expect(atCellCentre(e)).toBe(true);
    e.y += CENTER_TOLERANCE + 1;
    expect(atCellCentre(e)).toBe(false);
  });

  it("window is wider than the longest frame step, so no cell is skipped", () => {
    expect(2 * CENTER_TOLERANCE).toBeGreaterThanOrEqual(ENEMY_MAX_SPEED * MAX_FRAME_DT);
  });
});

describe("chooseDirection", () => {
  const choose = (rows, options = {}) => {
    const grid = toGrid(rows);
    return chooseDirection({
      from: { row: 1, col: 1 },
      target: { row: 1, col: 1 },
      dir: "up",
      repick: false,
      blocked: (r, c) => grid[r]?.[c] !== TILE.EMPTY,
      danger: new Set(),
      chaseBias: 0,
      hunts: false,
      rng: () => 0,
      ...options,
    });
  };
  const corridor = ["#####", "#...#", "#####"];
  const open = ["#####", "#...#", "#.#.#", "#...#", "#####"];

  it("returns none when boxed in", () => {
    expect(choose(["###", "#.#", "###"])).toBe("none");
  });

  it("waits rather than stepping into danger", () => {
    expect(choose(corridor, { danger: new Set(["1,2"]) })).toBe("none");
  });

  it("escapes through danger cells around a corner", () => {
    const rows = ["#####", "#...#", "###.#", "#####"];
    expect(choose(rows, { danger: new Set(["1,1", "1,2", "1,3"]) })).toBe("right");
  });

  it("does not plan an escape through a blocked cell", () => {
    const rows = ["######", "#.#..#", "#.####", "######"];
    const from = { row: 1, col: 1 };
    expect(choose(rows, { from, danger: new Set(["1,1"]) })).toBe("down");
  });

  it("still moves when there is no safe cell", () => {
    expect(choose(corridor, { danger: new Set(["1,1", "1,2", "1,3"]) })).toBe("right");
  });

  it("keeps its heading until it is time to repick", () => {
    expect(choose(open, { dir: "right" })).toBe("right");
    expect(choose(open, { dir: "right", repick: true })).toBe("down");
  });

  it("drops a heading that leads into danger", () => {
    expect(choose(open, { dir: "right", danger: new Set(["1,2"]) })).toBe("down");
  });

  it("chases the target when the bias roll passes", () => {
    const target = { row: 1, col: 3 };
    expect(choose(open, { target, repick: true, chaseBias: 1 })).toBe("right");
    expect(choose(open, { target, repick: true, chaseBias: 0 })).toBe("down");
  });

  it("hunter follows a detour that starts away from the target", () => {
    const rows = ["#######", "#..#..#", "#.###.#", "#.....#", "#######"];
    const from = { row: 1, col: 2 };
    const target = { row: 1, col: 4 };
    expect(choose(rows, { from, target, hunts: true, dir: "right" })).toBe("left");
  });

  it("hunter still closes in when the target sits on a bomb", () => {
    const grid = toGrid(["######", "#....#", "######"]);
    const blocked = (r, c) => grid[r]?.[c] !== TILE.EMPTY || (r === 1 && c === 4);
    const from = { row: 1, col: 2 };
    const target = { row: 1, col: 4 };
    expect(choose([], { from, target, blocked, hunts: true, dir: "left" })).toBe("right");
  });

  it("hunter wanders when there is no path or the roll fails", () => {
    const target = { row: 1, col: 3 };
    expect(choose(open, { target, hunts: true, dir: "down" })).toBe("right");
    expect(choose(open, { target, hunts: true, dir: "down", rng: () => 0.9 })).toBe("down");
    const walled = ["######", "#..#.#", "######"];
    expect(choose(walled, { target: { row: 1, col: 4 }, hunts: true })).toBe("right");
  });
});
