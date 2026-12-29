// Loopback-only server for the prepared runtime and a psidk release.
import {createServer} from 'node:http';
import {readFileSync, createReadStream, statSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';

const project = resolve(process.argv[3] || 'host');
const root = resolve(process.argv[2] || 'release', 'site');
const types = {
  '.html':'text/html; charset=utf-8', '.css':'text/css', '.svg':'image/svg+xml',
  '.js':'text/javascript', '.mjs':'text/javascript', '.wasm':'application/wasm',
  '.bin':'application/octet-stream', '.txt':'text/plain'
};
const csp = readFileSync(join(root, '_csp'),'utf8').trim()
  .replace("frame-src supervisor.{{root}};", "frame-src 'none';")
  .replace("frame-ancestors 'self' home.{{root}}", "frame-ancestors 'none'");
const server = createServer((req, res) => {
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
  const route = req.url.split('?')[0];
  const path = route === '/' ? '/index.html' : route;
  const type = types[extname(path)];
  if (!type || !/^\/(?:common\/(?:veil\/)?)?[\w-][\w.-]*$/.test(path)) { res.writeHead(404); res.end(); return; }
  const file = join(path.startsWith('/common/') ? project : root, path);
  const info = statSync(file, {throwIfNoEntry:false});
  if (!info?.isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, {'Content-Security-Policy':csp,'Content-Type':type,'Content-Length':info.size,
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'});
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
});
server.listen(Number(process.argv[4] || 4196), '127.0.0.1', () =>
  console.log('Veil listening on http://127.0.0.1:' + server.address().port + '/'));
