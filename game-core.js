export const COLS = 15;
export const ROWS = 13;
export const CELL = 40;

export const TILE = { EMPTY: 0, WALL: 1, SOFT: 2 };

export const BOMB_TIMER = 2000;
export const EXPLOSION_DURATION = 450;
export const PLAYER_SPEED = 150;
export const ENEMY_BASE_SPEED = 85;
export const INVULN_TIME = 1700;
export const LEVEL_START_GRACE = 1000;
export const MAX_LEVEL = 10;
export const HITBOX_INSET = 7;
export const DEATH_DURATION = 800;
export const REMOTE_DURATION = 60000;
// Longer than DEATH_DURATION, so mashing Space doesn't skip the end screen.
export const RESTART_DELAY = 1000;

export const MAX_BOMBS      = 8;
export const MAX_BOMB_RANGE = 8;
export const MAX_SPEED_MUL  = 1.8;

// Enemies turn only this close (px) to a cell centre; the window must exceed one frame of movement.
export const CENTER_TOLERANCE = 6;
export const MAX_FRAME_DT     = 0.05;
export const ENEMY_MAX_SPEED  = 180;
export const HUNT_CHANCE      = 0.75;

export const ENEMY_TYPES = {
  basic:  { speedMul: 1.0, chaseMul: 1, hunts: false, avoidsBombs: false, awarenessBonus: 0,    reactionMul: 1 },
  hunter: { speedMul: 0.9, chaseMul: 1, hunts: true,  avoidsBombs: true,  awarenessBonus: 0,    reactionMul: 1 },
  dodger: { speedMul: 1.1, chaseMul: 0, hunts: false, avoidsBombs: true,  awarenessBonus: 0.25, reactionMul: 0.6 },
};

export function pickItemType(roll, maxedTypes = new Set()) {
  let type = null;
  if      (roll < 0.14) type = "bomb";
  else if (roll < 0.28) type = "range";
  else if (roll < 0.40) type = "speed";
  else if (roll < 0.45) type = "life";
  else if (roll < 0.50) type = "remote";
  if (type && maxedTypes.has(type)) return null;
  return type;
}

export function canHurt(state, now, invulnUntil) {
  return state === "playing" && now >= invulnUntil;
}

export function keyAction(state, code, { key, repeat = false, modified = false, msSinceEnd = 0 } = {}) {
  if (repeat || modified) return null;
  // Mute follows the printed letter (on AZERTY, KeyM types ","); non-Latin layouts use the position.
  if (/^m$/i.test(key) || (code === "KeyM" && !/^[ -~]$/.test(key))) return "mute";
  const confirm = code === "Space" || code === "Enter";
  const pauseKey = code === "KeyP" || code === "Escape";
  switch (state) {
    case "playing":
      if (pauseKey) return "pause";
      if (code === "Space") return "bomb";
      return code === "KeyE" ? "detonate" : null;
    case "paused":
      return pauseKey ? "resume" : null;
    case "levelClear":
      return confirm ? "nextLevel" : null;
    case "lost":
    case "won":
      return confirm && msSinceEnd >= RESTART_DELAY ? "restart" : null;
    default:
      return null;
  }
}

export const PLAYER_SPAWN = [1, 1];

export const ENEMY_SPAWN_CANDIDATES = [
  [1, COLS - 2],
  [ROWS - 2, 1],
  [ROWS - 2, COLS - 2],
  [1, Math.floor(COLS / 2)],
  [ROWS - 2, Math.floor(COLS / 2)],
  [Math.floor(ROWS / 2), 1],
  [Math.floor(ROWS / 2), COLS - 2],
  [Math.floor(ROWS / 2), Math.floor(COLS / 2) + (Math.floor(COLS / 2) % 2 === 0 ? 1 : 0)],
];

export function getLevelConfig(level) {
  return {
    enemyCount: Math.min(8, 3 + Math.floor((level - 1) * 0.6)),
    enemySpeedBase: ENEMY_BASE_SPEED + (level - 1) * 6,
    chaseBias: Math.min(0.7, 0.35 + (level - 1) * 0.035),
    softDensity: Math.min(0.72, 0.6 + (level - 1) * 0.012),
    awareness: Math.min(0.75, 0.15 + (level - 1) * 0.07),
    reactionMs: Math.max(350, 900 - (level - 1) * 60),
  };
}

// Level 1 powerup caps; they rise evenly to the MAX_* values at MAX_LEVEL. Speed is in hundredths.
const FIRST_CAPS = { bomb: 2, range: 3, speed: 115 };

export function getPowerupCaps(level) {
  const cap = (first, max) => Math.floor(first + ((max - first) * (Math.min(level, MAX_LEVEL) - 1)) / (MAX_LEVEL - 1));
  return {
    bomb: cap(FIRST_CAPS.bomb, MAX_BOMBS),
    range: cap(FIRST_CAPS.range, MAX_BOMB_RANGE),
    speed: cap(FIRST_CAPS.speed, Math.round(MAX_SPEED_MUL * 100)) / 100,
  };
}

const UPGRADES = {
  bomb:  { stat: "maxBombs",  step: 1 },
  range: { stat: "bombRange", step: 1 },
  speed: { stat: "speedMul",  step: 0.15 },
};

export function maxedItemTypes(player, level) {
  const caps = getPowerupCaps(level);
  return new Set(Object.keys(UPGRADES).filter((type) => player[UPGRADES[type].stat] >= caps[type]));
}

// The changed stat after a pickup, or {} if the pickup adds nothing.
export function upgradeStats(player, type, level) {
  if (!Object.hasOwn(UPGRADES, type)) return {};
  const { stat, step } = UPGRADES[type];
  const next = Math.min(getPowerupCaps(level)[type], Math.round((player[stat] + step) * 100) / 100);
  return next > player[stat] ? { [stat]: next } : {};
}

export function isWallCell(row, col) {
  if (row <= 0 || col <= 0 || row >= ROWS - 1 || col >= COLS - 1) return true;
  return row % 2 === 0 && col % 2 === 0;
}

export function spawnClearCells([r, c]) {
  const dr = r <= (ROWS - 1) / 2 ? 1 : -1;
  const dc = c <= (COLS - 1) / 2 ? 1 : -1;
  return [
    [r, c],
    [r + dr, c],
    [r, c + dc],
  ];
}

export function buildGrid(level) {
  const softDensity = getLevelConfig(level).softDensity;
  const grid = [];
  const clearCells = new Set();
  for (const spot of [PLAYER_SPAWN, ...ENEMY_SPAWN_CANDIDATES]) {
    for (const [r, c] of spawnClearCells(spot)) clearCells.add(cellKey(r, c));
  }
  for (let r = 0; r < ROWS; r++) {
    const row = [];
    for (let c = 0; c < COLS; c++) {
      if (isWallCell(r, c)) {
        row.push(TILE.WALL);
      } else if (clearCells.has(cellKey(r, c))) {
        row.push(TILE.EMPTY);
      } else if (Math.random() < softDensity) {
        row.push(TILE.SOFT);
      } else {
        row.push(TILE.EMPTY);
      }
    }
    grid.push(row);
  }
  return grid;
}

export function cellCenter(row, col) {
  return { x: col * CELL + CELL / 2, y: row * CELL + CELL / 2 };
}

export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function randomDir() {
  const d = ["up", "down", "left", "right"];
  return d[Math.floor(Math.random() * d.length)];
}

export function dirVec(dir) {
  switch (dir) {
    case "up":    return { dx: 0, dy: -1 };
    case "down":  return { dx: 0, dy: 1 };
    case "left":  return { dx: -1, dy: 0 };
    case "right": return { dx: 1, dy: 0 };
    default:      return { dx: 0, dy: 0 };
  }
}

export function cellKey(row, col) {
  return `${row},${col}`;
}

export function getEnemyRoster(level) {
  const { enemyCount } = getLevelConfig(level);
  const hunters = level >= 7 ? 2 : level >= 3 ? 1 : 0;
  const dodgers = level >= 8 ? 2 : level >= 5 ? 1 : 0;
  return [
    ...Array(hunters).fill("hunter"),
    ...Array(dodgers).fill("dodger"),
    ...Array(enemyCount - hunters - dodgers).fill("basic"),
  ];
}

export function enemySpeed(speedBase, type, rng = Math.random) {
  return Math.min(ENEMY_MAX_SPEED, (speedBase + rng() * 40) * ENEMY_TYPES[type].speedMul);
}

export function enemySenses(config, type) {
  const { avoidsBombs, awarenessBonus, reactionMul } = ENEMY_TYPES[type];
  return {
    awareness: avoidsBombs ? Math.min(0.85, config.awareness + awarenessBonus) : 0,
    reactionMs: config.reactionMs * reactionMul,
  };
}

export function pickAwareEnemies(enemies, chanceOf, rng = Math.random) {
  return new Set(enemies.filter((e) => rng() < chanceOf(e)));
}

// Remote bombs are never threats: they have no timer, so enemies would avoid them forever.
export function threatsFor(bombs, enemy, now, reactionMs) {
  return bombs.filter(
    (b) => !b.exploded && !b.remote && b.aware.has(enemy) && now - b.placedAt >= reactionMs
  );
}

export function blastCells(grid, bomb, bombs) {
  const cells = [{ row: bomb.row, col: bomb.col }];
  const soft = [];
  const chained = [];
  for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    for (let i = 1; i <= bomb.range; i++) {
      const row = bomb.row + dr * i;
      const col = bomb.col + dc * i;
      if (row < 0 || col < 0 || row >= ROWS || col >= COLS) break;
      if (grid[row][col] === TILE.WALL) break;
      cells.push({ row, col });
      if (grid[row][col] === TILE.SOFT) {
        soft.push({ row, col });
        break;
      }
      const other = bombs.find((b) => b.row === row && b.col === col && !b.exploded);
      if (other) {
        chained.push(other);
        break;
      }
    }
  }
  return { cells, soft, chained };
}

// A crate absorbs the blast: its cell burns on screen but hurts no one.
export function explosionTiles(cells, soft, until) {
  const crates = new Set(soft.map(({ row, col }) => cellKey(row, col)));
  return cells.map(({ row, col }) => ({ row, col, until, lethal: !crates.has(cellKey(row, col)) }));
}

export function lethalTiles(tiles, now) {
  return tiles.filter((t) => t.lethal && t.until > now);
}

// Replays the detonations in order. A burnt crate still shields its whole chain reaction,
// but not bombs that go off later.
export function dangerCells(grid, threats, bombs) {
  if (threats.length === 0) return new Set();
  const tiles = grid.map((row) => [...row]);
  const danger = new Set();
  let live = bombs;
  let burnt = [];
  const detonate = (bomb) => {
    if (!live.includes(bomb)) return;
    live = live.filter((b) => b !== bomb);
    const { cells, soft, chained } = blastCells(tiles, bomb, live);
    for (const { row, col } of cells) danger.add(cellKey(row, col));
    burnt.push(...soft);
    chained.forEach(detonate);
  };
  for (const threat of [...threats].sort((a, b) => a.placedAt - b.placedAt)) {
    detonate(threat);
    for (const { row, col } of burnt) tiles[row][col] = TILE.EMPTY;
    burnt = [];
  }
  return danger;
}

// An enemy standing on a bomb may walk off either side; otherwise it may only back away.
export function canPassBomb(entity, x, y, row, col) {
  if (entity.centerRow === row && entity.centerCol === col) return true;
  const bomb = cellCenter(row, col);
  const distance = (px, py) =>
    Math.abs(px + entity.size / 2 - bomb.x) + Math.abs(py + entity.size / 2 - bomb.y);
  return distance(x, y) > distance(entity.x, entity.y);
}

export function atCellCentre(entity, tolerance = CENTER_TOLERANCE) {
  const c = cellCenter(entity.centerRow, entity.centerCol);
  return (
    Math.abs(entity.x + entity.size / 2 - c.x) <= tolerance &&
    Math.abs(entity.y + entity.size / 2 - c.y) <= tolerance
  );
}

function neighbours({ row, col }) {
  return ["up", "down", "left", "right"].map((dir) => {
    const { dx, dy } = dirVec(dir);
    return { dir, row: row + dy, col: col + dx };
  });
}

// First direction on the shortest path from `from` to a goal cell, or null if none is reachable.
function firstStep(from, isGoal, isBlocked) {
  const seen = new Set([cellKey(from.row, from.col)]);
  const queue = [{ ...from, first: null }];
  for (const node of queue) {
    for (const next of neighbours(node)) {
      const key = cellKey(next.row, next.col);
      if (seen.has(key) || isBlocked(next.row, next.col)) continue;
      seen.add(key);
      const first = node.first ?? next.dir;
      if (isGoal(next.row, next.col)) return first;
      queue.push({ row: next.row, col: next.col, first });
    }
  }
  return null;
}

// `blocked` must return true outside the map, which bounds the path search.
export function chooseDirection({
  from, target, dir, repick, blocked, danger, chaseBias, hunts, rng = Math.random,
}) {
  const pick = (list) => list[Math.floor(rng() * list.length)].dir;
  const isSafe = (row, col) => !danger.has(cellKey(row, col));
  const open = neighbours(from).filter((n) => !blocked(n.row, n.col));
  if (open.length === 0) return "none";

  if (!isSafe(from.row, from.col)) {
    const escape = firstStep(from, isSafe, blocked);
    if (escape) return escape;
    return open.some((n) => n.dir === dir) ? dir : pick(open);
  }

  const safe = open.filter((n) => isSafe(n.row, n.col));
  if (safe.length === 0) return "none";

  if (hunts && rng() < HUNT_CHANCE) {
    // the target's own cell may hold a bomb, so it never blocks the search
    const isTarget = (row, col) => row === target.row && col === target.col;
    const step = firstStep(
      from,
      isTarget,
      (row, col) => !isTarget(row, col) && (blocked(row, col) || !isSafe(row, col))
    );
    if (safe.some((n) => n.dir === step)) return step;
  }

  if (!repick && safe.some((n) => n.dir === dir)) return dir;

  if (rng() < chaseBias) {
    const distance = (c) => Math.abs(c.row - target.row) + Math.abs(c.col - target.col);
    const closer = safe.filter((n) => distance(n) < distance(from));
    if (closer.length) return pick(closer);
  }
  return pick(safe);
}

export class Entity {
  constructor(row, col, speed) {
    const c = cellCenter(row, col);
    this.size = CELL - HITBOX_INSET * 2;
    this.x = c.x - this.size / 2;
    this.y = c.y - this.size / 2;
    this.speed = speed;
    this.alive = true;
    this.dir = "down";
  }
  get centerCol() {
    return Math.floor((this.x + this.size / 2) / CELL);
  }
  get centerRow() {
    return Math.floor((this.y + this.size / 2) / CELL);
  }
  rect() {
    return { x: this.x, y: this.y, w: this.size, h: this.size };
  }
}
