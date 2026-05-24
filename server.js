const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const PORT = 8083;
const HTTPS_PORT = 8443;

const mime = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.ico': 'image/x-icon'
};

function handler(req, res) {
  let p = req.url === '/' ? '/index.html' : req.url;
  p = path.join(__dirname, p);
  if (!p.startsWith(__dirname)) { res.writeHead(403); res.end(); return; }
  const ext = path.extname(p);
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

http.createServer(handler).listen(PORT, '0.0.0.0', () => {
  console.log(`HTTP  server running at http://0.0.0.0:${PORT}`);
  printLAN(PORT, 'http');
});

const sslOpts = {
  key: fs.readFileSync(path.join(__dirname, 'ssl', 'key.pem')),
  cert: fs.readFileSync(path.join(__dirname, 'ssl', 'cert.pem'))
};

https.createServer(sslOpts, handler).listen(HTTPS_PORT, '0.0.0.0', () => {
  console.log(`HTTPS server running at https://0.0.0.0:${HTTPS_PORT}`);
  printLAN(HTTPS_PORT, 'https');
});

function printLAN(port, proto) {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        console.log(`  LAN: ${proto}://${iface.address}:${port}`);
      }
    }
  }
}
