(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const COLS = 15;
  const ROWS = 13;
  const CELL = 40;

  const TILE = { EMPTY: 0, WALL: 1, SOFT: 2 };

  const BOMB_TIMER = 2000;
  const EXPLOSION_DURATION = 450;
  const PLAYER_SPEED = 150; // px/s
  const ENEMY_BASE_SPEED = 85; // px/s
  const INVULN_TIME = 1700;
  const LEVEL_START_GRACE = 1000;
  const MAX_LEVEL = 10;
  const HITBOX_INSET = 7;

  function getLevelConfig(level) {
    return {
      enemyCount: Math.min(8, 3 + Math.floor((level - 1) * 0.6)),
      enemySpeedBase: ENEMY_BASE_SPEED + (level - 1) * 6,
      chaseBias: Math.min(0.7, 0.35 + (level - 1) * 0.035),
      softDensity: Math.min(0.72, 0.6 + (level - 1) * 0.012),
    };
  }

  const levelEl = document.getElementById("level");
  const livesEl = document.getElementById("lives");
  const bombCountEl = document.getElementById("bombCount");
  const bombRangeEl = document.getElementById("bombRange");
  const enemyCountEl = document.getElementById("enemyCount");
  const overlayEl = document.getElementById("overlay");
  const overlayTextEl = document.getElementById("overlayText");
  const restartBtn = document.getElementById("restartBtn");

  let game = null;

  function isWallCell(row, col) {
    if (row <= 0 || col <= 0 || row >= ROWS - 1 || col >= COLS - 1) return true;
    return row % 2 === 0 && col % 2 === 0;
  }

  const PLAYER_SPAWN = [1, 1];

  // Candidate enemy spawn points: 4 corners + 4 mid-edge points.
  // loadLevel() uses the first N of these for a given level's enemyCount.
  const ENEMY_SPAWN_CANDIDATES = [
    [1, COLS - 2],
    [ROWS - 2, 1],
    [ROWS - 2, COLS - 2],
    [1, Math.floor(COLS / 2)],
    [ROWS - 2, Math.floor(COLS / 2)],
    [Math.floor(ROWS / 2), 1],
    [Math.floor(ROWS / 2), COLS - 2],
    [Math.floor(ROWS / 2), Math.floor(COLS / 2) + (Math.floor(COLS / 2) % 2 === 0 ? 1 : 0)],
  ];

  function spawnClearCells([r, c]) {
    const dr = r <= (ROWS - 1) / 2 ? 1 : -1;
    const dc = c <= (COLS - 1) / 2 ? 1 : -1;
    return [
      [r, c],
      [r + dr, c],
      [r, c + dc],
    ];
  }

  function buildGrid(level) {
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

  function cellCenter(row, col) {
    return { x: col * CELL + CELL / 2, y: row * CELL + CELL / 2 };
  }

  class Entity {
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

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  class Game {
    constructor() {
      this.player = new Entity(PLAYER_SPAWN[0], PLAYER_SPAWN[1], PLAYER_SPEED);
      this.player.maxBombs = 1;
      this.player.bombRange = 2;
      this.player.lives = 3;
      this.player.invulnUntil = 0;
      this.player.speedMul = 1;

      this.keys = {};
      this.spacePressed = false;

      this.loadLevel(1);
    }

    loadLevel(n) {
      this.level = n;
      const config = getLevelConfig(n);
      this.chaseBias = config.chaseBias;
      this.grid = buildGrid(n);
      this.bombs = [];
      this.explosions = [];
      this.items = [];

      const spawnCenter = cellCenter(PLAYER_SPAWN[0], PLAYER_SPAWN[1]);
      this.player.x = spawnCenter.x - this.player.size / 2;
      this.player.y = spawnCenter.y - this.player.size / 2;
      this.player.dir = "down";
      this.player.invulnUntil = performance.now() + LEVEL_START_GRACE;

      this.enemies = [];
      const spawns = ENEMY_SPAWN_CANDIDATES.slice(0, config.enemyCount);
      for (const [r, c] of spawns) {
        if (this.grid[r][c] === TILE.WALL) continue;
        const e = new Entity(r, c, config.enemySpeedBase + Math.random() * 40);
        e.changeDirAt = 0;
        e.dir = randomDir();
        this.enemies.push(e);
      }

      this.state = "playing";
      overlayEl.classList.add("hidden");
      this.updateHud();
    }

    updateHud() {
      levelEl.textContent = this.level;
      livesEl.textContent = this.player.lives;
      bombCountEl.textContent = this.player.maxBombs;
      bombRangeEl.textContent = this.player.bombRange;
      enemyCountEl.textContent = this.enemies.filter((e) => e.alive).length;
    }

    tileSolid(row, col) {
      if (row < 0 || col < 0 || row >= ROWS || col >= COLS) return true;
      const t = this.grid[row][col];
      return t === TILE.WALL || t === TILE.SOFT;
    }

    bombBlocksAt(row, col, entity) {
      for (const b of this.bombs) {
        if (b.row === row && b.col === col) {
          if (entity === this.player && b.playerInside) return false;
          return true;
        }
      }
      return false;
    }

    canOccupy(x, y, size, entity) {
      const eps = 2;
      const pts = [
        [x + eps, y + eps],
        [x + size - eps, y + eps],
        [x + eps, y + size - eps],
        [x + size - eps, y + size - eps],
      ];
      for (const [px, py] of pts) {
        const col = Math.floor(px / CELL);
        const row = Math.floor(py / CELL);
        if (this.tileSolid(row, col)) return false;
        if (this.bombBlocksAt(row, col, entity)) return false;
      }
      return true;
    }

    moveEntity(entity, dx, dy, dt) {
      const speed = entity.speed * (entity.speedMul || 1);
      if (dx !== 0) {
        const nx = entity.x + dx * speed * dt;
        if (this.canOccupy(nx, entity.y, entity.size, entity)) entity.x = nx;
      }
      if (dy !== 0) {
        const ny = entity.y + dy * speed * dt;
        if (this.canOccupy(entity.x, ny, entity.size, entity)) entity.y = ny;
      }

      // Snap to corridor centre on the perpendicular axis to prevent corner-catching.
      if (dx !== 0 && dy === 0) {
        const targetY = entity.centerRow * CELL + CELL / 2 - entity.size / 2;
        const diff = targetY - entity.y;
        if (Math.abs(diff) > 0.5) {
          const snap = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
          const ny = entity.y + snap;
          if (this.canOccupy(entity.x, ny, entity.size, entity)) entity.y = ny;
        }
      } else if (dy !== 0 && dx === 0) {
        const targetX = entity.centerCol * CELL + CELL / 2 - entity.size / 2;
        const diff = targetX - entity.x;
        if (Math.abs(diff) > 0.5) {
          const snap = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
          const nx = entity.x + snap;
          if (this.canOccupy(nx, entity.y, entity.size, entity)) entity.x = nx;
        }
      }

      // update "left bomb cell" tracking for player
      if (entity === this.player) {
        for (const b of this.bombs) {
          if (b.playerInside) {
            const r = this.player.rect();
            const bombRect = { x: b.col * CELL, y: b.row * CELL, w: CELL, h: CELL };
            if (!rectsOverlap(r, bombRect)) b.playerInside = false;
          }
        }
      }
    }

    placeBomb() {
      const row = this.player.centerRow;
      const col = this.player.centerCol;
      if (this.grid[row][col] !== TILE.EMPTY) return;
      if (this.bombs.some((b) => b.row === row && b.col === col)) return;
      const activeCount = this.bombs.filter((b) => b.owner === "player").length;
      if (activeCount >= this.player.maxBombs) return;
      this.bombs.push({
        row,
        col,
        placedAt: performance.now(),
        timer: BOMB_TIMER,
        range: this.player.bombRange,
        owner: "player",
        playerInside: true,
        exploded: false,
      });
    }

    explodeBomb(bomb) {
      if (bomb.exploded) return;
      bomb.exploded = true;
      const cells = [{ row: bomb.row, col: bomb.col }];
      const dirs = [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
      ];
      for (const [dr, dc] of dirs) {
        for (let i = 1; i <= bomb.range; i++) {
          const r = bomb.row + dr * i;
          const c = bomb.col + dc * i;
          if (r < 0 || c < 0 || r >= ROWS || c >= COLS) break;
          const t = this.grid[r][c];
          if (t === TILE.WALL) break;
          cells.push({ row: r, col: c });
          if (t === TILE.SOFT) {
            this.grid[r][c] = TILE.EMPTY;
            this.maybeSpawnItem(r, c);
            break;
          }
          // chain react other bombs occupying this cell
          const other = this.bombs.find((b) => b.row === r && b.col === c && !b.exploded);
          if (other) {
            this.explodeBomb(other);
          }
        }
      }
      const until = performance.now() + EXPLOSION_DURATION;
      for (const cell of cells) {
        this.explosions.push({ row: cell.row, col: cell.col, until });
      }
    }

    maybeSpawnItem(row, col) {
      const roll = Math.random();
      let type = null;
      if (roll < 0.14) type = "bomb";
      else if (roll < 0.28) type = "range";
      else if (roll < 0.4) type = "speed";
      else if (roll < 0.45) type = "life";
      if (type) this.items.push({ row, col, type });
    }

    collectItems() {
      const pr = this.player.rect();
      this.items = this.items.filter((it) => {
        const rect = { x: it.col * CELL, y: it.row * CELL, w: CELL, h: CELL };
        if (rectsOverlap(pr, rect)) {
          this.applyItem(it.type);
          return false;
        }
        return true;
      });
    }

    applyItem(type) {
      if (type === "bomb") this.player.maxBombs = Math.min(8, this.player.maxBombs + 1);
      else if (type === "range") this.player.bombRange = Math.min(8, this.player.bombRange + 1);
      else if (type === "speed") this.player.speedMul = Math.min(1.8, this.player.speedMul + 0.15);
      else if (type === "life") this.player.lives += 1;
      this.updateHud();
    }

    explosionRectsNow() {
      const now = performance.now();
      return this.explosions
        .filter((e) => e.until > now)
        .map((e) => ({ x: e.col * CELL, y: e.row * CELL, w: CELL, h: CELL }));
    }

    hurtPlayer() {
      const now = performance.now();
      if (now < this.player.invulnUntil) return;
      this.player.lives -= 1;
      this.updateHud();
      if (this.player.lives <= 0) {
        this.state = "lost";
        this.showOverlay("Game Over");
        return;
      }
      const c = cellCenter(PLAYER_SPAWN[0], PLAYER_SPAWN[1]);
      this.player.x = c.x - this.player.size / 2;
      this.player.y = c.y - this.player.size / 2;
      this.player.invulnUntil = now + INVULN_TIME;
    }

    update(dt) {
      if (this.state === "levelClear") {
        return;
      }
      if (this.state !== "playing") return;
      const now = performance.now();

      // bombs
      for (const b of this.bombs) {
        if (!b.exploded && now - b.placedAt >= b.timer) this.explodeBomb(b);
      }
      this.bombs = this.bombs.filter((b) => !b.exploded);

      this.explosions = this.explosions.filter((e) => e.until > now);

      // player input/movement
      let dx = 0,
        dy = 0;
      if (this.keys["ArrowLeft"] || this.keys["KeyA"]) dx -= 1;
      if (this.keys["ArrowRight"] || this.keys["KeyD"]) dx += 1;
      if (this.keys["ArrowUp"] || this.keys["KeyW"]) dy -= 1;
      if (this.keys["ArrowDown"] || this.keys["KeyS"]) dy += 1;
      if (dx !== 0 && dy !== 0) {
        // prefer last dominant axis for nicer corridor movement
        dy = 0;
      }
      if (dx !== 0 || dy !== 0) {
        this.player.dir = dx > 0 ? "right" : dx < 0 ? "left" : dy > 0 ? "down" : "up";
        this.moveEntity(this.player, dx, dy, dt);
      }

      this.collectItems();

      const explosionRects = this.explosionRectsNow();
      if (explosionRects.some((r) => rectsOverlap(r, this.player.rect()))) {
        this.hurtPlayer();
      }

      // enemies
      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        if (now > enemy.changeDirAt) {
          enemy.dir = this.pickEnemyDir(enemy);
          enemy.changeDirAt = now + 500 + Math.random() * 700;
        }
        const vec = dirVec(enemy.dir);
        const prevX = enemy.x,
          prevY = enemy.y;
        this.moveEntity(enemy, vec.dx, vec.dy, dt);
        if (enemy.x === prevX && enemy.y === prevY) {
          enemy.changeDirAt = 0; // force re-pick next frame
        }

        if (explosionRects.some((r) => rectsOverlap(r, enemy.rect()))) {
          enemy.alive = false;
        }

        if (enemy.alive && rectsOverlap(enemy.rect(), this.player.rect())) {
          this.hurtPlayer();
        }
      }

      if (this.enemies.length && this.enemies.every((e) => !e.alive)) {
        if (this.level >= MAX_LEVEL) {
          this.state = "won";
          this.showOverlay("You Beat All 10 Levels!");
        } else {
          this.state = "levelClear";
          this.showOverlay(
            `Level ${this.level} Cleared!\nPress Space or Enter to continue`,
            false
          );
        }
      }
      this.updateHud();
    }

    pickEnemyDir(enemy) {
      const dirs = ["up", "down", "left", "right"];
      const open = dirs.filter((d) => {
        const v = dirVec(d);
        const nx = enemy.x + v.dx * CELL * 0.5;
        const ny = enemy.y + v.dy * CELL * 0.5;
        return this.canOccupy(nx, ny, enemy.size, enemy);
      });
      if (open.length === 0) return enemy.dir;
      if (Math.random() < this.chaseBias) {
        const toPlayer = [];
        if (this.player.x > enemy.x + 4) toPlayer.push("right");
        if (this.player.x < enemy.x - 4) toPlayer.push("left");
        if (this.player.y > enemy.y + 4) toPlayer.push("down");
        if (this.player.y < enemy.y - 4) toPlayer.push("up");
        const biased = toPlayer.filter((d) => open.includes(d));
        if (biased.length) return biased[Math.floor(Math.random() * biased.length)];
      }
      return open[Math.floor(Math.random() * open.length)];
    }

    showOverlay(text, showRestart = true) {
      overlayTextEl.textContent = text;
      restartBtn.style.display = showRestart ? "" : "none";
      overlayEl.classList.remove("hidden");
    }

    draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const x = c * CELL,
            y = r * CELL;
          ctx.fillStyle = (r + c) % 2 === 0 ? "#4a7a2e" : "#4d8030";
          ctx.fillRect(x, y, CELL, CELL);
          const t = this.grid[r][c];
          if (t === TILE.WALL) {
            ctx.fillStyle = "#777d87";
            ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
            ctx.fillStyle = "#9aa1ab";
            ctx.fillRect(x + 1, y + 1, CELL - 2, 6);
            ctx.fillStyle = "#565c64";
            ctx.fillRect(x + 1, y + CELL - 7, CELL - 2, 6);
          } else if (t === TILE.SOFT) {
            ctx.fillStyle = "#b5792f";
            ctx.fillRect(x + 2, y + 2, CELL - 4, CELL - 4);
            ctx.strokeStyle = "#8a5a1f";
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 2, y + 2, CELL - 4, CELL - 4);
            ctx.beginPath();
            ctx.moveTo(x + 2, y + CELL / 2);
            ctx.lineTo(x + CELL - 2, y + CELL / 2);
            ctx.moveTo(x + CELL / 2, y + 2);
            ctx.lineTo(x + CELL / 2, y + CELL - 2);
            ctx.stroke();
          }
        }
      }

      for (const it of this.items) this.drawItem(it);
      for (const b of this.bombs) this.drawBomb(b);

      const now = performance.now();
      for (const e of this.explosions) {
        if (e.until <= now) continue;
        this.drawExplosionTile(e.row, e.col);
      }

      for (const enemy of this.enemies) {
        if (enemy.alive) this.drawCharacter(enemy, "#8a2be2", "#4b0082");
      }

      const flashOff = now < this.player.invulnUntil && Math.floor(now / 100) % 2 === 0;
      if (!flashOff) this.drawCharacter(this.player, "#3aa0ff", "#1a5fa8");
    }

    drawItem(it) {
      const c = cellCenter(it.row, it.col);
      ctx.save();
      ctx.translate(c.x, c.y);
      const colors = { bomb: "#333", range: "#ff7a1a", speed: "#38d174", life: "#ff4d6d" };
      ctx.fillStyle = colors[it.type] || "#fff";
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = { bomb: "B", range: "R", speed: "S", life: "+" }[it.type] || "?";
      ctx.fillText(label, 0, 1);
      ctx.restore();
    }

    drawBomb(b) {
      const c = cellCenter(b.row, b.col);
      const age = performance.now() - b.placedAt;
      const pulse = 1 + 0.12 * Math.sin(age / 100);
      ctx.save();
      ctx.translate(c.x, c.y + 2);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = "#222";
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ff8a00";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(6, -12);
      ctx.lineTo(10, -20);
      ctx.stroke();
      ctx.restore();
    }

    drawExplosionTile(row, col) {
      const x = col * CELL,
        y = row * CELL;
      const grad = ctx.createRadialGradient(x + CELL / 2, y + CELL / 2, 2, x + CELL / 2, y + CELL / 2, CELL / 1.3);
      grad.addColorStop(0, "#fff7b0");
      grad.addColorStop(0.5, "#ffb347");
      grad.addColorStop(1, "rgba(255,70,0,0.15)");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, CELL, CELL);
    }

    drawCharacter(entity, fill, stroke) {
      const cx = entity.x + entity.size / 2;
      const cy = entity.y + entity.size / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, entity.size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // eyes to indicate facing direction
      ctx.fillStyle = "#fff";
      const off = dirVec(entity.dir);
      const eyeX = off.dx * 4;
      const eyeY = off.dy * 4;
      ctx.beginPath();
      ctx.arc(eyeX - 4, eyeY - 2, 3, 0, Math.PI * 2);
      ctx.arc(eyeX + 4, eyeY - 2, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function randomDir() {
    const d = ["up", "down", "left", "right"];
    return d[Math.floor(Math.random() * d.length)];
  }

  function dirVec(dir) {
    switch (dir) {
      case "up":
        return { dx: 0, dy: -1 };
      case "down":
        return { dx: 0, dy: 1 };
      case "left":
        return { dx: -1, dy: 0 };
      case "right":
        return { dx: 1, dy: 0 };
      default:
        return { dx: 0, dy: 0 };
    }
  }

  function startGame() {
    game = new Game();
    overlayEl.classList.add("hidden");
  }

  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "Enter"].includes(e.code)) {
      e.preventDefault();
    }
    if (!game) return;
    game.keys[e.code] = true;
    if (game.state === "levelClear" && (e.code === "Space" || e.code === "Enter")) {
      game.loadLevel(game.level + 1);
      return;
    }
    if (e.code === "Space" && !game.spacePressed) {
      game.spacePressed = true;
      game.placeBomb();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (!game) return;
    game.keys[e.code] = false;
    if (e.code === "Space") game.spacePressed = false;
  });

  restartBtn.addEventListener("click", startGame);

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    if (game) {
      game.update(dt);
      game.draw();
    }
    requestAnimationFrame(loop);
  }

  startGame();
  requestAnimationFrame(loop);
})();
