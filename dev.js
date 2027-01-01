// Local preview only: LOCAL_DEV=1 ADMIN_PASSWORD=your-test-password node dev.js
const http = require('http'), fs = require('fs'), path = require('path');
const api = require('./server.js');
const types = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', woff2: 'font/woff2', png: 'image/png', jpg: 'image/jpeg' };
http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (p.startsWith('/api/')) return api(req, res);
  const name = p === '/' ? 'index.html' : p === '/admin' ? 'admin.html' : path.basename(p);
  const ext = name.split('.').pop();
  if (!types[ext] || ['server.js', 'dev.js'].includes(name) || !fs.existsSync(path.join(__dirname, name))) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', types[ext]);
  fs.createReadStream(path.join(__dirname, name)).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
