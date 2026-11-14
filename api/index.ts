import express from 'express';
import { youtubeRouter } from '../server/youtubeRouter';

const app = express();
app.use(express.json());
app.use('/api/youtube', youtubeRouter);
app.use('/youtube', youtubeRouter);

export default app;
