export type GameGenre = 'arcade' | 'shooter' | 'arena360';
export type PlayMode = 'solo' | '1v1' | '2v2';
export type ModePreference = 'auto' | 'arcade' | 'shooter' | 'arena360';
export type QuickEditTool = 'platform' | 'hazard' | 'coin' | 'spawn' | 'goal' | 'erase';
export type PlayerSlot = 'p1' | 'p2' | 'p3' | 'p4';
export type NetworkRole = 'offline' | 'host' | 'guest';

export interface Point {
  x: number; // Normalized [0..1]
  y: number; // Normalized [0..1]
}

export interface Rect {
  x: number; // Normalized [0..1]
  y: number; // Normalized [0..1]
  w: number; // Normalized [0..1]
  h: number; // Normalized [0..1]
}

export interface LevelData {
  id: string;
  name: string;
  spawn: Point;
  goal: Point;
  platforms: Rect[];
  hazards: Rect[];
  coins: Point[];
  detectedType: GameGenre;
  recommendedMode: PlayMode;
  weaponDetected?: boolean;
  summary?: string;
  source?: string;
  previewDataUrl?: string;
}

export interface HudSnapshot {
  genre: GameGenre;
  playMode: PlayMode;
  levelName: string;
  levelNumber: number;
  score: number;
  coinsCollected: number;
  coinsTotal: number;
  wave: number;
  enemiesRemaining: number;
  soloHp: number;
  soloMaxHp: number;
  blueScore: number;
  redScore: number;
  targetScore: number;
  blueHp: number;
  redHp: number;
  winner: null | 'solo-clear' | 'solo-gameover' | 'blue' | 'red';
  winnerSubtitle: string;
  fps: number;
}

export interface VirtualControlState {
  left: boolean;
  right: boolean;
  jump: boolean;
  shoot: boolean;
  backward?: boolean;
}

export interface MultiTouchControlsState {
  p1: VirtualControlState;
  p2: VirtualControlState;
}

export interface RemotePlayerInput {
  move: number;
  forward: number;
  turn: number;
  jumpHeld: boolean;
  shoot: boolean;
}

export interface OnlineRosterMember {
  clientId: string;
  name: string;
  slot: PlayerSlot;
  team: 'blue' | 'red';
  isHost: boolean;
}

export interface OnlineRoomInfo {
  code: string;
  slot: PlayerSlot;
  team: 'blue' | 'red';
  isHost: boolean;
  playMode: '1v1' | '2v2';
  roster: OnlineRosterMember[];
}

export interface NetworkActorSnapshot {
  id: string;
  label: string;
  team: 'blue' | 'red';
  isBot: boolean;
  slot: PlayerSlot;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  aimAngle: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  hitFlash: number;
}

export interface NetworkStateSnapshot {
  actors: NetworkActorSnapshot[];
  projectiles: {
    x: number;
    y: number;
    radius: number;
    color: string;
  }[];
  coinsCollected: boolean[];
  goalX: number;
  goalY: number;
  score: number;
  blueScore: number;
  redScore: number;
  winner: HudSnapshot['winner'];
  winnerSubtitle: string;
}
