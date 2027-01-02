import {
  COLS, ROWS, CELL, TILE,
  BOMB_TIMER, EXPLOSION_DURATION, PLAYER_SPEED, INVULN_TIME, LEVEL_START_GRACE,
  MAX_LEVEL, HITBOX_INSET, DEATH_DURATION,
  MAX_BOMBS, MAX_BOMB_RANGE, MAX_SPEED_MUL,
  PLAYER_SPAWN, ENEMY_SPAWN_CANDIDATES, REMOTE_DURATION,
  getLevelConfig, buildGrid, cellCenter, rectsOverlap, randomDir, dirVec, Entity,
  pickItemType,
  ENEMY_TYPES, cellKey, getEnemyRoster, enemySpeed, enemySenses, pickAwareEnemies,
  threatsFor, blastCells, dangerCells, canPassBomb, atCellCentre, chooseDirection,
  explosionTiles, lethalTiles, MAX_FRAME_DT,
  canHurt, keyAction,
} from "./game-core.js";
import { createSfx } from "./audio.js";

(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const levelEl = document.getElementById("level");
  const livesEl = document.getElementById("lives");
  const bombCountEl = document.getElementById("bombCount");
  const bombRangeEl = document.getElementById("bombRange");
  const enemyCountEl = document.getElementById("enemyCount");
  const enemyHudEl   = document.getElementById("enemyHud");
  const remoteHudEl  = document.getElementById("remoteHud");
  const remoteTimerEl = document.getElementById("remoteTimer");
  const speedEl = document.getElementById("speed");
  const overlayEl = document.getElementById("overlay");
  const overlayTextEl = document.getElementById("overlayText");
  const restartBtn = document.getElementById("restartBtn");

  const ENEMY_COLORS = {
    basic:  ["#8a2be2", "#4b0082"],
    hunter: ["#e53935", "#8e1b18"],
    dodger: ["#f2c014", "#8a6d00"],
  };

  const VERSION = "1.7";
  const verEl = document.getElementById("version");
  if (verEl) verEl.textContent = `v${VERSION}`;

  let game = null;

  const sfx = createSfx();
  const muteBtn = document.getElementById("muteBtn");
  const labelMuteButton = () => {
    muteBtn.textContent = `Sound: ${sfx.isMuted() ? "Off" : "On"} (M)`;
  };
  labelMuteButton();

  class Game {
    constructor() {
      this.player = new Entity(PLAYER_SPAWN[0], PLAYER_SPAWN[1], PLAYER_SPEED);
      this.player.maxBombs = 1;
      this.player.bombRange = 2;
      this.player.lives = 3;
      this.player.invulnUntil = 0;
      this.player.speedMul = 1;
      this.player.remoteUntil = 0;

      this.keys = {};
      // Game clock in ms; it stands still while paused.
      this.time = 0;
      this.endedAt = 0;

      this.loadLevel(1);
    }

    loadLevel(n) {
      this.level = n;
      const config = getLevelConfig(n);
      this.config = config;
      this.grid = buildGrid(n);
      this.bombs = [];
      this.explosions = [];
      this.burntCrates = new Map();
      this.items = [];
      this.debris = [];
      this.dyingEnemies = [];

      const spawnCenter = cellCenter(PLAYER_SPAWN[0], PLAYER_SPAWN[1]);
      this.player.x = spawnCenter.x - this.player.size / 2;
      this.player.y = spawnCenter.y - this.player.size / 2;
      this.player.dir = "down";
      this.player.invulnUntil = this.time + LEVEL_START_GRACE;
      this.player.remoteUntil = 0;

      this.enemies = [];
      for (const [i, type] of getEnemyRoster(n).entries()) {
        const [r, c] = ENEMY_SPAWN_CANDIDATES[i];
        if (this.grid[r][c] !== TILE.EMPTY) continue;
        const e = new Entity(r, c, enemySpeed(config.enemySpeedBase, type));
        e.type = type;
        e.changeDirAt = 0;
        e.decidedCell = null;
        e.dir = randomDir();
        this.enemies.push(e);
      }

      this.state = "playing";
      this.hideOverlay();
      this.updateHud();
    }

    updateHud() {
      const now = this.time;
      levelEl.textContent = this.level;
      livesEl.textContent = this.player.lives;
      bombCountEl.textContent = this.player.maxBombs;
      bombRangeEl.textContent = this.player.bombRange;
      speedEl.textContent = (this.player.speedMul || 1).toFixed(1);
      if (now < this.player.remoteUntil) {
        remoteTimerEl.textContent = Math.ceil((this.player.remoteUntil - now) / 1000) + "s";
        remoteHudEl.style.display = "";
        enemyHudEl.style.display = "none";
      } else {
        enemyCountEl.textContent = this.enemies.filter((e) => e.alive).length;
        remoteHudEl.style.display = "none";
        enemyHudEl.style.display = "";
      }
    }

    tileSolid(row, col) {
      if (row < 0 || col < 0 || row >= ROWS || col >= COLS) return true;
      const t = this.grid[row][col];
      return t === TILE.WALL || t === TILE.SOFT;
    }

    bombAt(row, col) {
      return this.bombs.find((b) => b.row === row && b.col === col);
    }

    bombBlocksAt(row, col, x, y, entity) {
      const bomb = this.bombAt(row, col);
      if (!bomb) return false;
      if (entity === this.player) return !bomb.playerInside;
      return !canPassBomb(entity, x, y, row, col);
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
        if (this.bombBlocksAt(row, col, x, y, entity)) return false;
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
      if (this.bombAt(row, col)) return;
      const activeCount = this.bombs.filter((b) => b.owner === "player").length;
      if (activeCount >= this.player.maxBombs) return;
      const now = this.time;
      this.bombs.push({
        row,
        col,
        placedAt: now,
        timer: BOMB_TIMER,
        range: this.player.bombRange,
        owner: "player",
        playerInside: true,
        exploded: false,
        remote: now < this.player.remoteUntil,
        aware: pickAwareEnemies(
          this.enemies.filter((e) => e.alive),
          (e) => enemySenses(this.config, e.type).awareness
        ),
      });
      sfx.play("bomb");
    }

    detonateRemoteBombs() {
      for (const b of this.bombs) {
        if (!b.exploded && b.remote) this.explodeBomb(b);
      }
      this.clearBurntCrates();
    }

    // Called once a whole batch of blasts has resolved, so a crate shields against all of them.
    clearBurntCrates() {
      for (const { row, col } of this.burntCrates.values()) {
        this.grid[row][col] = TILE.EMPTY;
        this.debris.push({ row, col, startedAt: this.time });
        this.maybeSpawnItem(row, col);
      }
      this.burntCrates.clear();
    }

    explodeBomb(bomb) {
      if (bomb.exploded) return;
      bomb.exploded = true;
      const { cells, soft, chained } = blastCells(this.grid, bomb, this.bombs);
      for (const crate of soft) this.burntCrates.set(cellKey(crate.row, crate.col), crate);
      for (const other of chained) this.explodeBomb(other);
      const until = this.time + EXPLOSION_DURATION;
      this.explosions.push(...explosionTiles(cells, soft, until));
    }

    maybeSpawnItem(row, col) {
      const maxedTypes = new Set();
      if (this.player.maxBombs  >= MAX_BOMBS)      maxedTypes.add("bomb");
      if (this.player.bombRange >= MAX_BOMB_RANGE) maxedTypes.add("range");
      if (this.player.speedMul  >= MAX_SPEED_MUL)  maxedTypes.add("speed");
      const type = pickItemType(Math.random(), maxedTypes);
      if (type) this.items.push({ row, col, type });
    }

    collectItems() {
      const pr = this.player.rect();
      this.items = this.items.filter((it) => {
        const rect = { x: it.col * CELL, y: it.row * CELL, w: CELL, h: CELL };
        if (rectsOverlap(pr, rect)) {
          this.applyItem(it.type);
          sfx.play("pickup");
          return false;
        }
        return true;
      });
    }

    applyItem(type) {
      if      (type === "bomb")   this.player.maxBombs   = Math.min(MAX_BOMBS,      this.player.maxBombs  + 1);
      else if (type === "range")  this.player.bombRange  = Math.min(MAX_BOMB_RANGE, this.player.bombRange + 1);
      else if (type === "speed")  this.player.speedMul   = Math.min(MAX_SPEED_MUL,  this.player.speedMul  + 0.15);
      else if (type === "life")   this.player.lives      += 1;
      else if (type === "remote") this.player.remoteUntil = this.time + REMOTE_DURATION;
      this.updateHud();
    }

    explosionRectsNow() {
      return lethalTiles(this.explosions, this.time)
        .map((e) => ({ x: e.col * CELL, y: e.row * CELL, w: CELL, h: CELL }));
    }

    hurtPlayer() {
      const now = this.time;
      if (!canHurt(this.state, now, this.player.invulnUntil)) return;
      sfx.play("damage");
      this.player.lives -= 1;
      this.updateHud();
      if (this.player.lives <= 0) {
        this.endGame("lost", "Game Over");
        return;
      }
      const c = cellCenter(PLAYER_SPAWN[0], PLAYER_SPAWN[1]);
      this.player.x = c.x - this.player.size / 2;
      this.player.y = c.y - this.player.size / 2;
      this.player.invulnUntil = now + INVULN_TIME;
    }

    update(dt) {
      if (this.state === "paused") return;
      this.time += dt * 1000;
      if (this.state !== "playing") return;
      const now = this.time;

      // bombs — expire remote powerup first, then auto-explode non-remote bombs
      if (this.player.remoteUntil > 0 && now >= this.player.remoteUntil) {
        this.detonateRemoteBombs();
        this.player.remoteUntil = 0;
      }
      for (const b of this.bombs) {
        if (!b.exploded && !b.remote && now - b.placedAt >= b.timer) this.explodeBomb(b);
      }
      this.clearBurntCrates();
      // one sound per batch, including chain reactions and remote detonation
      if (this.bombs.some((b) => b.exploded)) sfx.play("blast");
      this.bombs = this.bombs.filter((b) => !b.exploded);

      this.explosions = this.explosions.filter((e) => e.until > now);

      // player input/movement
      let dx = 0,
        dy = 0;
      if (this.keys["ArrowLeft"] || this.keys["KeyA"]) dx -= 1;
      if (this.keys["ArrowRight"] || this.keys["KeyD"]) dx += 1;
      if (this.keys["ArrowUp"] || this.keys["KeyW"]) dy -= 1;
      if (this.keys["ArrowDown"] || this.keys["KeyS"]) dy += 1;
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
        const cell = cellKey(enemy.centerRow, enemy.centerCol);
        if (enemy.decidedCell === null || (enemy.decidedCell !== cell && atCellCentre(enemy))) {
          enemy.dir = this.pickEnemyDir(enemy, now);
          enemy.decidedCell = cell;
        }
        const vec = dirVec(enemy.dir);
        const prevX = enemy.x,
          prevY = enemy.y;
        this.moveEntity(enemy, vec.dx, vec.dy, dt);
        if (enemy.x === prevX && enemy.y === prevY) {
          enemy.decidedCell = null; // force re-pick next frame
        }

        if (explosionRects.some((r) => rectsOverlap(r, enemy.rect()))) {
          this.dyingEnemies.push({ x: enemy.x, y: enemy.y, size: enemy.size, startedAt: now });
          enemy.alive = false;
        }

        if (enemy.alive && rectsOverlap(enemy.rect(), this.player.rect())) {
          this.hurtPlayer();
        }
      }

      if (this.state === "playing" && this.enemies.length && this.enemies.every((e) => !e.alive)) {
        sfx.play("levelClear");
        if (this.level >= MAX_LEVEL) {
          this.endGame("won", "You Beat All 10 Levels!");
        } else {
          this.state = "levelClear";
          this.showOverlay(
            `Level ${this.level} Cleared!\nPress Space or Enter to continue`,
            false
          );
        }
      }
      this.debris = this.debris.filter((d) => now - d.startedAt < EXPLOSION_DURATION);
      this.dyingEnemies = this.dyingEnemies.filter((d) => now - d.startedAt < DEATH_DURATION);
      this.updateHud();
    }

    pickEnemyDir(enemy, now) {
      const type = ENEMY_TYPES[enemy.type];
      const { reactionMs } = enemySenses(this.config, enemy.type);
      const flames = type.avoidsBombs ? lethalTiles(this.explosions, now) : [];
      const fire = new Set(flames.map((e) => cellKey(e.row, e.col)));
      const repick = now > enemy.changeDirAt;
      if (repick) enemy.changeDirAt = now + 500 + Math.random() * 700;
      return chooseDirection({
        from: { row: enemy.centerRow, col: enemy.centerCol },
        target: { row: this.player.centerRow, col: this.player.centerCol },
        dir: enemy.dir,
        repick,
        blocked: (row, col) =>
          this.tileSolid(row, col) ||
          Boolean(this.bombAt(row, col)) ||
          fire.has(cellKey(row, col)),
        danger: dangerCells(this.grid, threatsFor(this.bombs, enemy, now, reactionMs), this.bombs),
        chaseBias: this.config.chaseBias * type.chaseMul,
        hunts: type.hunts,
      });
    }

    endGame(state, title) {
      this.state = state;
      this.endedAt = this.time;
      this.showOverlay(`${title}\nPress Space or Enter to restart`);
    }

    pause() {
      if (this.state !== "playing") return;
      this.state = "paused";
      this.showOverlay("Paused\nPress P or Esc to resume", false);
    }

    resume() {
      if (this.state !== "paused") return;
      this.state = "playing";
      this.hideOverlay();
    }

    showOverlay(text, showRestart = true) {
      overlayTextEl.textContent = text;
      restartBtn.style.display = showRestart ? "" : "none";
      overlayEl.classList.remove("hidden");
    }

    hideOverlay() {
      overlayEl.classList.add("hidden");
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

      const now = this.time;

      for (const e of this.explosions) {
        if (e.until <= now) continue;
        this.drawExplosionTile(e.row, e.col);
      }

      // Destroyed crate debris — shrinks and fades on top of the explosion fire
      for (const d of this.debris) {
        const t = Math.min(1, (now - d.startedAt) / EXPLOSION_DURATION);
        if (t >= 1) continue;
        const x = d.col * CELL, y = d.row * CELL;
        const inset = 2 + t * 14;
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = "#b5792f";
        ctx.fillRect(x + inset, y + inset, CELL - inset * 2, CELL - inset * 2);
        ctx.globalAlpha = 1;
      }

      for (const enemy of this.enemies) {
        if (enemy.alive) this.drawGhost(enemy, ...ENEMY_COLORS[enemy.type]);
      }

      // Enemy death animation: on-fire flicker then ash fade
      for (const d of this.dyingEnemies) {
        const t = Math.min(1, (now - d.startedAt) / DEATH_DURATION);
        if (t >= 1) continue;
        const cx = d.x + d.size / 2;
        const cy = d.y + d.size / 2;
        ctx.save();
        ctx.translate(cx, cy);
        if (t < 0.5) {
          ctx.fillStyle = Math.floor(now / 80) % 2 === 0 ? "#ff6600" : "#ff2200";
          ctx.beginPath();
          ctx.arc(0, 0, d.size / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const phase = (t - 0.5) / 0.5;
          ctx.globalAlpha = 1 - phase;
          ctx.fillStyle = "#888";
          ctx.beginPath();
          ctx.arc(0, 0, (d.size / 2) * (1 - phase * 0.85), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      const flashOff = now < this.player.invulnUntil && Math.floor(now / 100) % 2 === 0;
      if (!flashOff) this.drawCharacter(this.player, "#3aa0ff", "#1a5fa8");
    }

    drawItem(it) {
      const c = cellCenter(it.row, it.col);
      ctx.save();
      ctx.translate(c.x, c.y);
      const colors = { bomb: "#333", range: "#ff7a1a", speed: "#38d174", life: "#ff4d6d", remote: "#1a6b8a" };
      ctx.fillStyle = colors[it.type] || "#fff";
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      if (it.type === "remote") {
        // Clock face ring
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.stroke();
        // Hour hand (~10 o'clock position)
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-3, -4);
        ctx.stroke();
        // Minute hand (pointing to 12)
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -6);
        ctx.stroke();
        // Centre dot
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(0, 0, 1.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "#fff";
        ctx.font = "bold 13px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const label = { bomb: "B", range: "R", speed: "S", life: "+" }[it.type] || "?";
        ctx.fillText(label, 0, 1);
      }
      ctx.restore();
    }

    drawBomb(b) {
      const c = cellCenter(b.row, b.col);
      const age = this.time - b.placedAt;
      const pulse = 1 + 0.12 * Math.sin(age / 100);
      ctx.save();
      ctx.translate(c.x, c.y + 2);
      ctx.scale(pulse, pulse);
      if (b.remote) {
        // Glowing cyan ring — clearly marks remote-detonatable bombs
        ctx.shadowColor = "#00ddff";
        ctx.shadowBlur = 12;
        ctx.strokeStyle = "#00ddff";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      // Remote bombs have a blue body; timed bombs are classic dark
      ctx.fillStyle = b.remote ? "#1a2a6e" : "#222";
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      // Remote bombs have a cyan fuse; timed bombs have an orange fuse
      ctx.strokeStyle = b.remote ? "#00ccff" : "#ff8a00";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(6, -12);
      ctx.lineTo(10, -20);
      ctx.stroke();
      if (b.remote) {
        // "R" label leaves no doubt about which bombs are remote-detonatable
        ctx.fillStyle = "#00ddff";
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("R", 0, 1);
      }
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
      ctx.moveTo(eyeX + 4 + 3, eyeY - 2);
      ctx.arc(eyeX + 4, eyeY - 2, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawGhost(entity, fill, stroke) {
      const cx = entity.x + entity.size / 2;
      const cy = entity.y + entity.size / 2;
      const r  = entity.size / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle   = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth   = 2;

      // Ghost silhouette: dome top + wavy scalloped bottom
      ctx.beginPath();
      // In canvas (y-down) coords angles increase clockwise, so anticlockwise=false sweeps
      // π→3π/2→2π which passes over the top of the screen — drawing the dome, not an inverted U.
      ctx.arc(0, -r * 0.1, r * 0.9, Math.PI, 0, false);
      ctx.lineTo(r * 0.9, r * 0.7);
      ctx.quadraticCurveTo( r * 0.9,  r * 1.05,  r * 0.3, r * 0.7);
      ctx.quadraticCurveTo( 0,        r * 1.05, -r * 0.3, r * 0.7);
      ctx.quadraticCurveTo(-r * 0.9,  r * 1.05, -r * 0.9, r * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // White oval eyes
      const eyeY       = -r * 0.2;
      const eyeSpacing =  r * 0.28;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.ellipse(-eyeSpacing, eyeY, r * 0.18, r * 0.22, 0, 0, Math.PI * 2);
      ctx.moveTo(eyeSpacing + r * 0.18, eyeY);
      ctx.ellipse( eyeSpacing, eyeY, r * 0.18, r * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dark pupils — offset in the entity's facing direction
      const off = dirVec(entity.dir);
      const px = off.dx * r * 0.09;
      const py = off.dy * r * 0.12;
      ctx.fillStyle = "#222";
      ctx.beginPath();
      ctx.arc(-eyeSpacing + px, eyeY + py, r * 0.09, 0, Math.PI * 2);
      ctx.moveTo(eyeSpacing + px + r * 0.09, eyeY + py);
      ctx.arc( eyeSpacing + px, eyeY + py, r * 0.09, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function startGame() {
    game = new Game();
  }

  const ACTIONS = {
    pause:     () => game.pause(),
    resume:    () => game.resume(),
    bomb:      () => game.placeBomb(),
    detonate:  () => game.detonateRemoteBombs(),
    nextLevel: () => game.loadLevel(game.level + 1),
    restart:   () => startGame(),
    mute:      () => { sfx.toggleMute(); labelMuteButton(); },
  };

  // The button never takes focus, so Space and Enter stay with the game.
  muteBtn.addEventListener("mousedown", (e) => e.preventDefault());
  muteBtn.addEventListener("click", ACTIONS.mute);
  window.addEventListener("pointerdown", () => sfx.unlock());

  window.addEventListener("keydown", (e) => {
    const modified = e.ctrlKey || e.metaKey || e.altKey;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "Enter", "KeyE"].includes(e.code)) {
      e.preventDefault();
    }
    if (!game) return;
    // Browser shortcuts must not move the player; their keyup may never arrive.
    if (!modified) game.keys[e.code] = true;
    sfx.unlock();
    const action = keyAction(game.state, e.code, {
      key: e.key,
      repeat: e.repeat,
      modified,
      msSinceEnd: game.time - game.endedAt,
    });
    if (action) ACTIONS[action]();
  });

  window.addEventListener("keyup", (e) => {
    if (!game) return;
    game.keys[e.code] = false;
  });

  // Keyup events are lost once focus leaves, so release everything and pause.
  function onFocusLost() {
    if (!game) return;
    game.keys = {};
    game.pause();
  }

  window.addEventListener("blur", onFocusLost);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) onFocusLost();
  });

  restartBtn.addEventListener("click", startGame);

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.max(0, Math.min(MAX_FRAME_DT, (now - lastTime) / 1000));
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
