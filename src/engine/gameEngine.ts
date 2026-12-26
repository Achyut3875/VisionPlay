import { soundFX } from './sound';
import type {
  GameGenre,
  HudSnapshot,
  LevelData,
  MultiTouchControlsState,
  NetworkRole,
  NetworkStateSnapshot,
  PlayerSlot,
  PlayMode,
  QuickEditTool,
  RemotePlayerInput,
} from './types';

export const WORLD_W = 960;
export const WORLD_H = 540;

const GRAVITY = 1320;
const MOVE_ACCEL = 2500;
const AIR_ACCEL = 1750;
const GROUND_DRAG = 2100;
const AIR_DRAG = 420;
const MAX_SPEED = 320;
const JUMP_VEL = -555;
const COYOTE_TIME = 0.11;
const JUMP_BUFFER_TIME = 0.11;
const TARGET_MATCH_SCORE = 5;

const MAX_PARTICLES = 180;
const MAX_PROJECTILES = 80;
const MAX_POPUPS = 24;

interface WorldRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface WorldCoin {
  x: number;
  y: number;
  collected: boolean;
  phase: number;
}

interface Actor {
  id: string;
  label: string;
  team: 'blue' | 'red';
  isBot: boolean;
  slot: PlayerSlot;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  aimAngle: number;
  onGround: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  jumpHeld: boolean;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  shootCooldown: number;
  hitFlash: number;
  scaleX: number;
  scaleY: number;
  spawnX: number;
  spawnY: number;
  botDecisionTimer: number;
  botStrafeDir: number;
}

interface Enemy {
  active: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  kind: 'drone' | 'hopper' | 'chaser';
  phase: number;
  hitFlash: number;
  shootTimer: number;
}

interface Projectile {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  ownerTeam: 'blue' | 'red' | 'enemy';
  ownerId: string;
  color: string;
  life: number;
  damage: number;
  knockback: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

interface FloatingPopup {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onLevelAdvanceRequest: () => void;
  onLevelEdited: (level: LevelData) => void;
  onHostStateEmit?: (snapshot: NetworkStateSnapshot) => void;
  onGuestInputEmit?: (input: RemotePlayerInput) => void;
}

export class VisionPlayEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;

  private level!: LevelData;
  private levelNumber = 1;
  private genre: GameGenre = 'arcade';
  private playMode: PlayMode = 'solo';

  // Network multiplayer state
  private networkRole: NetworkRole = 'offline';
  private localSlot: PlayerSlot = 'p1';
  private humanSlots = new Set<PlayerSlot>(['p1']);
  private remoteInputs: Partial<Record<PlayerSlot, RemotePlayerInput>> = {};
  private prevRemoteJump: Partial<Record<PlayerSlot, boolean>> = {};
  private netEmitTimer = 0;
  private lastGuestInputSig = '';

  // Scaled world geometry
  private platforms: WorldRect[] = [];
  private hazards: WorldRect[] = [];
  private coins: WorldCoin[] = [];
  private goalX = 820;
  private goalY = 140;

  // Entities
  private actors: Actor[] = [];
  private enemies: Enemy[] = [];
  private particles: Particle[] = [];
  private projectiles: Projectile[] = [];
  private popups: FloatingPopup[] = [];

  // Match & arcade state
  private score = 0;
  private wave = 1;
  private waveSpawnQueue = 0;
  private waveSpawnTimer = 0;
  private blueScore = 0;
  private redScore = 0;
  private winner: HudSnapshot['winner'] = null;
  private winnerSubtitle = '';
  private shakeMag = 0;
  private hudEmitTimer = 0;

  // Input state
  private keys = new Set<string>();
  private prevJumpKeys = { p1: false, p2: false };
  private pointerWorldX = WORLD_W * 0.6;
  private pointerWorldY = WORLD_H * 0.5;
  private pointerDown = false;
  private pointerActive = false;
  private touchControls: MultiTouchControlsState = {
    p1: { left: false, right: false, jump: false, shoot: false },
    p2: { left: false, right: false, jump: false, shoot: false },
  };

  // Quick Edit state
  private quickEditEnabled = false;
  private quickEditTool: QuickEditTool = 'platform';
  private dragStart: { x: number; y: number } | null = null;
  private dragCurrent: { x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.callbacks = callbacks;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        color: '#ffffff',
        life: 0,
        maxLife: 0.4,
        gravity: 400,
      });
    }
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.projectiles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 5,
        ownerTeam: 'blue',
        ownerId: '',
        color: '#38bdf8',
        life: 0,
        damage: 1,
        knockback: 220,
      });
    }
    for (let i = 0; i < MAX_POPUPS; i++) {
      this.popups.push({
        active: false,
        x: 0,
        y: 0,
        vy: -50,
        text: '',
        color: '#fff',
        life: 0,
        maxLife: 0.7,
      });
    }

    this.bindEvents();
    this.resizeCanvas();
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
  }

  public setNetworkSession(
    role: NetworkRole,
    localSlot: PlayerSlot,
    humanSlots: PlayerSlot[]
  ): void {
    this.networkRole = role;
    this.localSlot = localSlot;
    this.humanSlots = new Set(humanSlots);
    this.remoteInputs = {};
    this.prevRemoteJump = {};
    for (const actor of this.actors) {
      if (this.networkRole === 'offline') {
        actor.isBot = actor.slot === 'p3' || actor.slot === 'p4';
        actor.label =
          actor.slot === 'p1'
            ? 'P1'
            : actor.slot === 'p2'
              ? 'P2'
              : actor.slot === 'p3'
                ? 'B-BOT'
                : 'R-BOT';
      } else {
        const isHuman = this.humanSlots.has(actor.slot);
        actor.isBot = !isHuman;
        actor.label = isHuman ? actor.slot.toUpperCase() : actor.team === 'blue' ? 'B-BOT' : 'R-BOT';
      }
    }
  }

  public setRemoteInput(slot: PlayerSlot, input: RemotePlayerInput): void {
    this.remoteInputs[slot] = input;
  }

  public applyNetworkSnapshot(snap: NetworkStateSnapshot): void {
    if (this.networkRole !== 'guest') return;

    this.score = snap.score;
    this.blueScore = snap.blueScore;
    this.redScore = snap.redScore;
    this.goalX = snap.goalX;
    this.goalY = snap.goalY;
    this.winner = snap.winner;
    this.winnerSubtitle = snap.winnerSubtitle;

    for (let i = 0; i < this.coins.length && i < snap.coinsCollected.length; i++) {
      this.coins[i].collected = snap.coinsCollected[i];
    }

    const byId = new Map(this.actors.map((a) => [a.id, a]));
    const nextActors: Actor[] = [];
    for (const sa of snap.actors) {
      const existing = byId.get(sa.id);
      if (existing) {
        const jumpDist = Math.hypot(sa.x - existing.x, sa.y - existing.y);
        if (jumpDist > 120) {
          existing.x = sa.x;
          existing.y = sa.y;
        } else {
          existing.x += (sa.x - existing.x) * 0.55;
          existing.y += (sa.y - existing.y) * 0.55;
        }
        existing.vx = sa.vx;
        existing.vy = sa.vy;
        existing.facing = sa.facing;
        existing.aimAngle = sa.aimAngle;
        existing.hp = sa.hp;
        existing.maxHp = sa.maxHp;
        existing.invulnTimer = sa.invulnTimer;
        existing.hitFlash = sa.hitFlash;
        existing.isBot = sa.isBot;
        existing.label = sa.label;
        nextActors.push(existing);
      } else {
        const created = this.createActor(
          sa.id,
          sa.label,
          sa.team,
          sa.isBot,
          sa.slot,
          sa.x,
          sa.y,
          sa.maxHp
        );
        created.hp = sa.hp;
        created.aimAngle = sa.aimAngle;
        created.facing = sa.facing;
        nextActors.push(created);
      }
    }
    this.actors = nextActors;

    for (let i = 0; i < this.projectiles.length; i++) {
      const sp = snap.projectiles[i];
      if (sp) {
        this.projectiles[i].active = true;
        this.projectiles[i].x = sp.x;
        this.projectiles[i].y = sp.y;
        this.projectiles[i].radius = sp.radius;
        this.projectiles[i].color = sp.color;
      } else {
        this.projectiles[i].active = false;
      }
    }

    this.emitHud();
  }

  public loadLevel(
    level: LevelData,
    genre: GameGenre,
    playMode: PlayMode,
    levelNumber = 1,
    preserveScore = false
  ): void {
    this.level = structuredClone(level);
    this.genre = genre;
    this.playMode = playMode;
    this.levelNumber = levelNumber;

    if (!preserveScore) {
      this.score = 0;
    }
    this.blueScore = 0;
    this.redScore = 0;
    this.wave = 1;
    this.winner = null;
    this.winnerSubtitle = '';
    this.shakeMag = 0;

    this.rebuildWorldGeometry();
    this.clearTransientPools();
    this.spawnActors();
    this.enemies = [];

    if (this.genre === 'shooter' && this.playMode === 'solo') {
      this.startWave(1);
    }

    this.emitHud();
  }

  public restartMatch(): void {
    if (!this.level) return;
    this.loadLevel(this.level, this.genre, this.playMode, this.levelNumber, false);
  }

  public setQuickEdit(enabled: boolean, tool?: QuickEditTool): void {
    this.quickEditEnabled = enabled;
    if (tool) this.quickEditTool = tool;
    this.dragStart = null;
    this.dragCurrent = null;
  }

  public setTouchControls(next: MultiTouchControlsState): void {
    this.touchControls = next;
  }

  private rebuildWorldGeometry(): void {
    this.platforms = this.level.platforms.map((p) => ({
      x: p.x * WORLD_W,
      y: p.y * WORLD_H,
      w: Math.max(24, p.w * WORLD_W),
      h: Math.max(14, p.h * WORLD_H),
    }));

    this.hazards = this.level.hazards.map((h) => ({
      x: h.x * WORLD_W,
      y: h.y * WORLD_H,
      w: Math.max(20, h.w * WORLD_W),
      h: Math.max(16, h.h * WORLD_H),
    }));

    this.coins = this.level.coins.map((c, idx) => ({
      x: c.x * WORLD_W,
      y: c.y * WORLD_H,
      collected: false,
      phase: idx * 0.7,
    }));

    this.goalX = this.level.goal.x * WORLD_W;
    this.goalY = this.level.goal.y * WORLD_H;
  }

  private clearTransientPools(): void {
    for (const p of this.particles) p.active = false;
    for (const pr of this.projectiles) pr.active = false;
    for (const pop of this.popups) pop.active = false;
  }

  private findSafeSpawn(preferredX: number, preferredY: number): { x: number; y: number } {
    let x = Math.max(36, Math.min(WORLD_W - 64, preferredX));
    let y = Math.max(40, Math.min(WORLD_H - 90, preferredY));
    for (const plat of this.platforms) {
      if (x + 28 > plat.x && x < plat.x + plat.w && y + 34 > plat.y && y < plat.y + plat.h) {
        y = plat.y - 38;
      }
    }
    for (const h of this.hazards) {
      if (x + 32 > h.x && x - 4 < h.x + h.w && y + 38 > h.y && y - 4 < h.y + h.h) {
        x = x < WORLD_W * 0.5 ? Math.max(36, h.x - 40) : Math.min(WORLD_W - 64, h.x + h.w + 14);
      }
    }
    return { x, y };
  }

  private createActor(
    id: string,
    label: string,
    team: 'blue' | 'red',
    isBot: boolean,
    slot: PlayerSlot,
    sx: number,
    sy: number,
    maxHp: number
  ): Actor {
    const safe = this.findSafeSpawn(sx, sy);
    return {
      id,
      label,
      team,
      isBot,
      slot,
      x: safe.x,
      y: safe.y,
      w: 28,
      h: 34,
      vx: 0,
      vy: 0,
      facing: team === 'blue' ? 1 : -1,
      aimAngle: team === 'blue' ? 0 : Math.PI,
      onGround: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      jumpHeld: false,
      hp: maxHp,
      maxHp,
      invulnTimer: 0.8,
      shootCooldown: 0,
      hitFlash: 0,
      scaleX: 1,
      scaleY: 1,
      spawnX: safe.x,
      spawnY: safe.y,
      botDecisionTimer: 0,
      botStrafeDir: team === 'blue' ? 1 : -1,
    };
  }

  private spawnActors(): void {
    this.actors = [];
    const baseSpawnX = this.level.spawn.x * WORLD_W;
    const baseSpawnY = this.level.spawn.y * WORLD_H;

    if (this.playMode === 'solo') {
      const maxHp = this.genre === 'shooter' ? 5 : 3;
      this.actors.push(
        this.createActor('p1', 'P1', 'blue', false, 'p1', baseSpawnX, baseSpawnY, maxHp)
      );
      return;
    }

    const leftPlat =
      this.platforms.reduce<WorldRect | null>(
        (best, p) => (!best || p.x < best.x ? p : best),
        null
      ) ?? null;
    const rightPlat =
      this.platforms.reduce<WorldRect | null>(
        (best, p) => (!best || p.x + p.w > best.x + best.w ? p : best),
        null
      ) ?? null;

    const blueX = leftPlat ? leftPlat.x + Math.min(60, leftPlat.w * 0.35) : 110;
    const blueY = leftPlat ? leftPlat.y - 46 : WORLD_H * 0.65;
    const redX = rightPlat ? rightPlat.x + rightPlat.w - Math.min(86, rightPlat.w * 0.35) : WORLD_W - 140;
    const redY = rightPlat ? rightPlat.y - 46 : WORLD_H * 0.65;

    const hp = 3;
    const isSlotHuman = (slot: PlayerSlot) =>
      this.networkRole === 'offline'
        ? slot === 'p1' || slot === 'p2'
        : this.humanSlots.has(slot);

    this.actors.push(
      this.createActor('p1', 'P1', 'blue', !isSlotHuman('p1'), 'p1', blueX, blueY, hp)
    );
    this.actors.push(
      this.createActor('p2', isSlotHuman('p2') ? 'P2' : 'R-BOT', 'red', !isSlotHuman('p2'), 'p2', redX, redY, hp)
    );

    if (this.playMode === '2v2') {
      this.actors.push(
        this.createActor(
          'p3',
          isSlotHuman('p3') ? 'P3' : 'B-BOT',
          'blue',
          !isSlotHuman('p3'),
          'p3',
          blueX + 44,
          blueY - 8,
          hp
        )
      );
      this.actors.push(
        this.createActor(
          'p4',
          isSlotHuman('p4') ? 'P4' : 'R-BOT',
          'red',
          !isSlotHuman('p4'),
          'p4',
          redX - 44,
          redY - 8,
          hp
        )
      );
    }

    if (this.genre === 'arcade') {
      this.relocateMultiplayerGoal();
    }
  }

  private relocateMultiplayerGoal(): void {
    if (this.platforms.length === 0) {
      this.goalX = WORLD_W * 0.5;
      this.goalY = WORLD_H * 0.3;
      return;
    }
    const candidates = this.platforms.filter((p) => p.w >= 70 && p.y > 90 && p.y < WORLD_H - 45);
    const pool = candidates.length > 0 ? candidates : this.platforms;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.goalX = Math.max(
      60,
      Math.min(WORLD_W - 60, pick.x + pick.w * (0.25 + Math.random() * 0.5))
    );
    this.goalY = Math.max(54, pick.y - 44);
  }

  private startWave(waveNum: number): void {
    this.wave = waveNum;
    this.waveSpawnQueue = 4 + waveNum * 2;
    this.waveSpawnTimer = 0.4;
    this.spawnPopup(WORLD_W * 0.5, 92, `WAVE ${waveNum}`, '#38bdf8');
  }

  private spawnEnemyFromSketch(): void {
    let sx = 120 + Math.random() * (WORLD_W - 240);
    let sy = 80;
    if (this.hazards.length > 0) {
      const h = this.hazards[Math.floor(Math.random() * this.hazards.length)];
      sx = h.x + h.w * 0.5;
      sy = Math.max(46, h.y - 20);
    }
    const roll = Math.random();
    const kind: Enemy['kind'] = roll < 0.42 ? 'drone' : roll < 0.75 ? 'hopper' : 'chaser';
    const hp = kind === 'chaser' ? 2 + Math.floor(this.wave / 2) : 1 + Math.floor(this.wave / 3);
    this.enemies.push({
      active: true,
      x: sx - 14,
      y: sy - 14,
      w: 28,
      h: 28,
      vx: (Math.random() < 0.5 ? -1 : 1) * (80 + this.wave * 10),
      vy: 0,
      hp,
      maxHp: hp,
      kind,
      phase: Math.random() * Math.PI * 2,
      hitFlash: 0,
      shootTimer: 1.6 + Math.random() * 1.4,
    });
    this.spawnBurst(sx, sy, '#fb7185', 8, 130);
  }

  private captureLocalGuestInput(): RemotePlayerInput {
    const left =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchControls.p1.left;
    const right =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchControls.p1.right;
    const up =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchControls.p1.jump;
    const shoot =
      this.keys.has('KeyF') ||
      this.keys.has('Space') ||
      this.keys.has('Enter') ||
      this.pointerDown ||
      this.touchControls.p1.shoot;

    return {
      move: (right ? 1 : 0) - (left ? 1 : 0),
      jumpHeld: up || (this.genre === 'arcade' && this.keys.has('Space')),
      shoot,
    };
  }

  private update(dt: number): void {
    this.elapsed += dt;
    this.shakeMag = Math.max(0, this.shakeMag - dt * 28);

    this.updateParticles(dt);
    this.updatePopups(dt);

    if (this.networkRole === 'guest') {
      const inp = this.captureLocalGuestInput();
      const sig = JSON.stringify(inp);
      this.netEmitTimer += dt;
      if (sig !== this.lastGuestInputSig || this.netEmitTimer >= 0.06) {
        this.lastGuestInputSig = sig;
        this.netEmitTimer = 0;
        this.callbacks.onGuestInputEmit?.(inp);
      }
      return;
    }

    if (this.quickEditEnabled || this.winner !== null) {
      if (this.networkRole === 'host') {
        this.netEmitTimer += dt;
        if (this.netEmitTimer >= 0.12) {
          this.netEmitTimer = 0;
          this.emitHostSnapshot();
        }
      }
      return;
    }

    for (const actor of this.actors) {
      this.updateActor(actor, dt);
    }

    this.updateProjectiles(dt);

    if (this.genre === 'shooter' && this.playMode === 'solo') {
      this.updateShooterWaves(dt);
    }

    this.updatePickupsAndGoals();

    if (this.networkRole === 'host') {
      this.netEmitTimer += dt;
      if (this.netEmitTimer >= 0.04) {
        this.netEmitTimer = 0;
        this.emitHostSnapshot();
      }
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private emitHostSnapshot(): void {
    if (!this.callbacks.onHostStateEmit) return;
    const activeProjectiles: NetworkStateSnapshot['projectiles'] = [];
    for (const pr of this.projectiles) {
      if (pr.active) {
        activeProjectiles.push({
          x: Math.round(pr.x),
          y: Math.round(pr.y),
          radius: pr.radius,
          color: pr.color,
        });
      }
    }
    this.callbacks.onHostStateEmit({
      actors: this.actors.map((a) => ({
        id: a.id,
        label: a.label,
        team: a.team,
        isBot: a.isBot,
        slot: a.slot,
        x: Math.round(a.x * 10) / 10,
        y: Math.round(a.y * 10) / 10,
        vx: Math.round(a.vx),
        vy: Math.round(a.vy),
        facing: a.facing,
        aimAngle: Math.round(a.aimAngle * 1000) / 1000,
        hp: a.hp,
        maxHp: a.maxHp,
        invulnTimer: Math.round(a.invulnTimer * 100) / 100,
        hitFlash: Math.round(a.hitFlash * 100) / 100,
      })),
      projectiles: activeProjectiles,
      coinsCollected: this.coins.map((c) => c.collected),
      goalX: Math.round(this.goalX),
      goalY: Math.round(this.goalY),
      score: this.score,
      blueScore: this.blueScore,
      redScore: this.redScore,
      winner: this.winner,
      winnerSubtitle: this.winnerSubtitle,
    });
  }

  private readActorInput(actor: Actor, dt: number): {
    move: number;
    jumpPressed: boolean;
    jumpHeld: boolean;
    shoot: boolean;
  } {
    if (actor.isBot) {
      return this.computeBotInput(actor, dt);
    }

    if (this.networkRole === 'host' && actor.slot !== this.localSlot) {
      const r = this.remoteInputs[actor.slot];
      if (!r) {
        return { move: 0, jumpPressed: false, jumpHeld: false, shoot: false };
      }
      const prevJ = Boolean(this.prevRemoteJump[actor.slot]);
      this.prevRemoteJump[actor.slot] = r.jumpHeld;
      return {
        move: r.move,
        jumpPressed: r.jumpHeld && !prevJ,
        jumpHeld: r.jumpHeld,
        shoot: r.shoot,
      };
    }

    if (actor.slot === 'p1') {
      const useArrowsToo = this.playMode === 'solo' || this.networkRole === 'host';
      const left =
        this.keys.has('KeyA') ||
        (useArrowsToo && this.keys.has('ArrowLeft')) ||
        this.touchControls.p1.left;
      const right =
        this.keys.has('KeyD') ||
        (useArrowsToo && this.keys.has('ArrowRight')) ||
        this.touchControls.p1.right;
      const jumpHeld =
        this.keys.has('KeyW') ||
        (useArrowsToo && (this.keys.has('ArrowUp') || (this.genre === 'arcade' && this.keys.has('Space')))) ||
        this.touchControls.p1.jump;
      const jumpPressed = jumpHeld && !this.prevJumpKeys.p1;
      this.prevJumpKeys.p1 = jumpHeld;

      const shoot =
        this.keys.has('KeyF') ||
        (this.playMode !== 'solo' && this.keys.has('Space')) ||
        (this.genre === 'shooter' && (this.keys.has('Space') || this.pointerDown)) ||
        this.touchControls.p1.shoot;

      return { move: (right ? 1 : 0) - (left ? 1 : 0), jumpPressed, jumpHeld, shoot };
    }

    const left = this.keys.has('ArrowLeft') || this.touchControls.p2.left;
    const right = this.keys.has('ArrowRight') || this.touchControls.p2.right;
    const jumpHeld = this.keys.has('ArrowUp') || this.touchControls.p2.jump;
    const jumpPressed = jumpHeld && !this.prevJumpKeys.p2;
    this.prevJumpKeys.p2 = jumpHeld;
    const shoot =
      this.keys.has('Enter') ||
      this.keys.has('Slash') ||
      this.keys.has('NumpadEnter') ||
      this.touchControls.p2.shoot;

    return { move: (right ? 1 : 0) - (left ? 1 : 0), jumpPressed, jumpHeld, shoot };
  }

  private computeBotInput(actor: Actor, dt: number): {
    move: number;
    jumpPressed: boolean;
    jumpHeld: boolean;
    shoot: boolean;
  } {
    actor.botDecisionTimer -= dt;
    const opposing = this.actors.filter((a) => a.team !== actor.team);
    let nearestEnemy: Actor | null = null;
    let nearestDist = Infinity;
    for (const e of opposing) {
      const d = Math.hypot(e.x - actor.x, e.y - actor.y);
      if (d < nearestDist) {
        nearestDist = d;
        nearestEnemy = e;
      }
    }

    let targetX = this.goalX;
    let targetY = this.goalY;
    if (this.genre === 'shooter' && nearestEnemy) {
      targetX = nearestEnemy.x;
      targetY = nearestEnemy.y;
    } else if (nearestEnemy && nearestDist < 180 && Math.random() < 0.35) {
      targetX = nearestEnemy.x;
      targetY = nearestEnemy.y;
    }

    const dx = targetX - (actor.x + actor.w * 0.5);
    const dy = targetY - (actor.y + actor.h * 0.5);

    if (actor.botDecisionTimer <= 0) {
      actor.botDecisionTimer = 0.25 + Math.random() * 0.35;
      actor.botStrafeDir = Math.abs(dx) > 26 ? Math.sign(dx) : Math.random() < 0.5 ? -1 : 1;
    }

    let hazardAhead = false;
    const probeX = actor.x + (actor.botStrafeDir > 0 ? actor.w + 18 : -18);
    const probeY = actor.y + actor.h + 6;
    for (const h of this.hazards) {
      if (probeX >= h.x - 10 && probeX <= h.x + h.w + 10 && Math.abs(probeY - h.y) < 55) {
        hazardAhead = true;
        break;
      }
    }

    let ledgeJump = false;
    if (actor.onGround) {
      let hasFloorAhead = false;
      for (const p of this.platforms) {
        if (probeX >= p.x && probeX <= p.x + p.w && probeY >= p.y - 8 && probeY <= p.y + 26) {
          hasFloorAhead = true;
          break;
        }
      }
      if (!hasFloorAhead) ledgeJump = true;
    }

    const wantJump =
      actor.onGround &&
      (hazardAhead || ledgeJump || dy < -45 || (Math.abs(actor.vx) < 25 && Math.abs(dx) > 40));

    let shoot = false;
    if (nearestEnemy && nearestDist < 420 && Math.abs(nearestEnemy.y - actor.y) < 120) {
      actor.aimAngle = Math.atan2(
        nearestEnemy.y + nearestEnemy.h * 0.5 - (actor.y + actor.h * 0.5),
        nearestEnemy.x + nearestEnemy.w * 0.5 - (actor.x + actor.w * 0.5)
      );
      actor.facing = nearestEnemy.x >= actor.x ? 1 : -1;
      shoot = true;
    }

    return {
      move: actor.botStrafeDir,
      jumpPressed: wantJump,
      jumpHeld: wantJump || actor.vy < -120,
      shoot,
    };
  }

  private updateActor(actor: Actor, dt: number): void {
    actor.invulnTimer = Math.max(0, actor.invulnTimer - dt);
    actor.shootCooldown = Math.max(0, actor.shootCooldown - dt);
    actor.hitFlash = Math.max(0, actor.hitFlash - dt);

    actor.scaleX += (1 - actor.scaleX) * Math.min(1, dt * 14);
    actor.scaleY += (1 - actor.scaleY) * Math.min(1, dt * 14);

    const input = this.readActorInput(actor, dt);

    if (input.move !== 0) {
      const accel = actor.onGround ? MOVE_ACCEL : AIR_ACCEL;
      actor.vx += input.move * accel * dt;
      actor.facing = input.move > 0 ? 1 : -1;
    } else {
      const drag = actor.onGround ? GROUND_DRAG : AIR_DRAG;
      if (Math.abs(actor.vx) <= drag * dt) {
        actor.vx = 0;
      } else {
        actor.vx -= Math.sign(actor.vx) * drag * dt;
      }
    }
    actor.vx = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, actor.vx));

    if (actor.onGround) {
      actor.coyoteTimer = COYOTE_TIME;
    } else {
      actor.coyoteTimer = Math.max(0, actor.coyoteTimer - dt);
    }

    if (input.jumpPressed) {
      actor.jumpBufferTimer = JUMP_BUFFER_TIME;
    } else {
      actor.jumpBufferTimer = Math.max(0, actor.jumpBufferTimer - dt);
    }

    if (actor.jumpBufferTimer > 0 && actor.coyoteTimer > 0) {
      actor.vy = JUMP_VEL;
      actor.onGround = false;
      actor.coyoteTimer = 0;
      actor.jumpBufferTimer = 0;
      actor.scaleX = 0.8;
      actor.scaleY = 1.24;
      soundFX.playJump();
      this.spawnBurst(actor.x + actor.w * 0.5, actor.y + actor.h, '#e2e8f0', 5, 85);
    }

    if (!input.jumpHeld && actor.jumpHeld && actor.vy < -180) {
      actor.vy *= 0.55;
    }
    actor.jumpHeld = input.jumpHeld;

    actor.vy = Math.min(920, actor.vy + GRAVITY * dt);

    actor.x += actor.vx * dt;
    if (actor.x < 4) {
      actor.x = 4;
      actor.vx = 0;
    } else if (actor.x + actor.w > WORLD_W - 4) {
      actor.x = WORLD_W - 4 - actor.w;
      actor.vx = 0;
    }

    for (const p of this.platforms) {
      if (this.rectsOverlap(actor.x, actor.y, actor.w, actor.h, p.x, p.y, p.w, p.h)) {
        if (actor.vx > 0) actor.x = p.x - actor.w;
        else if (actor.vx < 0) actor.x = p.x + p.w;
        actor.vx = 0;
      }
    }

    const wasOnGround = actor.onGround;
    actor.onGround = false;
    actor.y += actor.vy * dt;

    for (const p of this.platforms) {
      if (this.rectsOverlap(actor.x, actor.y, actor.w, actor.h, p.x, p.y, p.w, p.h)) {
        if (actor.vy > 0) {
          actor.y = p.y - actor.h;
          if (!wasOnGround && actor.vy > 240) {
            actor.scaleX = 1.2;
            actor.scaleY = 0.82;
          }
          actor.vy = 0;
          actor.onGround = true;
        } else if (actor.vy < 0) {
          actor.y = p.y + p.h;
          actor.vy = 0;
        }
      }
    }

    if (!actor.isBot) {
      if (this.playMode === 'solo' && this.genre === 'shooter') {
        if (this.pointerActive) {
          actor.aimAngle = Math.atan2(
            this.pointerWorldY - (actor.y + actor.h * 0.45),
            this.pointerWorldX - (actor.x + actor.w * 0.5)
          );
          actor.facing = Math.cos(actor.aimAngle) >= 0 ? 1 : -1;
        } else {
          const nearest = this.findNearestEnemy(actor.x + actor.w * 0.5, actor.y + actor.h * 0.5);
          if (nearest) {
            actor.aimAngle = Math.atan2(
              nearest.y + nearest.h * 0.5 - (actor.y + actor.h * 0.45),
              nearest.x + nearest.w * 0.5 - (actor.x + actor.w * 0.5)
            );
            actor.facing = Math.cos(actor.aimAngle) >= 0 ? 1 : -1;
          } else {
            actor.aimAngle = actor.facing === 1 ? 0 : Math.PI;
          }
        }
      } else {
        actor.aimAngle = actor.facing === 1 ? 0 : Math.PI;
      }
    }

    const canShoot = this.genre === 'shooter' || this.playMode !== 'solo';
    if (canShoot && input.shoot && actor.shootCooldown <= 0) {
      this.fireProjectileFromActor(actor);
    }

    if (actor.y > WORLD_H + 50) {
      this.handleActorHazardDeath(actor);
      return;
    }

    if (actor.invulnTimer <= 0) {
      for (const h of this.hazards) {
        if (
          this.rectsOverlap(actor.x + 3, actor.y + 3, actor.w - 6, actor.h - 4, h.x, h.y, h.w, h.h)
        ) {
          this.handleActorHazardDeath(actor);
          break;
        }
      }
    }
  }

  private fireProjectileFromActor(actor: Actor): void {
    const isRapidShooter = this.genre === 'shooter';
    actor.shootCooldown = isRapidShooter ? 0.17 : 0.34;
    const speed = isRapidShooter ? 640 : 520;
    const cx = actor.x + actor.w * 0.5 + Math.cos(actor.aimAngle) * 16;
    const cy = actor.y + actor.h * 0.45 + Math.sin(actor.aimAngle) * 16;

    this.spawnProjectile({
      x: cx,
      y: cy,
      vx: Math.cos(actor.aimAngle) * speed,
      vy: Math.sin(actor.aimAngle) * speed,
      radius: isRapidShooter ? 5.5 : 5,
      ownerTeam: actor.team,
      ownerId: actor.id,
      color: actor.team === 'blue' ? '#38bdf8' : '#fb7185',
      life: isRapidShooter ? 1.15 : 0.72,
      damage: 1,
      knockback: isRapidShooter ? 190 : 280,
    });

    actor.vx -= Math.cos(actor.aimAngle) * 35;
    this.spawnBurst(cx, cy, actor.team === 'blue' ? '#7dd3fc' : '#fda4af', 4, 90);
    soundFX.playShoot();
  }

  private handleActorHazardDeath(actor: Actor): void {
    this.shakeMag = Math.max(this.shakeMag, 8);
    soundFX.playHit();
    this.spawnBurst(actor.x + actor.w * 0.5, actor.y + actor.h * 0.5, '#fb7185', 16, 220);

    if (this.playMode === 'solo') {
      if (this.genre === 'shooter') {
        actor.hp -= 1;
        actor.invulnTimer = 1.2;
        actor.hitFlash = 0.25;
        if (actor.hp <= 0) {
          this.winner = 'solo-gameover';
          this.winnerSubtitle = `Reached Wave ${this.wave} · Score ${this.score}`;
          this.emitHud();
          return;
        }
      }
      actor.x = actor.spawnX;
      actor.y = actor.spawnY;
      actor.vx = 0;
      actor.vy = 0;
      actor.invulnTimer = 0.8;
      this.spawnPopup(actor.x + 14, actor.y - 8, 'RESPAWN', '#fb7185');
      this.emitHud();
      return;
    }

    const scoringTeam = actor.team === 'blue' ? 'red' : 'blue';
    this.awardTeamPoint(scoringTeam, actor.x + actor.w * 0.5, actor.y);
    this.respawnActor(actor);
  }

  private respawnActor(actor: Actor): void {
    actor.x = actor.spawnX;
    actor.y = actor.spawnY;
    actor.vx = 0;
    actor.vy = 0;
    actor.hp = actor.maxHp;
    actor.invulnTimer = 1.25;
    actor.hitFlash = 0.2;
  }

  private awardTeamPoint(team: 'blue' | 'red', fxX: number, fxY: number): void {
    if (this.winner !== null) return;
    if (team === 'blue') this.blueScore += 1;
    else this.redScore += 1;

    const color = team === 'blue' ? '#38bdf8' : '#fb7185';
    this.spawnPopup(fxX, fxY - 14, `${team === 'blue' ? 'BLUE' : 'RED'} +1`, color);
    this.spawnBurst(fxX, fxY, color, 18, 230);
    soundFX.playPoint();

    if (this.blueScore >= TARGET_MATCH_SCORE) {
      this.winner = 'blue';
      this.winnerSubtitle = `Team Blue wins ${this.blueScore} – ${this.redScore}!`;
      soundFX.playWin();
      this.spawnBurst(WORLD_W * 0.5, WORLD_H * 0.35, '#38bdf8', 42, 320);
    } else if (this.redScore >= TARGET_MATCH_SCORE) {
      this.winner = 'red';
      this.winnerSubtitle = `Team Red wins ${this.redScore} – ${this.blueScore}!`;
      soundFX.playWin();
      this.spawnBurst(WORLD_W * 0.5, WORLD_H * 0.35, '#fb7185', 42, 320);
    }
    this.emitHud();
  }

  private updateProjectiles(dt: number): void {
    for (const pr of this.projectiles) {
      if (!pr.active) continue;
      pr.life -= dt;
      if (pr.life <= 0) {
        pr.active = false;
        continue;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (pr.x < -10 || pr.x > WORLD_W + 10 || pr.y < -10 || pr.y > WORLD_H + 10) {
        pr.active = false;
        continue;
      }

      let hitWall = false;
      for (const p of this.platforms) {
        if (
          pr.x + pr.radius > p.x &&
          pr.x - pr.radius < p.x + p.w &&
          pr.y + pr.radius > p.y &&
          pr.y - pr.radius < p.y + p.h
        ) {
          hitWall = true;
          break;
        }
      }
      if (hitWall) {
        this.spawnBurst(pr.x, pr.y, pr.color, 5, 110);
        pr.active = false;
        continue;
      }

      if (pr.ownerTeam !== 'enemy' && this.enemies.length > 0) {
        let hitEnemy = false;
        for (const e of this.enemies) {
          if (!e.active) continue;
          if (
            pr.x + pr.radius > e.x &&
            pr.x - pr.radius < e.x + e.w &&
            pr.y + pr.radius > e.y &&
            pr.y - pr.radius < e.y + e.h
          ) {
            e.hp -= pr.damage;
            e.hitFlash = 0.12;
            e.vx += Math.sign(pr.vx || 1) * 110;
            this.spawnBurst(pr.x, pr.y, '#fbbf24', 8, 160);
            if (e.hp <= 0) {
              e.active = false;
              this.score += 150;
              this.shakeMag = Math.max(this.shakeMag, 4.5);
              soundFX.playEnemyPop();
              this.spawnBurst(e.x + e.w * 0.5, e.y + e.h * 0.5, '#fb7185', 16, 220);
              this.spawnPopup(e.x + e.w * 0.5, e.y, '+150', '#fde047');
            } else {
              soundFX.playHit();
            }
            hitEnemy = true;
            break;
          }
        }
        if (hitEnemy) {
          pr.active = false;
          continue;
        }
      }

      for (const actor of this.actors) {
        if (actor.invulnTimer > 0) continue;
        if (pr.ownerTeam === actor.team) continue;
        if (
          pr.x + pr.radius > actor.x &&
          pr.x - pr.radius < actor.x + actor.w &&
          pr.y + pr.radius > actor.y &&
          pr.y - pr.radius < actor.y + actor.h
        ) {
          pr.active = false;
          actor.hp -= pr.damage;
          actor.hitFlash = 0.16;
          actor.vx += Math.sign(pr.vx || 1) * pr.knockback;
          actor.vy = -160;
          this.shakeMag = Math.max(this.shakeMag, 6);
          this.spawnBurst(pr.x, pr.y, pr.color, 10, 170);
          soundFX.playHit();

          if (actor.hp <= 0) {
            if (this.playMode === 'solo') {
              this.winner = 'solo-gameover';
              this.winnerSubtitle = `Reached Wave ${this.wave} · Score ${this.score}`;
              this.emitHud();
            } else {
              const scoringTeam = actor.team === 'blue' ? 'red' : 'blue';
              this.awardTeamPoint(scoringTeam, actor.x + actor.w * 0.5, actor.y);
              this.respawnActor(actor);
            }
          }
          break;
        }
      }
    }
  }

  private updateShooterWaves(dt: number): void {
    const player = this.actors[0];
    if (!player) return;

    if (this.waveSpawnQueue > 0) {
      this.waveSpawnTimer -= dt;
      if (this.waveSpawnTimer <= 0) {
        this.spawnEnemyFromSketch();
        this.waveSpawnQueue--;
        this.waveSpawnTimer = Math.max(0.45, 1.35 - this.wave * 0.08);
      }
    }

    let aliveCount = 0;
    for (const e of this.enemies) {
      if (!e.active) continue;
      aliveCount++;
      e.phase += dt * 3.5;
      e.hitFlash = Math.max(0, e.hitFlash - dt);

      const px = player.x + player.w * 0.5;
      const py = player.y + player.h * 0.5;
      const ex = e.x + e.w * 0.5;
      const ey = e.y + e.h * 0.5;
      const dx = px - ex;
      const dy = py - ey;
      const dist = Math.max(1, Math.hypot(dx, dy));

      if (e.kind === 'drone') {
        const speed = 95 + this.wave * 10;
        e.vx += ((dx / dist) * speed - e.vx) * Math.min(1, dt * 3);
        e.vy += ((dy / dist) * speed + Math.sin(e.phase) * 35 - e.vy) * Math.min(1, dt * 3);
        e.x += e.vx * dt;
        e.y += e.vy * dt;

        e.shootTimer -= dt;
        if (e.shootTimer <= 0 && dist < 440) {
          e.shootTimer = Math.max(1.3, 2.5 - this.wave * 0.1);
          this.spawnProjectile({
            x: ex,
            y: ey,
            vx: (dx / dist) * 280,
            vy: (dy / dist) * 280,
            radius: 4.5,
            ownerTeam: 'enemy',
            ownerId: 'enemy',
            color: '#f97316',
            life: 2.0,
            damage: 1,
            knockback: 140,
          });
        }
      } else if (e.kind === 'hopper') {
        e.vy = Math.min(820, e.vy + GRAVITY * 0.85 * dt);
        e.vx += (Math.sign(dx) * (120 + this.wave * 10) - e.vx) * Math.min(1, dt * 4);
        e.x += e.vx * dt;
        e.y += e.vy * dt;

        for (const p of this.platforms) {
          if (this.rectsOverlap(e.x, e.y, e.w, e.h, p.x, p.y, p.w, p.h) && e.vy > 0) {
            e.y = p.y - e.h;
            e.vy = -380 - Math.random() * 90;
          }
        }
        if (e.y > WORLD_H - 40) {
          e.y = WORLD_H - 40;
          e.vy = -440;
        }
      } else {
        const speed = 135 + this.wave * 12;
        e.vx += ((dx / dist) * speed - e.vx) * Math.min(1, dt * 4.5);
        e.vy += ((dy / dist) * speed - e.vy) * Math.min(1, dt * 4.5);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      }

      e.x = Math.max(12, Math.min(WORLD_W - e.w - 12, e.x));
      e.y = Math.max(16, Math.min(WORLD_H - e.h - 12, e.y));

      if (
        player.invulnTimer <= 0 &&
        this.rectsOverlap(player.x + 3, player.y + 3, player.w - 6, player.h - 6, e.x, e.y, e.w, e.h)
      ) {
        player.hp -= 1;
        player.invulnTimer = 1.1;
        player.hitFlash = 0.2;
        player.vx = -Math.sign(dx || 1) * 240;
        player.vy = -220;
        this.shakeMag = Math.max(this.shakeMag, 8);
        soundFX.playHit();
        this.spawnBurst(px, py, '#fb7185', 14, 210);
        if (player.hp <= 0) {
          this.winner = 'solo-gameover';
          this.winnerSubtitle = `Reached Wave ${this.wave} · Score ${this.score}`;
          this.emitHud();
          return;
        }
      }
    }

    if (aliveCount === 0 && this.waveSpawnQueue === 0) {
      this.score += 250;
      soundFX.playWin();
      player.hp = Math.min(player.maxHp, player.hp + 1);
      this.enemies = [];
      this.startWave(this.wave + 1);
      this.emitHud();
    }
  }

  private updatePickupsAndGoals(): void {
    for (const c of this.coins) {
      if (c.collected) continue;
      for (const actor of this.actors) {
        const dx = actor.x + actor.w * 0.5 - c.x;
        const dy = actor.y + actor.h * 0.5 - c.y;
        if (dx * dx + dy * dy < 24 * 24) {
          c.collected = true;
          this.score += 100;
          soundFX.playCoin();
          this.spawnBurst(c.x, c.y, '#facc15', 10, 150);
          this.spawnPopup(c.x, c.y - 10, '+100', '#fde047');
          this.emitHud();
          break;
        }
      }
    }

    if (this.genre === 'arcade' || this.playMode !== 'solo') {
      for (const actor of this.actors) {
        const dx = actor.x + actor.w * 0.5 - this.goalX;
        const dy = actor.y + actor.h * 0.5 - this.goalY;
        if (dx * dx + dy * dy < 30 * 30) {
          if (this.playMode === 'solo') {
            this.score += 500;
            soundFX.playWin();
            this.spawnBurst(this.goalX, this.goalY, '#4ade80', 36, 280);
            this.spawnPopup(this.goalX, this.goalY - 14, 'LEVEL CLEAR!', '#4ade80');
            this.winner = 'solo-clear';
            this.winnerSubtitle = `Score ${this.score} · Coins ${this.coins.filter((c) => c.collected).length}/${this.coins.length}`;
            this.emitHud();
          } else {
            this.awardTeamPoint(actor.team, this.goalX, this.goalY);
            this.relocateMultiplayerGoal();
          }
          break;
        }
      }
    }
  }

  private findNearestEnemy(x: number, y: number): Enemy | null {
    let best: Enemy | null = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (!e.active) continue;
      const d = Math.hypot(e.x + e.w * 0.5 - x, e.y + e.h * 0.5 - y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private spawnProjectile(spec: Omit<Projectile, 'active'>): void {
    for (const pr of this.projectiles) {
      if (!pr.active) {
        pr.active = true;
        pr.x = spec.x;
        pr.y = spec.y;
        pr.vx = spec.vx;
        pr.vy = spec.vy;
        pr.radius = spec.radius;
        pr.ownerTeam = spec.ownerTeam;
        pr.ownerId = spec.ownerId;
        pr.color = spec.color;
        pr.life = spec.life;
        pr.damage = spec.damage;
        pr.knockback = spec.knockback;
        return;
      }
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.8);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - 40;
      p.size = 2.5 + Math.random() * 3.5;
      p.color = color;
      p.maxLife = 0.25 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.gravity = 460;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnPopup(x: number, y: number, text: string, color: string): void {
    for (const pop of this.popups) {
      if (pop.active) continue;
      pop.active = true;
      pop.x = x;
      pop.y = y;
      pop.vy = -52;
      pop.text = text;
      pop.color = color;
      pop.maxLife = 0.85;
      pop.life = pop.maxLife;
      return;
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  private updatePopups(dt: number): void {
    for (const pop of this.popups) {
      if (!pop.active) continue;
      pop.life -= dt;
      if (pop.life <= 0) {
        pop.active = false;
        continue;
      }
      pop.y += pop.vy * dt;
    }
  }

  private rectsOverlap(
    ax: number,
    ay: number,
    aw: number,
    ah: number,
    bx: number,
    by: number,
    bw: number,
    bh: number
  ): boolean {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    if (this.shakeMag > 0.1) {
      const ox = (Math.random() - 0.5) * this.shakeMag * 2;
      const oy = (Math.random() - 0.5) * this.shakeMag * 2;
      ctx.translate(ox, oy);
    }

    ctx.fillStyle = '#0d1322';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    const grid = 32;
    ctx.beginPath();
    for (let x = grid; x < WORLD_W; x += grid) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_H);
    }
    for (let y = grid; y < WORLD_H; y += grid) {
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_W, y);
    }
    ctx.stroke();

    for (const p of this.platforms) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.roundRect(p.x + 3, p.y + 4, p.w, p.h, 6);
      ctx.fill();

      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 6);
      ctx.fill();

      ctx.fillStyle = '#334155';
      ctx.fillRect(p.x + 4, p.y + 2, Math.max(0, p.w - 8), 4);

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 6);
      ctx.stroke();
    }

    for (const h of this.hazards) {
      const pulse = 0.75 + Math.sin(this.elapsed * 6 + h.x) * 0.25;
      ctx.fillStyle = `rgba(244, 63, 94, ${0.22 * pulse})`;
      ctx.beginPath();
      ctx.roundRect(h.x - 4, h.y - 4, h.w + 8, h.h + 8, 8);
      ctx.fill();

      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      const spikes = Math.max(2, Math.floor(h.w / 14));
      ctx.moveTo(h.x, h.y + h.h);
      for (let i = 0; i < spikes; i++) {
        const sx = h.x + ((i + 0.5) * h.w) / spikes;
        const ex = h.x + ((i + 1) * h.w) / spikes;
        ctx.lineTo(sx, h.y + Math.sin(this.elapsed * 8 + i) * 2);
        ctx.lineTo(ex, h.y + h.h);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    const sx = this.level.spawn.x * WORLD_W + 14;
    const sy = this.level.spawn.y * WORLD_H + 17;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(sx, sy, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const c of this.coins) {
      if (c.collected) continue;
      const bob = Math.sin(this.elapsed * 4.5 + c.phase) * 3;
      const spinWidth = 0.45 + Math.abs(Math.cos(this.elapsed * 4 + c.phase)) * 0.55;
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      ctx.scale(spinWidth, 1);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#a16207';
      ctx.fillRect(-2, -4, 4, 8);
      ctx.restore();
    }

    if (this.genre === 'arcade' || this.playMode !== 'solo') {
      const glow = 1 + Math.sin(this.elapsed * 5) * 0.1;
      ctx.save();
      ctx.translate(this.goalX, this.goalY + Math.sin(this.elapsed * 3.5) * 4);
      ctx.scale(glow, glow);

      ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(this.elapsed * 0.9);
      ctx.fillStyle = '#4ade80';
      ctx.strokeStyle = '#dcfce7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 16 : 7.5;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const e of this.enemies) {
      if (!e.active) continue;
      ctx.save();
      const cx = e.x + e.w * 0.5;
      const cy = e.y + e.h * 0.5;
      ctx.translate(cx, cy);

      const bodyColor =
        e.hitFlash > 0
          ? '#ffffff'
          : e.kind === 'drone'
            ? '#f43f5e'
            : e.kind === 'hopper'
              ? '#fb923c'
              : '#c026d3';

      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = '#ffe4e6';
      ctx.lineWidth = 2;

      if (e.kind === 'drone') {
        ctx.beginPath();
        ctx.moveTo(0, -15);
        ctx.lineTo(15, 0);
        ctx.lineTo(0, 15);
        ctx.lineTo(-15, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.roundRect(-14, -14, 28, 28, 7);
        ctx.fill();
        ctx.stroke();
      }

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-7, -4, 4, 5);
      ctx.fillRect(3, -4, 4, 5);

      if (e.hp < e.maxHp) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
        ctx.fillRect(-14, -22, 28, 4);
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(-14, -22, (28 * Math.max(0, e.hp)) / e.maxHp, 4);
      }
      ctx.restore();
    }

    for (const actor of this.actors) {
      this.renderActor(ctx, actor);
    }

    for (const pr of this.projectiles) {
      if (!pr.active) continue;
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    ctx.font = '700 14px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const pop of this.popups) {
      if (!pop.active) continue;
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    if (this.quickEditEnabled) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(4, 4, WORLD_W - 8, WORLD_H - 8);
      ctx.setLineDash([]);

      if (this.dragStart && this.dragCurrent) {
        const x = Math.min(this.dragStart.x, this.dragCurrent.x);
        const y = Math.min(this.dragStart.y, this.dragCurrent.y);
        const w = Math.max(16, Math.abs(this.dragCurrent.x - this.dragStart.x));
        const h = Math.max(16, Math.abs(this.dragCurrent.y - this.dragStart.y));
        ctx.fillStyle =
          this.quickEditTool === 'hazard' ? 'rgba(244, 63, 94, 0.35)' : 'rgba(56, 189, 248, 0.3)';
        ctx.strokeStyle = this.quickEditTool === 'hazard' ? '#fb7185' : '#38bdf8';
        ctx.lineWidth = 2;
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      }
    }

    ctx.restore();
  }

  private renderActor(ctx: CanvasRenderingContext2D, actor: Actor): void {
    if (actor.invulnTimer > 0 && Math.floor(this.elapsed * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    const cx = actor.x + actor.w * 0.5;
    const bottomY = actor.y + actor.h;

    ctx.save();
    ctx.translate(cx, bottomY);
    ctx.scale(actor.scaleX, actor.scaleY);

    const fill =
      actor.hitFlash > 0
        ? '#ffffff'
        : actor.team === 'blue'
          ? actor.isBot
            ? '#0ea5e9'
            : '#38bdf8'
          : actor.isBot
            ? '#e11d48'
            : '#fb7185';
    const border = actor.team === 'blue' ? '#bae6fd' : '#fecdd3';

    ctx.fillStyle = fill;
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-actor.w * 0.5, -actor.h, actor.w, actor.h, 8);
    ctx.fill();
    ctx.stroke();

    const eyeShift = actor.facing * 4;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-4 + eyeShift, -actor.h + 13, 2.7, 0, Math.PI * 2);
    ctx.arc(4 + eyeShift, -actor.h + 13, 2.7, 0, Math.PI * 2);
    ctx.fill();

    if (this.genre === 'shooter' || this.playMode !== 'solo') {
      ctx.save();
      ctx.translate(0, -actor.h * 0.52);
      ctx.rotate(actor.aimAngle);
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(4, -4, 18, 8, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    ctx.globalAlpha = 1;

    if (this.playMode !== 'solo') {
      ctx.font = '700 10px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = actor.team === 'blue' ? '#7dd3fc' : '#fda4af';
      ctx.fillText(actor.label, cx, actor.y - 12);

      const barW = 28;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(cx - barW / 2, actor.y - 8, barW, 4);
      ctx.fillStyle = actor.team === 'blue' ? '#38bdf8' : '#fb7185';
      ctx.fillRect(cx - barW / 2, actor.y - 8, (barW * Math.max(0, actor.hp)) / actor.maxHp, 4);
    }
  }

  private emitHud(): void {
    const soloActor = this.actors[0];
    const blueActors = this.actors.filter((a) => a.team === 'blue');
    const redActors = this.actors.filter((a) => a.team === 'red');
    const blueHp = blueActors.reduce((sum, a) => sum + Math.max(0, a.hp), 0);
    const redHp = redActors.reduce((sum, a) => sum + Math.max(0, a.hp), 0);

    this.callbacks.onHudUpdate({
      genre: this.genre,
      playMode: this.playMode,
      levelName: this.level?.name || 'Sketch Level',
      levelNumber: this.levelNumber,
      score: this.score,
      coinsCollected: this.coins.filter((c) => c.collected).length,
      coinsTotal: this.coins.length,
      wave: this.wave,
      enemiesRemaining: this.enemies.filter((e) => e.active).length + this.waveSpawnQueue,
      soloHp: soloActor ? Math.max(0, soloActor.hp) : 0,
      soloMaxHp: soloActor ? soloActor.maxHp : 3,
      blueScore: this.blueScore,
      redScore: this.redScore,
      targetScore: TARGET_MATCH_SCORE,
      blueHp,
      redHp,
      winner: this.winner,
      winnerSubtitle: this.winnerSubtitle,
      fps: this.currentFps,
    });
  }

  private resizeCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = WORLD_W * dpr;
    this.canvas.height = WORLD_H * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * WORLD_W;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * WORLD_H;
    return {
      x: Math.max(0, Math.min(WORLD_W, x)),
      y: Math.max(0, Math.min(WORLD_H, y)),
    };
  }

  private handleQuickEditClickOrErase(wx: number, wy: number, forceErase = false): void {
    const tool = forceErase ? 'erase' : this.quickEditTool;
    const nx = wx / WORLD_W;
    const ny = wy / WORLD_H;
    const updated = structuredClone(this.level);

    if (tool === 'erase') {
      const prevLen =
        updated.platforms.length + updated.hazards.length + updated.coins.length;
      updated.platforms = updated.platforms.filter(
        (p) =>
          !(nx >= p.x - 0.01 && nx <= p.x + p.w + 0.01 && ny >= p.y - 0.01 && ny <= p.y + p.h + 0.01)
      );
      updated.hazards = updated.hazards.filter(
        (h) =>
          !(nx >= h.x - 0.01 && nx <= h.x + h.w + 0.01 && ny >= h.y - 0.01 && ny <= h.y + h.h + 0.01)
      );
      updated.coins = updated.coins.filter((c) => Math.hypot(c.x - nx, c.y - ny) > 0.03);
      const nextLen =
        updated.platforms.length + updated.hazards.length + updated.coins.length;
      if (nextLen !== prevLen) {
        soundFX.playEditClick();
        this.applyEditedLevel(updated);
      }
      return;
    }

    if (tool === 'coin') {
      updated.coins.push({ x: nx, y: ny });
      soundFX.playEditClick();
      this.applyEditedLevel(updated);
      return;
    }

    if (tool === 'spawn') {
      updated.spawn = { x: nx, y: ny };
      soundFX.playEditClick();
      this.applyEditedLevel(updated);
      return;
    }

    if (tool === 'goal') {
      updated.goal = { x: nx, y: ny };
      soundFX.playEditClick();
      this.applyEditedLevel(updated);
    }
  }

  private applyEditedLevel(updated: LevelData): void {
    this.level = updated;
    this.rebuildWorldGeometry();
    this.spawnActors();
    this.callbacks.onLevelEdited(structuredClone(updated));
    this.emitHud();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash'].includes(e.code)
    ) {
      e.preventDefault();
    }
    this.keys.add(e.code);

    if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey && this.networkRole !== 'guest') {
      this.restartMatch();
    }
    if (e.code === 'Enter' && this.winner === 'solo-clear') {
      this.callbacks.onLevelAdvanceRequest();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent): void => {
    const pt = this.clientToWorld(e.clientX, e.clientY);
    this.pointerWorldX = pt.x;
    this.pointerWorldY = pt.y;
    this.pointerActive = true;

    if (this.quickEditEnabled) {
      e.preventDefault();
      if (e.button === 2 || this.quickEditTool === 'erase') {
        this.handleQuickEditClickOrErase(pt.x, pt.y, true);
        return;
      }
      if (this.quickEditTool === 'platform' || this.quickEditTool === 'hazard') {
        this.dragStart = pt;
        this.dragCurrent = pt;
      } else {
        this.handleQuickEditClickOrErase(pt.x, pt.y, false);
      }
      return;
    }

    this.pointerDown = true;
  };

  private onPointerMove = (e: PointerEvent): void => {
    const pt = this.clientToWorld(e.clientX, e.clientY);
    this.pointerWorldX = pt.x;
    this.pointerWorldY = pt.y;
    this.pointerActive = true;

    if (this.quickEditEnabled && this.dragStart) {
      this.dragCurrent = pt;
    }
  };

  private onPointerUp = (): void => {
    this.pointerDown = false;
    if (this.quickEditEnabled && this.dragStart && this.dragCurrent) {
      const x = Math.min(this.dragStart.x, this.dragCurrent.x);
      const y = Math.min(this.dragStart.y, this.dragCurrent.y);
      const w = Math.max(36, Math.abs(this.dragCurrent.x - this.dragStart.x));
      const h = Math.max(18, Math.abs(this.dragCurrent.y - this.dragStart.y));
      const updated = structuredClone(this.level);
      const rect = {
        x: x / WORLD_W,
        y: y / WORLD_H,
        w: Math.min(1 - x / WORLD_W, w / WORLD_W),
        h: Math.min(1 - y / WORLD_H, h / WORLD_H),
      };
      if (this.quickEditTool === 'hazard') {
        updated.hazards.push(rect);
      } else {
        updated.platforms.push(rect);
      }
      soundFX.playEditClick();
      this.dragStart = null;
      this.dragCurrent = null;
      this.applyEditedLevel(updated);
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.quickEditEnabled) {
      e.preventDefault();
    }
  };

  private onResize = (): void => {
    this.resizeCanvas();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
  }
}
