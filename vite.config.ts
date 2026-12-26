import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { RoomManager } from './server/roomManager.js';
import { processVisionPayload } from './server/visionHandler.js';

function visionApiPlugin() {
  const roomManager = new RoomManager();

  return {
    name: 'visionplay-api-and-ws-middleware',
    configureServer(server) {
      if (server.httpServer) {
        roomManager.attachToServer(server.httpServer, '/ws');
      }

      server.middlewares.use('/api/rooms/stats', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(roomManager.getStats()));
      });

      server.middlewares.use('/api/health', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            ok: true,
            geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
            ...roomManager.getStats(),
          })
        );
      });

      server.middlewares.use('/api/vision', (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 14 * 1024 * 1024) {
            res.statusCode = 413;
            res.end(JSON.stringify({ error: 'Image payload too large' }));
            req.destroy();
          }
        });
        req.on('end', async () => {
          try {
            const parsed = body ? JSON.parse(body) : {};
            const result = await processVisionPayload(parsed);
            res.statusCode = result.status;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(result.json));
          } catch {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Vision processing error' }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), visionApiPlugin()],
  server: {
    port: 5173,
    host: true,
  },
});
