import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { youtubeRouter } from './server/youtubeRouter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json());
  app.use('/api/youtube', youtubeRouter);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`YouTube.js server listening on http://0.0.0.0:${port}`);
    // Pre-warm Innertube, Home feed, and Shorts caches in the background for 0ms client response
    setTimeout(() => {
      fetch(`http://127.0.0.1:${port}/api/youtube/feed?category=All`).catch(() => {});
      fetch(`http://127.0.0.1:${port}/api/youtube/shorts`).catch(() => {});
    }, 50);
  });
}

startServer();
