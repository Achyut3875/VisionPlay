import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RoomManager } from './roomManager.js';
import { processVisionPayload } from './visionHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');

const app = express();
app.use(express.json({ limit: '12mb' }));

// CORS headers so a Vercel-hosted frontend can connect to this standalone backend
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const roomManager = new RoomManager();

app.post('/api/vision', async (req, res) => {
  try {
    const result = await processVisionPayload(req.body);
    res.status(result.status).json(result.json);
  } catch (err) {
    console.error('[VisionPlay] /api/vision error:', err);
    res.status(500).json({ error: 'Vision processing failed' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    ...roomManager.getStats(),
  });
});

app.get('/api/rooms/stats', (_req, res) => {
  res.json(roomManager.getStats());
});

app.use(express.static(distDir));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const server = http.createServer(app);
roomManager.attachToServer(server, '/ws');

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => {
  console.log(`VisionPlay server listening on http://localhost:${port} (WS at /ws)`);
});
