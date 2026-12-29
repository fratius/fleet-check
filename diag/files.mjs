// Diagnose only: the app's public files (the 3D models) for the phone.
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
createServer((q, r) => { const f = 'public' + decodeURIComponent(new URL(q.url, 'http://x').pathname); console.log(q.url, existsSync(f)); if (!existsSync(f) || f.includes('..')) { r.writeHead(404, { 'access-control-allow-origin': '*' }); return r.end(); } r.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': f.endsWith('.webp') ? 'image/webp' : 'application/octet-stream' }); createReadStream(f).pipe(r); }).listen(8090, '127.0.0.1');
