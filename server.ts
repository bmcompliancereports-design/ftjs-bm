import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { onRequestGet as healthGet } from './functions/api/health';
import { onRequestPost as ocrPost } from './functions/api/ocr';
import { onRequestPost as documentsAnalyzePost } from './functions/api/documents/analyze';
import { onRequestPost as aiAssistPost } from './functions/api/ai/assist';
import type { PagesContext } from './functions/_shared/workersAi';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function runPagesHandler(
  handler: (context: PagesContext) => Promise<Response>,
  req: express.Request,
  res: express.Response
) {
  const origin = `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;
  const url = new URL(req.originalUrl, origin).toString();
  const init: RequestInit = {
    method: req.method,
    headers: { 'Content-Type': req.get('content-type') || 'application/json' },
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    init.body = JSON.stringify(req.body ?? {});
  }

  const webReq = new Request(url, init);
  const webRes = await handler({
    request: webReq,
    env: {},
    params: {},
  });

  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const text = await webRes.text();
  res.send(text);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (req, res, next) => {
    runPagesHandler(healthGet, req, res).catch(next);
  });

  app.post('/api/ocr', (req, res, next) => {
    runPagesHandler(ocrPost, req, res).catch(next);
  });

  app.post('/api/documents/analyze', (req, res, next) => {
    runPagesHandler(documentsAnalyzePost, req, res).catch(next);
  });

  app.post('/api/ai/assist', (req, res, next) => {
    runPagesHandler(aiAssistPost, req, res).catch(next);
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Barangay Batong Malake FTJS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
