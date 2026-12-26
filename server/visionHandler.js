import 'dotenv/config';

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    gameType: {
      type: 'STRING',
      enum: ['arcade', 'shooter', 'arena360'],
    },
    spawn: {
      type: 'OBJECT',
      properties: {
        x: { type: 'INTEGER' },
        y: { type: 'INTEGER' },
      },
      required: ['x', 'y'],
    },
    goal: {
      type: 'OBJECT',
      properties: {
        x: { type: 'INTEGER' },
        y: { type: 'INTEGER' },
      },
      required: ['x', 'y'],
    },
    platforms: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          x: { type: 'INTEGER' },
          y: { type: 'INTEGER' },
          w: { type: 'INTEGER' },
          h: { type: 'INTEGER' },
        },
        required: ['x', 'y', 'w', 'h'],
      },
    },
    hazards: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          x: { type: 'INTEGER' },
          y: { type: 'INTEGER' },
          w: { type: 'INTEGER' },
          h: { type: 'INTEGER' },
        },
        required: ['x', 'y', 'w', 'h'],
      },
    },
    coins: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          x: { type: 'INTEGER' },
          y: { type: 'INTEGER' },
        },
        required: ['x', 'y'],
      },
    },
  },
  required: ['gameType', 'spawn', 'goal', 'platforms', 'hazards', 'coins'],
};

export const SYSTEM_PROMPT = `You are VisionPlay's level parser. Analyze the uploaded hand-drawn sketch and return ONLY valid JSON matching the schema below. All coordinates must be normalized integers from 0 to 1000 (where x=0 is left, x=1000 is right, y=0 is top, y=1000 is bottom).

Rules:
- Detect black/dark horizontal or rectangular shapes as "platforms".
- Detect red shapes, spikes, or wavy lines as "hazards" (or enemy targets in shooter mode).
- Detect a blue circle or letter 'S' as "spawn" (default to {x: 100, y: 700} if missing).
- Detect a green star, flag, or circle as "goal" (default to {x: 900, y: 200} if missing).
- Detect yellow circles as "coins".
- If the drawing clearly contains a gun, blaster, cannon, or stick figure holding a weapon, set "gameType" to "shooter".
- If the drawing is a top-down maze, rooms with walls from above, or labeled "360" / "3D" / "MAZE", set "gameType" to "arena360". Otherwise, default to "arcade".
- Ensure there is always a solid floor platform near the bottom if the drawing leaves the bottom open so the player doesn't immediately fall out of bounds.

Return JSON in this exact format:
{
  "gameType": "arcade",
  "spawn": { "x": 100, "y": 700 },
  "goal": { "x": 900, "y": 200 },
  "platforms": [{ "x": 50, "y": 800, "w": 300, "h": 40 }],
  "hazards": [{ "x": 400, "y": 850, "w": 120, "h": 40 }],
  "coins": [{ "x": 250, "y": 650 }]
}`;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
}

function isThousandScale(raw) {
  const nums = [];
  if (raw?.spawn) nums.push(Number(raw.spawn.x), Number(raw.spawn.y));
  if (raw?.goal) nums.push(Number(raw.goal.x), Number(raw.goal.y));
  if (Array.isArray(raw?.platforms)) {
    for (const p of raw.platforms) {
      nums.push(Number(p.x), Number(p.y), Number(p.w), Number(p.h));
    }
  }
  if (Array.isArray(raw?.hazards)) {
    for (const h of raw.hazards) {
      nums.push(Number(h.x), Number(h.y), Number(h.w), Number(h.h));
    }
  }
  if (Array.isArray(raw?.coins)) {
    for (const c of raw.coins) {
      nums.push(Number(c.x), Number(c.y));
    }
  }
  return nums.some((n) => Number.isFinite(n) && n > 1.5);
}

export function sanitizeLevelData(raw, modePreference = 'auto') {
  const scale = isThousandScale(raw) ? 1000 : 1;

  const platforms = Array.isArray(raw?.platforms)
    ? raw.platforms
        .map((p) => {
          const x = clamp(Number(p.x) / scale, 0.0, 0.96);
          const y = clamp(Number(p.y) / scale, 0.08, 0.95);
          const w = clamp(Number(p.w) / scale, 0.04, 1.0 - x);
          const h = clamp(Number(p.h) / scale, 0.028, Math.min(0.28, 1.0 - y));
          return { x, y, w, h };
        })
        // Drop accidental full-frame border captures
        .filter((p) => !(p.w > 0.92 && p.h > 0.75))
        .slice(0, 28)
    : [];

  const spawn = {
    x: clamp(
      raw?.spawn?.x !== undefined ? Number(raw.spawn.x) / scale : 0.1,
      0.05,
      0.95
    ),
    y: clamp(
      raw?.spawn?.y !== undefined ? Number(raw.spawn.y) / scale : 0.7,
      0.08,
      0.86
    ),
  };

  const goal = {
    x: clamp(
      raw?.goal?.x !== undefined ? Number(raw.goal.x) / scale : 0.9,
      0.05,
      0.95
    ),
    y: clamp(
      raw?.goal?.y !== undefined ? Number(raw.goal.y) / scale : 0.2,
      0.08,
      0.86
    ),
  };

  // Rule: Always ensure there is a solid floor platform near the bottom so the player doesn't immediately fall out of bounds
  const hasBottomFloor = platforms.some((p) => p.y >= 0.76 && p.w >= 0.22);
  const hasFloorUnderSpawn = platforms.some(
    (p) => p.x <= spawn.x + 0.04 && p.x + p.w >= spawn.x - 0.04 && p.y >= spawn.y
  );
  if (!hasBottomFloor) {
    platforms.push({ x: 0.04, y: 0.88, w: 0.92, h: 0.05 });
  } else if (!hasFloorUnderSpawn) {
    const startX = clamp(spawn.x - 0.12, 0.02, 0.72);
    platforms.push({ x: startX, y: clamp(spawn.y + 0.1, 0.78, 0.9), w: 0.26, h: 0.045 });
  }

  const hazards = Array.isArray(raw?.hazards)
    ? raw.hazards
        .map((h) => {
          const x = clamp(Number(h.x) / scale, 0.01, 0.95);
          const y = clamp(Number(h.y) / scale, 0.06, 0.94);
          const w = clamp(Number(h.w) / scale, 0.03, Math.min(0.45, 1.0 - x));
          const hh = clamp(Number(h.h) / scale, 0.03, Math.min(0.25, 1.0 - y));
          return { x, y, w, h: hh };
        })
        .slice(0, 18)
    : [];

  const coins = Array.isArray(raw?.coins)
    ? raw.coins
        .map((c) => ({
          x: clamp(Number(c.x) / scale, 0.05, 0.95),
          y: clamp(Number(c.y) / scale, 0.06, 0.9),
        }))
        .slice(0, 24)
    : [];

  const rawType = raw?.gameType ?? raw?.detectedType;
  let detectedType =
    rawType === 'shooter' ? 'shooter' : rawType === 'arena360' ? 'arena360' : 'arcade';
  if (modePreference === 'arcade' || modePreference === 'shooter' || modePreference === 'arena360') {
    detectedType = modePreference;
  }

  const recommendedMode =
    raw?.recommendedMode === '1v1' || raw?.recommendedMode === '2v2'
      ? raw.recommendedMode
      : 'solo';

  // Exact 0..1000 integer representation matching the VisionPlay parser schema
  const levelJson1000 = {
    gameType: detectedType,
    spawn: { x: Math.round(spawn.x * 1000), y: Math.round(spawn.y * 1000) },
    goal: { x: Math.round(goal.x * 1000), y: Math.round(goal.y * 1000) },
    platforms: platforms.map((p) => ({
      x: Math.round(p.x * 1000),
      y: Math.round(p.y * 1000),
      w: Math.round(p.w * 1000),
      h: Math.round(p.h * 1000),
    })),
    hazards: hazards.map((h) => ({
      x: Math.round(h.x * 1000),
      y: Math.round(h.y * 1000),
      w: Math.round(h.w * 1000),
      h: Math.round(h.h * 1000),
    })),
    coins: coins.map((c) => ({
      x: Math.round(c.x * 1000),
      y: Math.round(c.y * 1000),
    })),
  };

  return {
    gameType: detectedType,
    detectedType,
    recommendedMode,
    spawn,
    goal,
    platforms,
    hazards,
    coins,
    levelJson1000,
    weaponDetected: Boolean(raw?.weaponDetected || detectedType === 'shooter'),
    summary:
      typeof raw?.summary === 'string' && raw.summary.trim()
        ? raw.summary.trim()
        : detectedType === 'arena360'
          ? '360° maze/arena detected — launching 360° 3D First-Person world!'
          : detectedType === 'shooter'
            ? 'Weapon detected — launching 2D Arcade Shooter arena!'
            : 'Sketch parsed into playable 2D Arcade Platformer!',
  };
}

async function callGeminiVision(base64Data, mimeType, apiKey) {
  let lastError = null;

  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: SYSTEM_PROMPT },
            {
              inline_data: {
                mime_type: mimeType || 'image/jpeg',
                data: base64Data,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
    };

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        lastError = new Error(`Gemini ${model} HTTP ${response.status}: ${errText.slice(0, 200)}`);
        continue;
      }

      const payload = await response.json();
      const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        lastError = new Error(`Gemini ${model} returned empty content`);
        continue;
      }

      const parsed = JSON.parse(text);
      return { parsed, model };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('Gemini Vision request failed');
}

export async function processVisionPayload(body) {
  const { imageBase64, mimeType = 'image/jpeg', modePreference = 'auto', clientFallbackData } =
    body || {};

  if (!imageBase64 && !clientFallbackData) {
    return {
      status: 400,
      json: { error: 'Missing imageBase64 payload' },
    };
  }

  const rawBase64 =
    typeof imageBase64 === 'string' && imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (apiKey && rawBase64) {
    try {
      const { parsed, model } = await callGeminiVision(rawBase64, mimeType, apiKey);
      const level = sanitizeLevelData(parsed, modePreference);
      return {
        status: 200,
        json: {
          ...level,
          source: `gemini:${model}`,
        },
      };
    } catch (err) {
      console.warn('[VisionPlay] Gemini Vision unavailable, using local CV fallback:', err?.message);
    }
  }

  if (clientFallbackData) {
    const level = sanitizeLevelData(clientFallbackData, modePreference);
    return {
      status: 200,
      json: {
        ...level,
        source: 'local-cv',
      },
    };
  }

  const fallback = sanitizeLevelData({}, modePreference);
  return {
    status: 200,
    json: {
      ...fallback,
      source: 'fallback-default',
    },
  };
}
