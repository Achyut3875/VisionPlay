import type { GameGenre, LevelData, ModePreference, PlayMode, Point, Rect } from '../engine/types';

type PixelClass = 0 | 1 | 2 | 3 | 4 | 5;
// 0 = paper/background, 1 = black platform, 2 = red hazard, 3 = blue spawn, 4 = green goal, 5 = yellow coin

interface Blob {
  cls: PixelClass;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  count: number;
}

function classifyPixel(r: number, g: number, b: number): PixelClass {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;

  // Yellow coin (bright warm yellow)
  if (r > 175 && g > 145 && b < 115 && r - b > 75 && g - b > 55) {
    return 5;
  }
  // Red hazard / lava
  if (r > 135 && r > g * 1.45 && r > b * 1.45 && sat > 0.35) {
    return 2;
  }
  // Blue spawn
  if (b > 120 && b > r * 1.35 && b > g * 1.15 && sat > 0.3) {
    return 3;
  }
  // Green goal
  if (g > 110 && g > r * 1.25 && g > b * 1.2 && sat > 0.28) {
    return 4;
  }
  // Black / dark ink platform
  if (lum < 95 && sat < 0.45) {
    return 1;
  }
  return 0;
}

/**
 * Fast client-side Color-CV sketch parser (160x90 grid flood-fill).
 * Produces real normalized level geometry from hand-drawn photos/images and serves as an
 * instant offline/no-API-key fallback for /api/vision.
 */
export async function analyzeImageLocally(
  dataUrl: string,
  modePreference: ModePreference = 'auto'
): Promise<Omit<LevelData, 'id' | 'name'>> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode sketch image'));
    el.src = dataUrl;
  });

  const W = 160;
  const H = 90;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas unavailable');
  }
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;

  const grid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const p = i * 4;
    grid[i] = classifyPixel(data[p], data[p + 1], data[p + 2]);
  }

  const visited = new Uint8Array(W * H);
  const blobs: Blob[] = [];
  const queue = new Int32Array(W * H);

  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const idx = y * W + x;
      const cls = grid[idx] as PixelClass;
      if (cls === 0 || visited[idx]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = idx;
      visited[idx] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % W;
        const cy = (cur / W) | 0;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [cur - 1, cur + 1, cur - W, cur + W];
        for (const n of neighbors) {
          if (n >= 0 && n < W * H && !visited[n] && grid[n] === cls) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      if (count >= 4) {
        blobs.push({ cls, minX, maxX, minY, maxY, count });
      }
    }
  }

  const platforms: Rect[] = [];
  const hazards: Rect[] = [];
  const coins: Point[] = [];
  let spawn: Point = { x: 0.12, y: 0.72 };
  let goal: Point = { x: 0.88, y: 0.24 };
  let foundSpawn = false;
  let foundGoal = false;
  let blasterCue = false;

  for (const b of blobs) {
    const x = b.minX / W;
    const y = b.minY / H;
    const w = (b.maxX - b.minX + 1) / W;
    const h = (b.maxY - b.minY + 1) / H;

    if (b.cls === 1) {
      // Ignore tiny dust specks or full-frame shadows
      if (b.count < 12 || (w > 0.9 && h > 0.75)) continue;
      // Heuristic: compact L-shaped dark icon in top corner often indicates a drawn blaster/gun icon
      if (y < 0.26 && x < 0.28 && w > 0.05 && w < 0.22 && h > 0.05 && h < 0.22) {
        blasterCue = true;
        continue;
      }
      platforms.push({
        x,
        y,
        w: Math.max(0.05, w),
        h: Math.max(0.032, Math.min(0.18, h)),
      });
    } else if (b.cls === 2) {
      if (b.count < 6) continue;
      hazards.push({
        x,
        y,
        w: Math.max(0.035, w),
        h: Math.max(0.035, Math.min(0.2, h)),
      });
    } else if (b.cls === 3 && !foundSpawn) {
      spawn = { x: x + w * 0.5, y: y + h * 0.5 };
      foundSpawn = true;
    } else if (b.cls === 4 && !foundGoal) {
      goal = { x: x + w * 0.5, y: y + h * 0.5 };
      foundGoal = true;
    } else if (b.cls === 5) {
      coins.push({ x: x + w * 0.5, y: y + h * 0.5 });
    }
  }

  if (platforms.length === 0) {
    platforms.push(
      { x: 0.04, y: 0.85, w: 0.92, h: 0.06 },
      { x: 0.22, y: 0.64, w: 0.22, h: 0.045 },
      { x: 0.56, y: 0.48, w: 0.22, h: 0.045 }
    );
  }

  const verticalWalls = platforms.filter((p) => p.h > p.w * 1.35).length;
  let detectedType: GameGenre = blasterCue
    ? 'shooter'
    : verticalWalls >= 2
      ? 'arena360'
      : 'arcade';
  if (
    modePreference === 'arcade' ||
    modePreference === 'shooter' ||
    modePreference === 'arena360'
  ) {
    detectedType = modePreference;
  }

  // Symmetry heuristic for 1v1 recommendation
  const leftPlatforms = platforms.filter((p) => p.x + p.w * 0.5 < 0.45).length;
  const rightPlatforms = platforms.filter((p) => p.x + p.w * 0.5 > 0.55).length;
  const recommendedMode: PlayMode =
    leftPlatforms >= 2 && rightPlatforms >= 2 && Math.abs(leftPlatforms - rightPlatforms) <= 1 && !foundGoal
      ? '1v1'
      : 'solo';

  return {
    spawn,
    goal,
    platforms: platforms.slice(0, 24),
    hazards: hazards.slice(0, 16),
    coins: coins.slice(0, 24),
    detectedType,
    recommendedMode,
    weaponDetected: blasterCue || detectedType === 'shooter',
    summary:
      detectedType === 'arena360'
        ? `Detected ${platforms.length} walls — stepping into 360° 3D World!`
        : detectedType === 'shooter'
          ? `Detected ${platforms.length} platforms & blaster cue — launching 2D Shooter!`
          : `Detected ${platforms.length} platforms, ${hazards.length} hazards, and ${coins.length} coins!`,
  };
}

export async function analyzeSketchWithApi(
  dataUrl: string,
  mimeType: string,
  modePreference: ModePreference
): Promise<LevelData> {
  // Run fast local CV in parallel so offline/no-API-key mode always returns real sketch geometry
  let clientFallbackData: Omit<LevelData, 'id' | 'name'> | null = null;
  try {
    clientFallbackData = await analyzeImageLocally(dataUrl, modePreference);
  } catch {
    clientFallbackData = null;
  }

  const res = await fetch('/api/vision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: dataUrl,
      mimeType,
      modePreference,
      clientFallbackData,
    }),
  });

  if (!res.ok) {
    throw new Error(`Vision API failed (${res.status})`);
  }

  const payload = await res.json();
  const detectedType: GameGenre =
    payload.detectedType === 'arena360' || payload.gameType === 'arena360'
      ? 'arena360'
      : payload.detectedType === 'shooter' || payload.gameType === 'shooter'
        ? 'shooter'
        : 'arcade';

  return {
    id: `sketch-${Date.now()}`,
    name:
      detectedType === 'arena360'
        ? 'Scanned 360° Arena'
        : detectedType === 'shooter'
          ? 'Scanned Blaster Arena'
          : 'Scanned Sketch Level',
    spawn: payload.spawn,
    goal: payload.goal,
    platforms: payload.platforms,
    hazards: payload.hazards,
    coins: payload.coins,
    detectedType,
    recommendedMode: payload.recommendedMode,
    weaponDetected: payload.weaponDetected,
    summary: payload.summary,
    source: payload.source,
    previewDataUrl: dataUrl,
  };
}
