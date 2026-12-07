(() => {
  const CANVAS_W = 540;
  const CANVAS_H = 780;
  const HIGH_SCORE_KEY = 'star_vanguard_highscore';

  const DIFFICULTIES = {
    easy: { enemyHpMult: 0.8, bulletSpeedMult: 0.82, spawnRateMult: 0.85, lives: 4, bombs: 3 },
    normal: { enemyHpMult: 1.0, bulletSpeedMult: 1.0, spawnRateMult: 1.0, lives: 3, bombs: 2 },
    hard: { enemyHpMult: 1.32, bulletSpeedMult: 1.24, spawnRateMult: 1.22, lives: 3, bombs: 2 },
  };

  const POWERUP_META = {
    P: { color: '#ff5c8a', label: 'P', desc: 'POWER UP!' },
    S: { color: '#48e5ff', label: 'S', desc: 'SHIELD ON!' },
    B: { color: '#ffd166', label: 'B', desc: 'BOMB +1!' },
    H: { color: '#42f59b', label: '+', desc: 'REPAIR!' },
  };

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  // DOM Elements
  const startOverlay = document.getElementById('startOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const startBtn = document.getElementById('startBtn');
  const resumeBtn = document.getElementById('resumeBtn');
  const restartFromPauseBtn = document.getElementById('restartFromPauseBtn');
  const restartBtn = document.getElementById('restartBtn');
  const autoFireBtn = document.getElementById('autoFireBtn');
  const muteBtn = document.getElementById('muteBtn');
  const diffButtons = Array.from(document.querySelectorAll('.diff-btn'));

  const hudScore = document.getElementById('hud-score');
  const hudHigh = document.getElementById('hud-high');
  const hudWave = document.getElementById('hud-wave');
  const hudCombo = document.getElementById('hud-combo');
  const hudLives = document.getElementById('hud-lives');
  const hudBombs = document.getElementById('hud-bombs');
  const hudWeapon = document.getElementById('hud-weapon');

  const finalScoreEl = document.getElementById('finalScore');
  const finalHighEl = document.getElementById('finalHigh');
  const finalWaveEl = document.getElementById('finalWave');
  const finalKillsEl = document.getElementById('finalKills');
  const newRecordBadge = document.getElementById('newRecordBadge');

  const sound = new SoundEngine();

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function distSq(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  class StarVanguardGame {
    constructor() {
      this.state = 'start'; // 'start' | 'playing' | 'paused' | 'gameover'
      this.difficultyKey = 'normal';
      this.highScore = Number(localStorage.getItem(HIGH_SCORE_KEY) || 0);
      this.autoFire = true;
      this.muted = false;

      this.keys = new Set();
      this.pointer = { active: false, lastX: 0, lastY: 0 };

      this.stars = this._createStars();
      this.nebulas = this._createNebulas();
      this.lastTime = 0;

      this._resetRunData();
      this._bindEvents();
      this._syncHUD();

      requestAnimationFrame((ts) => this._loop(ts));
    }

    _createStars() {
      const layers = [
        { count: 48, speed: 32, size: 1.2, alpha: 0.45 },
        { count: 34, speed: 70, size: 1.8, alpha: 0.7 },
        { count: 18, speed: 135, size: 2.4, alpha: 0.95 },
      ];
      const list = [];
      for (const layer of layers) {
        for (let i = 0; i < layer.count; i++) {
          list.push({
            x: Math.random() * CANVAS_W,
            y: Math.random() * CANVAS_H,
            speed: layer.speed,
            size: layer.size,
            alpha: layer.alpha,
            twinkle: Math.random() * Math.PI * 2,
          });
        }
      }
      return list;
    }

    _createNebulas() {
      return [
        { x: 110, y: 160, r: 170, color: 'rgba(58, 123, 255, 0.08)', speed: 14 },
        { x: 420, y: 460, r: 210, color: 'rgba(255, 77, 157, 0.07)', speed: 18 },
        { x: 240, y: 690, r: 160, color: 'rgba(72, 229, 255, 0.06)', speed: 12 },
      ];
    }

    _resetRunData() {
      const cfg = DIFFICULTIES[this.difficultyKey];
      this.score = 0;
      this.kills = 0;
      this.wave = 1;
      this.waveProgress = 0;
      this.waveTarget = 12;
      this.waveBannerTimer = 2.0;
      this.bossWarningTimer = 0;

      this.combo = 1.0;
      this.comboTimer = 0;

      this.shake = 0;
      this.bombFlash = 0;
      this.bombCooldown = 0;
      this.spawnTimer = 0.8;
      this.missileTimer = 0;

      this.player = {
        x: CANVAS_W / 2,
        y: CANVAS_H - 95,
        radius: 5,
        visualW: 34,
        speed: 365,
        focusSpeed: 175,
        lives: cfg.lives,
        maxLives: 5,
        bombs: cfg.bombs,
        maxBombs: 5,
        weaponLevel: 1,
        shield: false,
        invulnTimer: 0,
        fireCooldown: 0,
        focus: false,
        bank: 0,
      };

      this.playerBullets = [];
      this.enemyBullets = [];
      this.enemies = [];
      this.powerups = [];
      this.particles = [];
      this.shockwaves = [];
      this.floatingTexts = [];
    }

    _bindEvents() {
      window.addEventListener('keydown', (e) => {
        const code = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
          e.preventDefault();
        }
        this.keys.add(code);

        if (this.state === 'start' && (code === 'Space' || code === 'Enter')) {
          this.startGame();
          return;
        }
        if (this.state === 'gameover' && (code === 'Space' || code === 'Enter')) {
          this.startGame();
          return;
        }

        if (code === 'KeyP' || code === 'Escape') {
          this.togglePause();
        } else if (code === 'KeyF') {
          this.toggleAutoFire();
        } else if (code === 'KeyM') {
          this.toggleMute();
        } else if ((code === 'KeyX' || code === 'KeyB') && this.state === 'playing') {
          this.useBomb();
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keys.delete(e.code);
      });

      window.addEventListener('blur', () => {
        this.keys.clear();
        this.pointer.active = false;
        if (this.state === 'playing') {
          this.togglePause(true);
        }
      });

      const toCanvasCoords = (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        return {
          x: ((clientX - rect.left) / rect.width) * CANVAS_W,
          y: ((clientY - rect.top) / rect.height) * CANVAS_H,
        };
      };

      canvas.addEventListener('pointerdown', (e) => {
        sound.init();
        if (this.state !== 'playing') return;
        const pt = toCanvasCoords(e.clientX, e.clientY);
        this.pointer.active = true;
        this.pointer.lastX = pt.x;
        this.pointer.lastY = pt.y;
        canvas.setPointerCapture(e.pointerId);
      });

      canvas.addEventListener('pointermove', (e) => {
        if (!this.pointer.active || this.state !== 'playing') return;
        const pt = toCanvasCoords(e.clientX, e.clientY);
        const dx = pt.x - this.pointer.lastX;
        const dy = pt.y - this.pointer.lastY;
        this.pointer.lastX = pt.x;
        this.pointer.lastY = pt.y;
        this.player.x = clamp(this.player.x + dx, 22, CANVAS_W - 22);
        this.player.y = clamp(this.player.y + dy, 32, CANVAS_H - 28);
        this.player.bank = clamp(dx * 0.08, -1, 1);
      });

      const stopPointer = () => {
        this.pointer.active = false;
      };
      canvas.addEventListener('pointerup', stopPointer);
      canvas.addEventListener('pointercancel', stopPointer);

      diffButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          diffButtons.forEach((b) => b.classList.remove('selected'));
          btn.classList.add('selected');
          this.difficultyKey = btn.dataset.diff;
        });
      });

      startBtn.addEventListener('click', () => this.startGame());
      resumeBtn.addEventListener('click', () => this.togglePause(false));
      restartFromPauseBtn.addEventListener('click', () => this.startGame());
      restartBtn.addEventListener('click', () => this.startGame());
      autoFireBtn.addEventListener('click', () => this.toggleAutoFire());
      muteBtn.addEventListener('click', () => this.toggleMute());
    }

    startGame() {
      sound.init();
      this._resetRunData();
      this.state = 'playing';
      startOverlay.classList.remove('active');
      pauseOverlay.classList.remove('active');
      gameOverOverlay.classList.remove('active');
      this._syncHUD();
    }

    togglePause(forcePause = null) {
      if (this.state !== 'playing' && this.state !== 'paused') return;
      const shouldPause = forcePause !== null ? forcePause : this.state === 'playing';
      this.state = shouldPause ? 'paused' : 'playing';
      pauseOverlay.classList.toggle('active', shouldPause);
      if (!shouldPause) {
        this.lastTime = performance.now();
      }
    }

    toggleAutoFire() {
      this.autoFire = !this.autoFire;
      autoFireBtn.textContent = `AUTO: ${this.autoFire ? 'ON' : 'OFF'}`;
      autoFireBtn.classList.toggle('active', this.autoFire);
    }

    toggleMute() {
      this.muted = !this.muted;
      sound.setMuted(this.muted);
      muteBtn.textContent = `SFX: ${this.muted ? 'OFF' : 'ON'}`;
      muteBtn.classList.toggle('active', !this.muted);
    }

    _loop(timestamp) {
      const rawDt = (timestamp - (this.lastTime || timestamp)) / 1000;
      const dt = Math.min(rawDt, 0.05);
      this.lastTime = timestamp;

      if (this.state === 'playing') {
        this._update(dt);
      } else {
        this._updateBackground(dt * 0.45);
      }

      this._render();
      requestAnimationFrame((ts) => this._loop(ts));
    }

    _updateBackground(dt) {
      const boost = this.waveBannerTimer > 0 ? 1.8 : 1.0;
      for (const s of this.stars) {
        s.y += s.speed * boost * dt;
        s.twinkle += dt * 3;
        if (s.y > CANVAS_H) {
          s.y = -4;
          s.x = Math.random() * CANVAS_W;
        }
      }
      for (const n of this.nebulas) {
        n.y += n.speed * dt;
        if (n.y - n.r > CANVAS_H) {
          n.y = -n.r;
          n.x = rand(60, CANVAS_W - 60);
        }
      }
    }

    _update(dt) {
      this._updateBackground(dt);

      if (this.waveBannerTimer > 0) this.waveBannerTimer -= dt;
      if (this.bossWarningTimer > 0) this.bossWarningTimer -= dt;
      if (this.bombCooldown > 0) this.bombCooldown -= dt;
      if (this.bombFlash > 0) this.bombFlash = Math.max(0, this.bombFlash - dt * 2.2);
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 28);

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) {
          this.combo = 1.0;
        }
      }

      this._updatePlayer(dt);
      this._updateWaveDirector(dt);
      this._updatePlayerBullets(dt);
      this._updateEnemies(dt);
      this._updateEnemyBullets(dt);
      this._updatePowerups(dt);
      this._updateEffects(dt);
      this._syncHUD();
    }

    _updatePlayer(dt) {
      const p = this.player;
      if (p.invulnTimer > 0) p.invulnTimer -= dt;
      if (p.fireCooldown > 0) p.fireCooldown -= dt;

      let mx = 0;
      let my = 0;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) mx -= 1;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) mx += 1;
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) my -= 1;
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) my += 1;

      p.focus = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

      if (mx !== 0 || my !== 0) {
        const len = Math.hypot(mx, my);
        mx /= len;
        my /= len;
        const moveSpeed = p.focus ? p.focusSpeed : p.speed;
        p.x = clamp(p.x + mx * moveSpeed * dt, 22, CANVAS_W - 22);
        p.y = clamp(p.y + my * moveSpeed * dt, 32, CANVAS_H - 28);
        p.bank += (mx - p.bank) * Math.min(1, dt * 12);
      } else if (!this.pointer.active) {
        p.bank += (0 - p.bank) * Math.min(1, dt * 10);
      }

      const firing =
        this.autoFire ||
        this.keys.has('Space') ||
        this.keys.has('KeyZ') ||
        this.pointer.active;

      if (firing && p.fireCooldown <= 0) {
        this._firePlayerWeapons();
      }

      if (p.weaponLevel >= 4 && firing) {
        this.missileTimer -= dt;
        if (this.missileTimer <= 0) {
          this.missileTimer = 0.48;
          this._spawnHomingMissiles();
        }
      }
    }

    _firePlayerWeapons() {
      const p = this.player;
      const lvl = p.weaponLevel;
      const spreadScale = p.focus ? 0.45 : 1.0;

      const intervals = [0.135, 0.12, 0.11, 0.1];
      p.fireCooldown = intervals[lvl - 1];

      const addBolt = (ox, oy, angleDeg = 0, damage = 1, color = '#48e5ff', width = 4, height = 16) => {
        const rad = (angleDeg * Math.PI) / 180;
        const speed = 760;
        this.playerBullets.push({
          x: p.x + ox,
          y: p.y + oy,
          vx: Math.sin(rad) * speed,
          vy: -Math.cos(rad) * speed,
          damage,
          color,
          width,
          height,
          homing: false,
        });
      };

      if (lvl === 1) {
        addBolt(-8, -14, 0, 1.0);
        addBolt(8, -14, 0, 1.0);
      } else if (lvl === 2) {
        addBolt(0, -18, 0, 1.15, '#5cf2ff', 5, 18);
        addBolt(-10, -12, -8 * spreadScale, 1.0);
        addBolt(10, -12, 8 * spreadScale, 1.0);
      } else if (lvl === 3) {
        addBolt(-6, -18, -2 * spreadScale, 1.1, '#7cf7ff', 4.5, 18);
        addBolt(6, -18, 2 * spreadScale, 1.1, '#7cf7ff', 4.5, 18);
        addBolt(-14, -10, -11 * spreadScale, 0.95);
        addBolt(14, -10, 11 * spreadScale, 0.95);
        // Side wingman pods
        addBolt(-24, 2, 0, 0.85, '#42f59b', 3.5, 14);
        addBolt(24, 2, 0, 0.85, '#42f59b', 3.5, 14);
      } else {
        addBolt(0, -20, 0, 1.35, '#ff7be5', 5.5, 20);
        addBolt(-9, -16, -4 * spreadScale, 1.15, '#7cf7ff', 4.5, 18);
        addBolt(9, -16, 4 * spreadScale, 1.15, '#7cf7ff', 4.5, 18);
        addBolt(-16, -10, -12 * spreadScale, 1.0);
        addBolt(16, -10, 12 * spreadScale, 1.0);
        // Wingman pods
        addBolt(-25, 2, 0, 1.0, '#42f59b', 4, 15);
        addBolt(25, 2, 0, 1.0, '#42f59b', 4, 15);
      }

      sound.shoot(lvl);
    }

    _spawnHomingMissiles() {
      const p = this.player;
      for (const side of [-1, 1]) {
        this.playerBullets.push({
          x: p.x + side * 20,
          y: p.y - 4,
          vx: side * 120,
          vy: -360,
          damage: 2.2,
          color: '#ffd166',
          width: 5,
          height: 12,
          homing: true,
          speed: 520,
        });
      }
    }

    _updateWaveDirector(dt) {
      const isBossWave = this.wave % 3 === 0;
      const bossAlive = this.enemies.some((e) => e.type === 'boss');

      if (isBossWave) {
        if (!bossAlive && this.waveProgress === 0 && this.bossWarningTimer <= 0) {
          this.bossWarningTimer = 2.1;
          sound.bossWarning();
          this.waveProgress = 1; // Boss warning started
        } else if (this.waveProgress === 1 && this.bossWarningTimer <= 0) {
          this._spawnBoss();
          this.waveProgress = 2; // Boss active
        }
        return;
      }

      if (this.waveProgress >= this.waveTarget) {
        if (this.enemies.length === 0) {
          this._advanceWave();
        }
        return;
      }

      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const cfg = DIFFICULTIES[this.difficultyKey];
        const baseInterval = Math.max(0.36, 1.08 - this.wave * 0.06);
        this.spawnTimer = baseInterval / cfg.spawnRateMult;
        this._spawnWaveEnemy();
      }
    }

    _advanceWave() {
      this.wave += 1;
      this.waveProgress = 0;
      this.waveTarget = 10 + this.wave * 3;
      this.waveBannerTimer = 2.0;
      this.spawnTimer = 0.7;
    }

    _spawnWaveEnemy() {
      const cfg = DIFFICULTIES[this.difficultyKey];
      const hpScale = (1 + (this.wave - 1) * 0.18) * cfg.enemyHpMult;
      const roll = Math.random();

      if (this.wave >= 2 && roll > 0.78) {
        // Cruiser
        this.enemies.push({
          type: 'cruiser',
          x: rand(60, CANVAS_W - 60),
          y: -36,
          vx: rand(-35, 35),
          vy: 56,
          radius: 26,
          hp: Math.round(18 * hpScale),
          maxHp: Math.round(18 * hpScale),
          score: 320,
          fireTimer: rand(0.9, 1.6),
          flash: 0,
          age: 0,
        });
        this.waveProgress += 2;
      } else if (this.wave >= 2 && roll > 0.62) {
        // Laser Drone
        this.enemies.push({
          type: 'laser',
          x: rand(48, CANVAS_W - 48),
          y: -28,
          targetY: rand(85, 165),
          vx: 0,
          vy: 120,
          radius: 19,
          hp: Math.round(9 * hpScale),
          maxHp: Math.round(9 * hpScale),
          score: 260,
          laserState: 'entering', // entering -> charging -> firing -> leaving
          stateTimer: 0,
          flash: 0,
          age: 0,
        });
        this.waveProgress += 2;
      } else if (roll > 0.35) {
        // Striker formation (pair)
        const centerX = rand(80, CANVAS_W - 80);
        for (const offset of [-32, 32]) {
          this.enemies.push({
            type: 'striker',
            x: clamp(centerX + offset, 30, CANVAS_W - 30),
            baseX: clamp(centerX + offset, 50, CANVAS_W - 50),
            y: -24,
            vy: 105,
            radius: 17,
            hp: Math.round(5 * hpScale),
            maxHp: Math.round(5 * hpScale),
            score: 140,
            fireTimer: rand(0.6, 1.4),
            flash: 0,
            age: rand(0, 2),
          });
        }
        this.waveProgress += 2;
      } else {
        // Scout trio
        const startX = rand(70, CANVAS_W - 70);
        for (let i = 0; i < 3; i++) {
          this.enemies.push({
            type: 'scout',
            x: clamp(startX + (i - 1) * 40, 28, CANVAS_W - 28),
            y: -20 - i * 24,
            vx: rand(-25, 25),
            vy: 155 + this.wave * 5,
            radius: 14,
            hp: Math.round(2.5 * hpScale),
            maxHp: Math.round(2.5 * hpScale),
            score: 90,
            fireTimer: rand(0.45, 1.3),
            flash: 0,
            age: 0,
          });
        }
        this.waveProgress += 3;
      }
    }

    _spawnBoss() {
      const cfg = DIFFICULTIES[this.difficultyKey];
      const tier = Math.floor(this.wave / 3);
      const maxHp = Math.round((210 + tier * 130) * cfg.enemyHpMult);
      this.enemies.push({
        type: 'boss',
        name: `DREADNOUGHT MK-${tier}`,
        x: CANVAS_W / 2,
        y: -80,
        targetY: 118,
        vx: 85 + tier * 12,
        vy: 85,
        radius: 52,
        hp: maxHp,
        maxHp,
        score: 2500 * tier,
        fireTimer: 1.0,
        spiralAngle: 0,
        spiralTimer: 0.16,
        minionTimer: 5.5,
        flash: 0,
        age: 0,
        tier,
      });
    }

    _updatePlayerBullets(dt) {
      for (let i = this.playerBullets.length - 1; i >= 0; i--) {
        const b = this.playerBullets[i];

        if (b.homing && this.enemies.length > 0) {
          let nearest = null;
          let bestD2 = Infinity;
          for (const e of this.enemies) {
            const d2 = distSq(b.x, b.y, e.x, e.y);
            if (d2 < bestD2) {
              bestD2 = d2;
              nearest = e;
            }
          }
          if (nearest) {
            const angle = Math.atan2(nearest.y - b.y, nearest.x - b.x);
            const targetVx = Math.cos(angle) * b.speed;
            const targetVy = Math.sin(angle) * b.speed;
            b.vx += (targetVx - b.vx) * Math.min(1, dt * 8);
            b.vy += (targetVy - b.vy) * Math.min(1, dt * 8);
          }
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        if (b.y < -30 || b.y > CANVAS_H + 30 || b.x < -30 || b.x > CANVAS_W + 30) {
          this.playerBullets.splice(i, 1);
          continue;
        }

        let hit = false;
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          const hitRadius = e.radius + b.width * 0.6;
          if (distSq(b.x, b.y, e.x, e.y) <= hitRadius * hitRadius) {
            this._damageEnemy(e, j, b.damage, b.x, b.y);
            hit = true;
            break;
          }
        }

        if (hit) {
          this.playerBullets.splice(i, 1);
        }
      }
    }

    _damageEnemy(enemy, index, dmg, hitX, hitY) {
      enemy.hp -= dmg;
      enemy.flash = 0.08;
      sound.hit();
      this._spawnParticles(hitX, hitY, '#8ef5ff', 3, 95);

      if (enemy.hp <= 0) {
        this._destroyEnemy(enemy, index);
      }
    }

    _destroyEnemy(enemy, index) {
      this.enemies.splice(index, 1);
      this.kills += 1;

      this.combo = Math.min(8.0, Number((this.combo + 0.2).toFixed(1)));
      this.comboTimer = 3.5;

      const gained = Math.round(enemy.score * this.combo);
      this.score += gained;
      if (this.score > this.highScore) {
        this.highScore = this.score;
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      }

      const isBoss = enemy.type === 'boss';
      const isLarge = isBoss || enemy.type === 'cruiser';

      sound.explode(isLarge);
      this.shake = Math.max(this.shake, isBoss ? 18 : isLarge ? 8 : 3.5);

      this._spawnParticles(
        enemy.x,
        enemy.y,
        isBoss ? '#ffd166' : '#ff6b9d',
        isBoss ? 55 : isLarge ? 26 : 14,
        isBoss ? 290 : 180
      );
      this.shockwaves.push({
        x: enemy.x,
        y: enemy.y,
        r: 8,
        maxR: isBoss ? 190 : isLarge ? 75 : 42,
        color: isBoss ? '#ffd166' : '#ff6b9d',
        alpha: 0.9,
      });

      this._addFloatingText(enemy.x, enemy.y - 10, `+${gained}`, '#ffd166');

      if (isBoss) {
        // Clear all enemy bullets on boss kill & drop rewards
        this.enemyBullets = [];
        this._spawnPowerup(enemy.x - 30, enemy.y, 'P');
        this._spawnPowerup(enemy.x + 30, enemy.y, 'H');
        this._spawnPowerup(enemy.x, enemy.y + 24, 'B');
        this._advanceWave();
      } else {
        const dropChance = enemy.type === 'cruiser' || enemy.type === 'laser' ? 0.38 : 0.14;
        if (Math.random() < dropChance) {
          this._spawnPowerup(enemy.x, enemy.y);
        }
      }
    }

    _spawnPowerup(x, y, forcedType = null) {
      let type = forcedType;
      if (!type) {
        const r = Math.random();
        if (r < 0.45) type = 'P';
        else if (r < 0.7) type = 'S';
        else if (r < 0.87) type = 'B';
        else type = 'H';
      }
      this.powerups.push({
        x,
        y,
        vy: 95,
        radius: 13,
        type,
        pulse: 0,
      });
    }

    _updateEnemies(dt) {
      const cfg = DIFFICULTIES[this.difficultyKey];
      const bSpeedMult = cfg.bulletSpeedMult;

      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        e.age += dt;
        if (e.flash > 0) e.flash -= dt;

        if (e.type === 'scout') {
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          if (e.x < 24 || e.x > CANVAS_W - 24) e.vx *= -1;
          e.fireTimer -= dt;
          if (e.fireTimer <= 0 && e.y > 20 && e.y < CANVAS_H * 0.65) {
            e.fireTimer = rand(1.4, 2.2);
            this._fireAimed(e.x, e.y + 10, 230 * bSpeedMult, '#ff5c8a');
          }
        } else if (e.type === 'striker') {
          e.y += e.vy * dt;
          e.x = clamp(e.baseX + Math.sin(e.age * 3.1) * 48, 24, CANVAS_W - 24);
          e.fireTimer -= dt;
          if (e.fireTimer <= 0 && e.y > 30 && e.y < CANVAS_H * 0.65) {
            e.fireTimer = 1.9;
            this._fireFan(e.x, e.y + 12, 3, 28, 210 * bSpeedMult, '#ff8e53');
          }
        } else if (e.type === 'cruiser') {
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          if (e.x < 40 || e.x > CANVAS_W - 40) e.vx *= -1;
          e.fireTimer -= dt;
          if (e.fireTimer <= 0 && e.y > 35 && e.y < CANVAS_H * 0.6) {
            e.fireTimer = 1.75;
            this._fireRing(e.x, e.y, 10, 175 * bSpeedMult, '#ffd166', e.age);
          }
        } else if (e.type === 'laser') {
          if (e.laserState === 'entering') {
            e.y += e.vy * dt;
            if (e.y >= e.targetY) {
              e.y = e.targetY;
              e.laserState = 'charging';
              e.stateTimer = 0.95;
            }
          } else if (e.laserState === 'charging') {
            e.stateTimer -= dt;
            if (e.stateTimer <= 0) {
              e.laserState = 'firing';
              e.stateTimer = 0.45;
            }
          } else if (e.laserState === 'firing') {
            e.stateTimer -= dt;
            // Check beam collision against player
            if (Math.abs(this.player.x - e.x) < 12 + this.player.radius && this.player.y > e.y) {
              this._damagePlayer();
            }
            if (e.stateTimer <= 0) {
              e.laserState = 'leaving';
            }
          } else {
            e.y += 165 * dt;
          }
        } else if (e.type === 'boss') {
          if (e.y < e.targetY) {
            e.y += e.vy * dt;
          } else {
            const enraged = e.hp <= e.maxHp * 0.5;
            const speedBoost = enraged ? 1.45 : 1.0;
            e.x += e.vx * speedBoost * dt;
            if (e.x < 78) {
              e.x = 78;
              e.vx = Math.abs(e.vx);
            } else if (e.x > CANVAS_W - 78) {
              e.x = CANVAS_W - 78;
              e.vx = -Math.abs(e.vx);
            }

            // Spiral pattern
            e.spiralTimer -= dt;
            if (e.spiralTimer <= 0) {
              e.spiralTimer = enraged ? 0.13 : 0.19;
              e.spiralAngle += enraged ? 0.34 : 0.28;
              const arms = enraged ? 6 : 4;
              for (let a = 0; a < arms; a++) {
                const ang = e.spiralAngle + (a * Math.PI * 2) / arms;
                this._spawnEnemyBullet(
                  e.x,
                  e.y + 18,
                  Math.cos(ang) * 185 * bSpeedMult,
                  Math.sin(ang) * 185 * bSpeedMult,
                  enraged ? '#ff4b5c' : '#ff5c8a',
                  5
                );
              }
            }

            // Aimed fan burst
            e.fireTimer -= dt;
            if (e.fireTimer <= 0) {
              e.fireTimer = enraged ? 1.35 : 1.9;
              this._fireFan(e.x, e.y + 34, enraged ? 7 : 5, 65, 240 * bSpeedMult, '#ffd166');
            }

            // Escort minions in phase 2
            if (enraged) {
              e.minionTimer -= dt;
              if (e.minionTimer <= 0) {
                e.minionTimer = 5.0;
                for (const side of [-1, 1]) {
                  this.enemies.push({
                    type: 'scout',
                    x: clamp(e.x + side * 65, 28, CANVAS_W - 28),
                    y: e.y + 20,
                    vx: side * 40,
                    vy: 150,
                    radius: 14,
                    hp: 3,
                    maxHp: 3,
                    score: 90,
                    fireTimer: 0.9,
                    flash: 0,
                    age: 0,
                  });
                }
              }
            }
          }
        }

        // Player body collision check
        const touchDist = e.radius + this.player.radius + 4;
        if (distSq(e.x, e.y, this.player.x, this.player.y) <= touchDist * touchDist) {
          this._damagePlayer();
        }

        if (e.type !== 'boss' && e.y > CANVAS_H + 50) {
          this.enemies.splice(i, 1);
        }
      }
    }

    _spawnEnemyBullet(x, y, vx, vy, color = '#ff5c8a', radius = 4.5) {
      this.enemyBullets.push({ x, y, vx, vy, color, radius });
    }

    _fireAimed(x, y, speed, color) {
      const ang = Math.atan2(this.player.y - y, this.player.x - x);
      this._spawnEnemyBullet(x, y, Math.cos(ang) * speed, Math.sin(ang) * speed, color, 4.5);
    }

    _fireFan(x, y, count, totalSpreadDeg, speed, color) {
      const baseAngle = Math.atan2(this.player.y - y, this.player.x - x);
      const spreadRad = (totalSpreadDeg * Math.PI) / 180;
      for (let i = 0; i < count; i++) {
        const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * spreadRad;
        const ang = baseAngle + offset;
        this._spawnEnemyBullet(x, y, Math.cos(ang) * speed, Math.sin(ang) * speed, color, 4.5);
      }
    }

    _fireRing(x, y, count, speed, color, angleOffset = 0) {
      for (let i = 0; i < count; i++) {
        const ang = angleOffset + (i * Math.PI * 2) / count;
        this._spawnEnemyBullet(x, y, Math.cos(ang) * speed, Math.sin(ang) * speed, color, 4.5);
      }
    }

    _updateEnemyBullets(dt) {
      const p = this.player;
      for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
        const b = this.enemyBullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        if (b.x < -20 || b.x > CANVAS_W + 20 || b.y < -20 || b.y > CANVAS_H + 20) {
          this.enemyBullets.splice(i, 1);
          continue;
        }

        const hitR = p.radius + b.radius * 0.75;
        if (distSq(b.x, b.y, p.x, p.y) <= hitR * hitR) {
          this.enemyBullets.splice(i, 1);
          this._damagePlayer();
        }
      }
    }

    _damagePlayer() {
      const p = this.player;
      if (p.invulnTimer > 0) return;

      if (p.shield) {
        p.shield = false;
        p.invulnTimer = 1.4;
        this.shake = 10;
        sound.shieldBreak();
        this._spawnParticles(p.x, p.y, '#48e5ff', 24, 210);
        this.shockwaves.push({ x: p.x, y: p.y, r: 14, maxR: 75, color: '#48e5ff', alpha: 0.9 });
        this._addFloatingText(p.x, p.y - 24, 'SHIELD BROKEN!', '#48e5ff');
        return;
      }

      p.lives -= 1;
      p.weaponLevel = Math.max(1, p.weaponLevel - 1);
      p.invulnTimer = 2.0;
      this.combo = 1.0;
      this.comboTimer = 0;
      this.shake = 15;
      sound.playerDamage();
      this._spawnParticles(p.x, p.y, '#ff4b5c', 28, 220);
      this.shockwaves.push({ x: p.x, y: p.y, r: 10, maxR: 85, color: '#ff4b5c', alpha: 0.9 });

      if (p.lives <= 0) {
        this._triggerGameOver();
      }
    }

    useBomb() {
      const p = this.player;
      if (p.bombs <= 0 || this.bombCooldown > 0) return;

      p.bombs -= 1;
      p.invulnTimer = Math.max(p.invulnTimer, 1.8);
      this.bombCooldown = 1.1;
      this.bombFlash = 0.85;
      this.shake = 18;
      sound.bomb();

      // Convert enemy bullets into bonus score sparks
      const cleared = this.enemyBullets.length;
      if (cleared > 0) {
        for (const b of this.enemyBullets) {
          this._spawnParticles(b.x, b.y, '#ffd166', 2, 70);
        }
        this.score += cleared * 15;
        this.enemyBullets = [];
      }

      this.shockwaves.push({
        x: p.x,
        y: p.y,
        r: 18,
        maxR: 620,
        color: '#ffd166',
        alpha: 1.0,
      });

      const bombDmg = 135 + this.wave * 15;
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        this._damageEnemy(e, i, bombDmg, e.x, e.y);
      }

      this._addFloatingText(p.x, p.y - 36, 'NOVA BOMB!', '#ffd166');
    }

    _updatePowerups(dt) {
      const p = this.player;
      for (let i = this.powerups.length - 1; i >= 0; i--) {
        const item = this.powerups[i];
        item.pulse += dt * 5;
        item.y += item.vy * dt;

        // Gentle magnet pull when near player
        const d2 = distSq(item.x, item.y, p.x, p.y);
        if (d2 < 120 * 120) {
          const d = Math.max(1, Math.sqrt(d2));
          item.x += ((p.x - item.x) / d) * 240 * dt;
          item.y += ((p.y - item.y) / d) * 240 * dt;
        }

        if (d2 <= (item.radius + 18) * (item.radius + 18)) {
          this._collectPowerup(item);
          this.powerups.splice(i, 1);
          continue;
        }

        if (item.y > CANVAS_H + 30) {
          this.powerups.splice(i, 1);
        }
      }
    }

    _collectPowerup(item) {
      const p = this.player;
      const meta = POWERUP_META[item.type];
      sound.powerup();

      if (item.type === 'P') {
        if (p.weaponLevel < 4) {
          p.weaponLevel += 1;
          this._addFloatingText(p.x, p.y - 24, `WEAPON LV.${p.weaponLevel}!`, meta.color);
        } else {
          this.score += 500;
          this._addFloatingText(p.x, p.y - 24, '+500 MAX POWER', meta.color);
        }
      } else if (item.type === 'S') {
        p.shield = true;
        this._addFloatingText(p.x, p.y - 24, meta.desc, meta.color);
      } else if (item.type === 'B') {
        if (p.bombs < p.maxBombs) {
          p.bombs += 1;
          this._addFloatingText(p.x, p.y - 24, meta.desc, meta.color);
        } else {
          this.score += 400;
          this._addFloatingText(p.x, p.y - 24, '+400 MAX BOMBS', meta.color);
        }
      } else if (item.type === 'H') {
        if (p.lives < p.maxLives) {
          p.lives += 1;
          this._addFloatingText(p.x, p.y - 24, 'LIFE +1!', meta.color);
        } else {
          this.score += 600;
          this._addFloatingText(p.x, p.y - 24, '+600 FULL HP', meta.color);
        }
      }
    }

    _spawnParticles(x, y, color, count, speed) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = rand(speed * 0.25, speed);
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: rand(0.22, 0.58),
          maxLife: 0.58,
          size: rand(1.8, 4.2),
          color,
        });
      }
    }

    _addFloatingText(x, y, text, color) {
      this.floatingTexts.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
    }

    _updateEffects(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.96;
        pt.vy *= 0.96;
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 8) + 90 * dt;
        sw.alpha -= dt * 1.9;
        if (sw.alpha <= 0 || sw.r >= sw.maxR) {
          this.shockwaves.splice(i, 1);
        }
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y -= 38 * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }

    _triggerGameOver() {
      this.state = 'gameover';
      const isNewRecord = this.score > 0 && this.score >= this.highScore;
      if (this.score > this.highScore) {
        this.highScore = this.score;
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      }

      finalScoreEl.textContent = this.score.toLocaleString();
      finalHighEl.textContent = this.highScore.toLocaleString();
      finalWaveEl.textContent = String(this.wave);
      finalKillsEl.textContent = String(this.kills);
      newRecordBadge.classList.toggle('hidden', !isNewRecord);
      gameOverOverlay.classList.add('active');
      this._syncHUD();
    }

    _syncHUD() {
      hudScore.textContent = String(this.score).padStart(6, '0');
      hudHigh.textContent = String(this.highScore).padStart(6, '0');
      hudWave.textContent = String(this.wave);
      hudCombo.textContent = `x${this.combo.toFixed(1)}`;
      hudWeapon.textContent = `LV.${this.player.weaponLevel}`;

      hudLives.innerHTML = '';
      for (let i = 0; i < this.player.lives; i++) {
        const pip = document.createElement('span');
        pip.className = 'pip-life';
        hudLives.appendChild(pip);
      }

      hudBombs.innerHTML = '';
      for (let i = 0; i < this.player.bombs; i++) {
        const pip = document.createElement('span');
        pip.className = 'pip-bomb';
        hudBombs.appendChild(pip);
      }
    }

    _render() {
      ctx.save();

      if (this.shake > 0.2) {
        ctx.translate(rand(-this.shake, this.shake), rand(-this.shake, this.shake));
      }

      // Deep space background
      ctx.fillStyle = '#030612';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      for (const n of this.nebulas) {
        const grad = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r);
        grad.addColorStop(0, n.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const s of this.stars) {
        const tw = 0.7 + 0.3 * Math.sin(s.twinkle);
        ctx.fillStyle = `rgba(220, 238, 255, ${s.alpha * tw})`;
        ctx.fillRect(s.x, s.y, s.size, s.size);
      }

      // Shockwaves
      for (const sw of this.shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.alpha);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Powerups
      for (const item of this.powerups) {
        const meta = POWERUP_META[item.type];
        const pulseR = item.radius + Math.sin(item.pulse) * 2;
        ctx.save();
        ctx.shadowColor = meta.color;
        ctx.shadowBlur = 14;
        ctx.fillStyle = meta.color;
        ctx.beginPath();
        ctx.arc(item.x, item.y, pulseR, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#050814';
        ctx.font = 'bold 13px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(meta.label, item.x, item.y + 0.5);
        ctx.restore();
      }

      // Player Bullets
      for (const b of this.playerBullets) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 10;
        ctx.fillStyle = b.color;
        ctx.fillRect(-b.width / 2, -b.height / 2, b.width, b.height);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-b.width / 4, -b.height / 2, b.width / 2, b.height * 0.7);
        ctx.restore();
      }

      // Enemies & Laser Beams
      for (const e of this.enemies) {
        this._renderEnemy(e);
      }

      // Enemy Bullets
      for (const b of this.enemyBullets) {
        ctx.save();
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 8;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Player
      if (this.state !== 'start') {
        this._renderPlayer();
      }

      // Particles
      for (const pt of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        ctx.restore();
      }

      // Floating Texts
      for (const ft of this.floatingTexts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.fillStyle = ft.color;
        ctx.font = 'bold 13px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      // Boss HP Bar
      const boss = this.enemies.find((e) => e.type === 'boss');
      if (boss) {
        this._renderBossBar(boss);
      }

      // Banners
      if (this.bossWarningTimer > 0) {
        this._renderWarningBanner();
      } else if (this.waveBannerTimer > 0 && this.state === 'playing') {
        this._renderWaveBanner();
      }

      // Nova Bomb Flash
      if (this.bombFlash > 0) {
        ctx.fillStyle = `rgba(255, 235, 165, ${this.bombFlash * 0.55})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      ctx.restore();
    }

    _renderPlayer() {
      const p = this.player;
      if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0) {
        return;
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1 - Math.abs(p.bank) * 0.14, 1);

      // Engine flame
      const flameLen = 14 + Math.random() * 8;
      ctx.fillStyle = '#48e5ff';
      ctx.beginPath();
      ctx.moveTo(-6, 14);
      ctx.lineTo(0, 14 + flameLen);
      ctx.lineTo(6, 14);
      ctx.closePath();
      ctx.fill();

      // Main fuselage
      ctx.shadowColor = '#48e5ff';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#1b3b73';
      ctx.strokeStyle = '#5ce8ff';
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.moveTo(0, -21);
      ctx.lineTo(17, 12);
      ctx.lineTo(7, 8);
      ctx.lineTo(4, 16);
      ctx.lineTo(-4, 16);
      ctx.lineTo(-7, 8);
      ctx.lineTo(-17, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cockpit
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#a8f7ff';
      ctx.beginPath();
      ctx.ellipse(0, -3, 4, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Wingman drones at Lv.3+
      if (p.weaponLevel >= 3) {
        for (const side of [-1, 1]) {
          ctx.fillStyle = '#42f59b';
          ctx.beginPath();
          ctx.arc(side * 25, 4, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Shield bubble
      if (p.shield) {
        ctx.strokeStyle = 'rgba(72, 229, 255, 0.78)';
        ctx.lineWidth = 2;
        ctx.fillStyle = 'rgba(72, 229, 255, 0.12)';
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Focus hitbox indicator
      if (p.focus) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ff4d9d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius + 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }

    _renderEnemy(e) {
      if (e.type === 'laser') {
        if (e.laserState === 'charging') {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 75, 92, 0.65)';
          ctx.setLineDash([8, 6]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(e.x, e.y + 12);
          ctx.lineTo(e.x, CANVAS_H);
          ctx.stroke();
          ctx.restore();
        } else if (e.laserState === 'firing') {
          ctx.save();
          ctx.shadowColor = '#ff4b5c';
          ctx.shadowBlur = 18;
          ctx.fillStyle = 'rgba(255, 75, 92, 0.5)';
          ctx.fillRect(e.x - 14, e.y + 12, 28, CANVAS_H - e.y);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(e.x - 5, e.y + 12, 10, CANVAS_H - e.y);
          ctx.restore();
        }
      }

      ctx.save();
      ctx.translate(e.x, e.y);
      const isFlash = e.flash > 0;

      if (e.type === 'scout') {
        ctx.fillStyle = isFlash ? '#ffffff' : '#ff4d88';
        ctx.beginPath();
        ctx.moveTo(0, 14);
        ctx.lineTo(13, -10);
        ctx.lineTo(0, -4);
        ctx.lineTo(-13, -10);
        ctx.closePath();
        ctx.fill();
      } else if (e.type === 'striker') {
        ctx.fillStyle = isFlash ? '#ffffff' : '#ff8e53';
        ctx.beginPath();
        ctx.moveTo(0, 16);
        ctx.lineTo(18, -4);
        ctx.lineTo(8, -14);
        ctx.lineTo(-8, -14);
        ctx.lineTo(-18, -4);
        ctx.closePath();
        ctx.fill();
      } else if (e.type === 'cruiser') {
        ctx.fillStyle = isFlash ? '#ffffff' : '#9c4dff';
        ctx.strokeStyle = '#e0b3ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 24);
        ctx.lineTo(24, 6);
        ctx.lineTo(20, -20);
        ctx.lineTo(-20, -20);
        ctx.lineTo(-24, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (e.type === 'laser') {
        ctx.fillStyle = isFlash ? '#ffffff' : '#ff4b5c';
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(0, 4, 6, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'boss') {
        const enraged = e.hp <= e.maxHp * 0.5;
        ctx.shadowColor = enraged ? '#ff4b5c' : '#a95cff';
        ctx.shadowBlur = 22;
        ctx.fillStyle = isFlash ? '#ffffff' : enraged ? '#8c1737' : '#321c6e';
        ctx.strokeStyle = enraged ? '#ff7086' : '#c084fc';
        ctx.lineWidth = 3;

        ctx.beginPath();
        ctx.moveTo(0, 46);
        ctx.lineTo(36, 24);
        ctx.lineTo(54, -10);
        ctx.lineTo(34, -40);
        ctx.lineTo(-34, -40);
        ctx.lineTo(-54, -10);
        ctx.lineTo(-36, 24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Boss core
        ctx.fillStyle = enraged ? '#ffd166' : '#48e5ff';
        ctx.beginPath();
        ctx.arc(0, 4, 15, 0, Math.PI * 2);
        ctx.fill();
      }

      // Health bar for multi-HP normal enemies
      if (e.type === 'cruiser' || e.type === 'laser') {
        const barW = 38;
        const pct = clamp(e.hp / e.maxHp, 0, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(-barW / 2, -e.radius - 10, barW, 4);
        ctx.fillStyle = '#42f59b';
        ctx.fillRect(-barW / 2, -e.radius - 10, barW * pct, 4);
      }

      ctx.restore();
    }

    _renderBossBar(boss) {
      const barW = CANVAS_W - 60;
      const x = 30;
      const y = 16;
      const pct = clamp(boss.hp / boss.maxHp, 0, 1);

      ctx.save();
      ctx.fillStyle = 'rgba(4, 8, 22, 0.8)';
      ctx.fillRect(x, y, barW, 18);
      ctx.fillStyle = pct <= 0.5 ? '#ff4b5c' : '#ff4d9d';
      ctx.fillRect(x + 2, y + 2, (barW - 4) * pct, 14);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.strokeRect(x, y, barW, 18);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${boss.name}  (${Math.ceil(boss.hp)} / ${boss.maxHp})`, CANVAS_W / 2, y + 32);
      ctx.restore();
    }

    _renderWaveBanner() {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.waveBannerTimer);
      ctx.fillStyle = 'rgba(10, 18, 42, 0.78)';
      ctx.fillRect(0, CANVAS_H * 0.42, CANVAS_W, 66);
      ctx.fillStyle = '#48e5ff';
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`WAVE ${this.wave}`, CANVAS_W / 2, CANVAS_H * 0.42 + 42);
      ctx.restore();
    }

    _renderWarningBanner() {
      const blink = Math.floor(this.bossWarningTimer * 8) % 2 === 0;
      if (!blink) return;
      ctx.save();
      ctx.fillStyle = 'rgba(255, 55, 80, 0.25)';
      ctx.fillRect(0, CANVAS_H * 0.4, CANVAS_W, 84);
      ctx.fillStyle = '#ff4b5c';
      ctx.font = '900 22px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ WARNING: BOSS APPROACHING ⚠', CANVAS_W / 2, CANVAS_H * 0.4 + 48);
      ctx.restore();
    }
  }

  new StarVanguardGame();
})();
