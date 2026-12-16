/** Preview serving: a draft's built site, snapshotted under the editorial home, served on the preview port. */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { send } from './http.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

/** Serves `root` as a static site, refusing paths that leave it. */
export function serveStatic(root, request, response) {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  let file = normalize(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) return send(response, 403, 'Forbidden');
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) return send(response, 404, 'Not found');
  response.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  });
  response.end(readFileSync(file));
}

/** The preview server's handler: serves the chosen draft's built site. */
export function previewHandler(ctx) {
  const { home, previewHosts, state } = ctx;
  return (request, response) => {
    if (!previewHosts.has(request.headers.host)) return send(response, 421, 'Wrong host for the preview.');
    if (state.preview === null) return send(response, 404, 'Choose a draft to preview in the desk.');
    return serveStatic(resolve(home, 'pending', String(state.preview), 'site'), request, response);
  };
}
