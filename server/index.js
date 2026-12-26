import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processVisionPayload } from './visionHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');

const app = express();
app.use(express.json({ limit: '12mb' }));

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
  });
});

app.use(express.static(distDir));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`VisionPlay server listening on http://localhost:${port}`);
});
