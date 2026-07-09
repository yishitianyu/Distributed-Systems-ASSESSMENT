const http = require('http');
const path = require('path');

const { ProductMutexSystem } = require('./src/inventory-system');

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://127.0.0.1:3001';
const DATA_FILE = path.join(__dirname, 'data', 'state.json');

const system = new ProductMutexSystem({ dataFile: DATA_FILE });
const ready = system.initialize();

const server = http.createServer(async (req, res) => {
  try {
    await ready;
    await route(req, res);
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Server error' });
  }
});

server.listen(PORT, () => {
  console.log(`Product mutex demo running at http://127.0.0.1:${PORT}`);
});

setInterval(() => {
  system.tick().catch((error) => system.log('system', `Tick error: ${error.message}`));
}, 500);

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'OPTIONS') {
    return sendCors(res, 204);
  }
  if (url.pathname === '/api/state' && req.method === 'GET') {
    return sendJson(res, 200, system.snapshot());
  }
  if ((url.pathname === '/api/action' || url.pathname === '/api/transport') && req.method === 'POST') {
    const body = await readBody(req);
    try {
      const result = await system.startAction(body);
      return sendJson(res, 202, result);
    } catch (error) {
      return sendJson(res, error.statusCode || 400, {
        error: error.message,
        code: error.code || 'BAD_REQUEST',
      });
    }
  }
  if (url.pathname === '/api/lock-demo' && req.method === 'POST') {
    try {
      const result = await system.startLockDemo();
      return sendJson(res, 202, result);
    } catch (error) {
      return sendJson(res, error.statusCode || 400, {
        error: error.message,
        code: error.code || 'BAD_REQUEST',
      });
    }
  }
  if (url.pathname === '/api/reset' && req.method === 'POST') {
    const result = await system.reset();
    return sendJson(res, 200, result);
  }

  return sendJson(res, 404, { error: 'Not found' });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    ...corsHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload, null, 2));
}

function sendCors(res, statusCode) {
  res.writeHead(statusCode, corsHeaders());
  res.end();
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': CLIENT_ORIGIN,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}
