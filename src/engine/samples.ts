import type { LevelData } from './types';

export const SAMPLE_LEVELS: LevelData[] = [
  {
    id: 'sample-arcade-1',
    name: 'Sketch Valley',
    detectedType: 'arcade',
    recommendedMode: 'solo',
    weaponDetected: false,
    summary: 'Classic hand-drawn platformer with lava gaps, coins, and summit goal.',
    source: 'sample-sketch',
    spawn: { x: 0.1, y: 0.72 },
    goal: { x: 0.89, y: 0.22 },
    platforms: [
      { x: 0.02, y: 0.84, w: 0.28, h: 0.06 },
      { x: 0.36, y: 0.84, w: 0.26, h: 0.06 },
      { x: 0.68, y: 0.84, w: 0.3, h: 0.06 },
      { x: 0.22, y: 0.66, w: 0.2, h: 0.045 },
      { x: 0.52, y: 0.56, w: 0.22, h: 0.045 },
      { x: 0.27, y: 0.42, w: 0.19, h: 0.045 },
      { x: 0.56, y: 0.34, w: 0.16, h: 0.045 },
      { x: 0.77, y: 0.31, w: 0.2, h: 0.045 },
    ],
    hazards: [
      { x: 0.305, y: 0.87, w: 0.05, h: 0.045 },
      { x: 0.625, y: 0.87, w: 0.05, h: 0.045 },
      { x: 0.59, y: 0.515, w: 0.055, h: 0.042 },
    ],
    coins: [
      { x: 0.28, y: 0.58 },
      { x: 0.36, y: 0.58 },
      { x: 0.55, y: 0.48 },
      { x: 0.69, y: 0.48 },
      { x: 0.36, y: 0.34 },
      { x: 0.64, y: 0.26 },
      { x: 0.82, y: 0.75 },
    ],
  },
  {
    id: 'sample-shooter-1',
    name: 'Blaster Sketch Arena',
    detectedType: 'shooter',
    recommendedMode: 'solo',
    weaponDetected: true,
    summary: 'Hand-drawn blaster detected — launching wave-based 2D Arcade Shooter!',
    source: 'sample-sketch',
    spawn: { x: 0.5, y: 0.74 },
    goal: { x: 0.5, y: 0.2 },
    platforms: [
      { x: 0.04, y: 0.86, w: 0.92, h: 0.06 },
      { x: 0.08, y: 0.65, w: 0.24, h: 0.042 },
      { x: 0.68, y: 0.65, w: 0.24, h: 0.042 },
      { x: 0.36, y: 0.52, w: 0.28, h: 0.042 },
      { x: 0.12, y: 0.35, w: 0.2, h: 0.042 },
      { x: 0.68, y: 0.35, w: 0.2, h: 0.042 },
    ],
    hazards: [
      { x: 0.09, y: 0.29, w: 0.06, h: 0.055 },
      { x: 0.85, y: 0.29, w: 0.06, h: 0.055 },
      { x: 0.47, y: 0.805, w: 0.06, h: 0.05 },
      { x: 0.27, y: 0.595, w: 0.045, h: 0.05 },
      { x: 0.685, y: 0.595, w: 0.045, h: 0.05 },
    ],
    coins: [
      { x: 0.2, y: 0.57 },
      { x: 0.8, y: 0.57 },
      { x: 0.5, y: 0.44 },
      { x: 0.22, y: 0.27 },
      { x: 0.78, y: 0.27 },
    ],
  },
  {
    id: 'sample-arena-360',
    name: '360° Sketch Labyrinth',
    detectedType: 'arena360',
    recommendedMode: 'solo',
    weaponDetected: true,
    summary: 'Step INSIDE your hand-drawn paper maze in full 360° 3D! Collect coins, blast bots, reach the green beacon.',
    source: 'sample-sketch',
    spawn: { x: 0.12, y: 0.5 },
    goal: { x: 0.88, y: 0.5 },
    platforms: [
      // Corridor pillars & bunker walls extruded into 3D
      { x: 0.24, y: 0.12, w: 0.05, h: 0.34 },
      { x: 0.24, y: 0.6, w: 0.05, h: 0.28 },
      { x: 0.44, y: 0.28, w: 0.12, h: 0.12 },
      { x: 0.44, y: 0.62, w: 0.12, h: 0.12 },
      { x: 0.7, y: 0.14, w: 0.05, h: 0.28 },
      { x: 0.7, y: 0.56, w: 0.05, h: 0.3 },
    ],
    hazards: [
      { x: 0.35, y: 0.2, w: 0.05, h: 0.06 },
      { x: 0.6, y: 0.78, w: 0.05, h: 0.06 },
      { x: 0.82, y: 0.22, w: 0.05, h: 0.06 },
      { x: 0.5, y: 0.5, w: 0.05, h: 0.06 },
    ],
    coins: [
      { x: 0.18, y: 0.5 },
      { x: 0.36, y: 0.5 },
      { x: 0.5, y: 0.18 },
      { x: 0.5, y: 0.84 },
      { x: 0.63, y: 0.5 },
      { x: 0.8, y: 0.5 },
    ],
  },
  {
    id: 'sample-duel-1v1',
    name: '1v1 Ink Arena',
    detectedType: 'shooter',
    recommendedMode: '1v1',
    weaponDetected: true,
    summary: 'Symmetrical duel sketch — battle 1v1 locally or online to 5 points!',
    source: 'sample-sketch',
    spawn: { x: 0.14, y: 0.72 },
    goal: { x: 0.5, y: 0.24 },
    platforms: [
      { x: 0.03, y: 0.85, w: 0.4, h: 0.06 },
      { x: 0.57, y: 0.85, w: 0.4, h: 0.06 },
      { x: 0.12, y: 0.64, w: 0.22, h: 0.045 },
      { x: 0.66, y: 0.64, w: 0.22, h: 0.045 },
      { x: 0.38, y: 0.5, w: 0.24, h: 0.045 },
      { x: 0.2, y: 0.35, w: 0.17, h: 0.042 },
      { x: 0.63, y: 0.35, w: 0.17, h: 0.042 },
    ],
    hazards: [{ x: 0.44, y: 0.87, w: 0.12, h: 0.05 }],
    coins: [
      { x: 0.23, y: 0.56 },
      { x: 0.77, y: 0.56 },
      { x: 0.5, y: 0.42 },
      { x: 0.28, y: 0.27 },
      { x: 0.72, y: 0.27 },
    ],
  },
  {
    id: 'sample-team-2v2',
    name: '2v2 Sketch Fortress',
    detectedType: 'arcade',
    recommendedMode: '2v2',
    weaponDetected: false,
    summary: 'Multi-tier team battleground — Blue Team vs Red Team first to 5!',
    source: 'sample-sketch',
    spawn: { x: 0.12, y: 0.72 },
    goal: { x: 0.5, y: 0.21 },
    platforms: [
      { x: 0.02, y: 0.86, w: 0.96, h: 0.06 },
      { x: 0.06, y: 0.68, w: 0.2, h: 0.042 },
      { x: 0.74, y: 0.68, w: 0.2, h: 0.042 },
      { x: 0.34, y: 0.64, w: 0.32, h: 0.042 },
      { x: 0.18, y: 0.46, w: 0.22, h: 0.042 },
      { x: 0.6, y: 0.46, w: 0.22, h: 0.042 },
      { x: 0.41, y: 0.3, w: 0.18, h: 0.042 },
    ],
    hazards: [
      { x: 0.28, y: 0.81, w: 0.05, h: 0.045 },
      { x: 0.67, y: 0.81, w: 0.05, h: 0.045 },
    ],
    coins: [
      { x: 0.16, y: 0.6 },
      { x: 0.84, y: 0.6 },
      { x: 0.5, y: 0.56 },
      { x: 0.29, y: 0.38 },
      { x: 0.71, y: 0.38 },
    ],
  },
];

export const CAMPAIGN_LEVELS: LevelData[] = [
  SAMPLE_LEVELS[0],
  {
    id: 'campaign-arcade-2',
    name: 'Marker Spire',
    detectedType: 'arcade',
    recommendedMode: 'solo',
    weaponDetected: false,
    summary: 'Climb the ink platforms, dodge lava traps, grab the summit star!',
    source: 'campaign',
    spawn: { x: 0.1, y: 0.76 },
    goal: { x: 0.14, y: 0.17 },
    platforms: [
      { x: 0.03, y: 0.86, w: 0.44, h: 0.06 },
      { x: 0.55, y: 0.8, w: 0.38, h: 0.055 },
      { x: 0.72, y: 0.63, w: 0.22, h: 0.045 },
      { x: 0.42, y: 0.55, w: 0.24, h: 0.045 },
      { x: 0.12, y: 0.47, w: 0.22, h: 0.045 },
      { x: 0.38, y: 0.34, w: 0.25, h: 0.045 },
      { x: 0.06, y: 0.26, w: 0.22, h: 0.045 },
    ],
    hazards: [
      { x: 0.475, y: 0.87, w: 0.07, h: 0.05 },
      { x: 0.51, y: 0.505, w: 0.055, h: 0.04 },
      { x: 0.48, y: 0.295, w: 0.055, h: 0.04 },
    ],
    coins: [
      { x: 0.65, y: 0.72 },
      { x: 0.83, y: 0.55 },
      { x: 0.45, y: 0.47 },
      { x: 0.22, y: 0.39 },
      { x: 0.58, y: 0.26 },
    ],
  },
  {
    id: 'campaign-arcade-3',
    name: 'Lava Leap',
    detectedType: 'arcade',
    recommendedMode: 'solo',
    weaponDetected: false,
    summary: 'Precision jumps over glowing red hazards to reach the green flag.',
    source: 'campaign',
    spawn: { x: 0.08, y: 0.7 },
    goal: { x: 0.9, y: 0.34 },
    platforms: [
      { x: 0.02, y: 0.82, w: 0.17, h: 0.06 },
      { x: 0.25, y: 0.72, w: 0.14, h: 0.045 },
      { x: 0.44, y: 0.6, w: 0.15, h: 0.045 },
      { x: 0.65, y: 0.69, w: 0.14, h: 0.045 },
      { x: 0.52, y: 0.39, w: 0.16, h: 0.045 },
      { x: 0.78, y: 0.44, w: 0.2, h: 0.05 },
    ],
    hazards: [
      { x: 0.2, y: 0.87, w: 0.78, h: 0.06 },
      { x: 0.49, y: 0.555, w: 0.045, h: 0.04 },
    ],
    coins: [
      { x: 0.32, y: 0.63 },
      { x: 0.51, y: 0.48 },
      { x: 0.72, y: 0.6 },
      { x: 0.6, y: 0.3 },
      { x: 0.84, y: 0.34 },
    ],
  },
];

export function renderPaperSketchPreview(level: LevelData): string {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#faf6ee';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = 'rgba(99, 134, 189, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x < canvas.width; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y < canvas.height; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  const W = canvas.width;
  const H = canvas.height;

  ctx.fillStyle = '#1a1d24';
  ctx.strokeStyle = '#0c0e12';
  ctx.lineWidth = 3;
  for (const p of level.platforms) {
    ctx.beginPath();
    ctx.roundRect(p.x * W, p.y * H, p.w * W, p.h * H, 4);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = '#e11d48';
  for (const h of level.hazards) {
    const x = h.x * W;
    const y = h.y * H;
    const w = h.w * W;
    const hh = h.h * H;
    ctx.beginPath();
    ctx.moveTo(x, y + hh);
    const spikes = Math.max(2, Math.round(w / 14));
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(x + ((i + 0.5) * w) / spikes, y);
      ctx.lineTo(x + ((i + 1) * w) / spikes, y + hh);
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 2.5;
  for (const c of level.coins) {
    ctx.beginPath();
    ctx.arc(c.x * W, c.y * H, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(level.spawn.x * W, level.spawn.y * H, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('S', level.spawn.x * W, level.spawn.y * H + 1);

  const gx = level.goal.x * W;
  const gy = level.goal.y * H;
  ctx.fillStyle = '#16a34a';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 15 : 7;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const sx = gx + Math.cos(a) * r;
    const sy = gy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
  ctx.fill();

  if (level.detectedType === 'arena360') {
    ctx.save();
    ctx.translate(22, 22);
    ctx.fillStyle = '#4f46e5';
    ctx.beginPath();
    ctx.roundRect(0, 0, 86, 26, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('360° 3D MAZE', 43, 14);
    ctx.restore();
  } else if (level.detectedType === 'shooter' || level.weaponDetected) {
    ctx.save();
    ctx.translate(46, 36);
    ctx.strokeStyle = '#111827';
    ctx.fillStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(0, 0, 44, 14, 3);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(6, 12, 12, 18, 3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(50, 7);
    ctx.lineTo(66, 7);
    ctx.moveTo(52, 2);
    ctx.lineTo(62, -2);
    ctx.moveTo(52, 12);
    ctx.lineTo(62, 16);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BLASTER!', 0, 44);
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}
