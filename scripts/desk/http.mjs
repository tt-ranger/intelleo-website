/** Small HTTP helpers shared by the desk and preview servers. */

export function send(response, status, body, type = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  response.end(typeof body === 'string' ? body : JSON.stringify(body));
}

export const json = (response, status, body) => send(response, status, body, 'application/json');

export async function readJson(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 2_000_000) throw new Error('Request too large.');
  }
  return raw ? JSON.parse(raw) : {};
}
