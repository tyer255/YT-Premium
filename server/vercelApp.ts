import express from 'express';
import { youtubeRouter } from './youtubeRouter';

const app = express();
app.use(express.json());

// Normalize Vercel rewritten paths (e.g. /api/index?__ytpath=feed&category=All)
app.use((req, _res, next) => {
  const ytPath = req.query.__ytpath;
  if (typeof ytPath === 'string' && ytPath) {
    const cleanPath = ytPath.replace(/^\/+/, '');
    const searchParams = new URLSearchParams();
    for (const [k, v] of Object.entries(req.query)) {
      if (k !== '__ytpath' && typeof v === 'string') {
        searchParams.set(k, v);
      }
    }
    const qs = searchParams.toString();
    req.url = `/api/youtube/${cleanPath}${qs ? `?${qs}` : ''}`;
  }
  next();
});

app.use('/api/youtube', youtubeRouter);
app.use('/youtube', youtubeRouter);
app.use('/', youtubeRouter);

export default app;
