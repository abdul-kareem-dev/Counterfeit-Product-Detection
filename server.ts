import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTsMlRouter } from './server_ml/router.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const FLASK_PORT = 5001;
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);

let flaskProcess: ChildProcess | null = null;
let flaskReady = false;

function hasPythonMlStack(): boolean {
  try {
    const check = spawnSync(
      'python3',
      ['-c', 'import flask, pandas, numpy, sklearn, scipy, joblib'],
      { cwd: __dirname, stdio: 'ignore', timeout: 4000 }
    );
    return check.status === 0;
  } catch {
    return false;
  }
}

function startFlaskInBackground() {
  if (!hasPythonMlStack()) {
    console.log('[server] Python ML packages not found in container; using native TypeScript ML engine.');
    return;
  }

  const proc = spawn('python3', ['app.py', '--host', '127.0.0.1', '--port', String(FLASK_PORT)], {
    cwd: __dirname,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PYTHONUNBUFFERED: '1' },
  });
  flaskProcess = proc;

  proc.stdout?.on('data', (chunk) => {
    const msg = chunk.toString().trim();
    if (msg) console.log(`[flask] ${msg}`);
  });
  proc.stderr?.on('data', (chunk) => {
    const msg = chunk.toString().trim();
    if (msg) console.error(`[flask] ${msg}`);
  });
  proc.on('exit', (code) => {
    flaskReady = false;
    console.log(`[flask] exited with code ${code}; falling back to TypeScript ML engine.`);
  });

  const startTime = Date.now();
  const checkHealth = () => {
    if (proc.killed || proc.exitCode !== null) return;
    const req = http.get(`http://127.0.0.1:${FLASK_PORT}/api/health`, (res) => {
      res.resume();
      if (res.statusCode && res.statusCode < 500) {
        flaskReady = true;
        console.log(`[server] Flask ML backend ready on 127.0.0.1:${FLASK_PORT}`);
      } else if (Date.now() - startTime < 20000) {
        setTimeout(checkHealth, 300);
      }
    });
    req.on('error', () => {
      if (Date.now() - startTime < 20000) {
        setTimeout(checkHealth, 300);
      }
    });
    req.end();
  };

  setTimeout(checkHealth, 300);
}

function proxyToFlask(req: express.Request, res: express.Response) {
  const options: http.RequestOptions = {
    hostname: '127.0.0.1',
    port: FLASK_PORT,
    path: req.originalUrl,
    method: req.method,
    headers: {
      ...req.headers,
      host: `127.0.0.1:${FLASK_PORT}`,
    },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode || 500, proxyRes.headers);
    proxyRes.pipe(res, { end: true });
  });

  proxyReq.on('error', (err) => {
    console.error('[proxy error]', err.message);
    if (!res.headersSent) {
      res.status(502).json({ error: 'ML backend service is temporarily unavailable.' });
    }
  });

  req.pipe(proxyReq, { end: true });
}

async function bootstrap() {
  const app = express();
  const tsMlRouter = createTsMlRouter();

  // Route /api/* to Python Flask when ready, or TypeScript ML engine immediately
  app.use('/api', (req, res, next) => {
    if (flaskReady) {
      proxyToFlask(req, res);
      return;
    }
    tsMlRouter(req, res, next);
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Application listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
    startFlaskInBackground();
  });

  const cleanup = () => {
    if (flaskProcess && !flaskProcess.killed) {
      flaskProcess.kill('SIGTERM');
    }
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  if (flaskProcess && !flaskProcess.killed) {
    flaskProcess.kill('SIGTERM');
  }
  process.exit(1);
});
