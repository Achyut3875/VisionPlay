import { processVisionPayload } from '../server/visionHandler.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const result = await processVisionPayload(body);
    return res.status(result.status).json(result.json);
  } catch (err) {
    console.error('[VisionPlay] Vercel /api/vision error:', err);
    return res.status(500).json({ error: 'Vision processing failed' });
  }
}
