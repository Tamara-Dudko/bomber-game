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

export const MAX_BOMBS      = 8;
export const MAX_BOMB_RANGE = 8;
export const MAX_SPEED_MUL  = 1.8;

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
  };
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
    for (const [r, c] of spawnClearCells(spot)) clearCells.add(`${r},${c}`);
  }
  for (let r = 0; r < ROWS; r++) {
    const row = [];
    for (let c = 0; c < COLS; c++) {
      if (isWallCell(r, c)) {
        row.push(TILE.WALL);
      } else if (clearCells.has(`${r},${c}`)) {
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
