const http = require('http');
const path = require('path');
const { promises: fs } = require('fs');

const PORT = process.env.CLIENT_PORT ? Number(process.env.CLIENT_PORT) : 3001;
const PUBLIC_DIR = path.join(__dirname, 'public');

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === '/' || url.pathname === '/index.html') {
      return serveFile('index.html', 'text/html; charset=utf-8', res);
    }
    if (url.pathname === '/client.html') {
      return serveFile('index.html', 'text/html; charset=utf-8', res);
    }
    if (url.pathname === '/server.html') {
      return serveFile('server.html', 'text/html; charset=utf-8', res);
    }
    if (url.pathname === '/app.js') {
      return serveFile('app.js', 'text/javascript; charset=utf-8', res);
    }
    if (url.pathname === '/server-app.js') {
      return serveFile('server-app.js', 'text/javascript; charset=utf-8', res);
    }
    if (url.pathname === '/styles.css') {
      return serveFile('styles.css', 'text/css; charset=utf-8', res);
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Not found' }, null, 2));
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: error.message || 'Client server error' }, null, 2));
  }
});

server.listen(PORT, () => {
  console.log(`Client UI running at http://127.0.0.1:${PORT}`);
});

async function serveFile(fileName, contentType, res) {
  const filePath = path.join(PUBLIC_DIR, fileName);
  const data = await fs.readFile(filePath);
  res.writeHead(200, { 'Content-Type': contentType });
  res.end(data);
}
