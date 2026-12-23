import { describe, it, expect } from "vitest";
import {
  COLS, ROWS, CELL, TILE, MAX_LEVEL, HITBOX_INSET,
  PLAYER_SPAWN, ENEMY_SPAWN_CANDIDATES,
  MAX_BOMBS, MAX_BOMB_RANGE, MAX_SPEED_MUL,
  getLevelConfig, isWallCell, buildGrid, cellCenter, rectsOverlap, dirVec, Entity,
  pickItemType, REMOTE_DURATION,
} from "./game-core.js";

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
