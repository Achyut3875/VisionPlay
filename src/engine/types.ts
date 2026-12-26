export type GameGenre = 'arcade' | 'shooter';
export type PlayMode = 'solo' | '1v1' | '2v2';
export type ModePreference = 'auto' | 'arcade' | 'shooter';
export type QuickEditTool = 'platform' | 'hazard' | 'coin' | 'spawn' | 'goal' | 'erase';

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
}

export interface MultiTouchControlsState {
  p1: VirtualControlState;
  p2: VirtualControlState;
}
