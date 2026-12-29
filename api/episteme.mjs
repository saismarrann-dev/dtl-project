import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const allowed = ['accept', 'content-type', 'cookie', 'x-episteme-request'];
const servicePaths = new Set(['/docs', '/openapi.json']);

export default async function handler(request, response) {
  const incoming = new URL(request.url, 'http://episteme.invalid');
  const path = incoming.searchParams.get('__episteme_path') ?? '';
  if (!(path.startsWith('/api/') || servicePaths.has(path)) || path.includes('\\')) {
    return response.status(404).json({ detail: 'Route not found.' });
  }
  incoming.searchParams.delete('__episteme_path');
  const location = process.env.EPISTEME_API_ORIGIN;
  if (!location) {
    return response.status(503).json({ detail: 'The hosted Episteme API is awaiting configuration.' });
  }
  try {
    const origin = new URL(location);
    if (origin.protocol !== 'https:') throw new Error('The backend must use HTTPS.');
    const target = new URL(origin.origin);
    target.pathname = path;
    target.search = incoming.search;
    const headers = new Headers();
    for (const name of allowed) {
      const value = request.headers[name];
      if (typeof value === 'string') headers.set(name, value);
    }
    const backend = await fetch(target, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request,
      duplex: 'half',
      redirect: 'manual',
      signal: AbortSignal.timeout(55000),
    });
    for (const name of ['content-type', 'content-disposition', 'cache-control', 'retry-after']) {
      const value = backend.headers.get(name);
      if (value) response.setHeader(name, value);
    }
    const cookies = backend.headers.getSetCookie();
    if (cookies.length) response.setHeader('Set-Cookie', cookies);
    response.statusCode = backend.status;
    if (backend.body) await pipeline(Readable.fromWeb(backend.body), response);
    else response.end();
  } catch {
    if (!response.headersSent) return response.status(502).json({ detail: 'The hosted Episteme API is unavailable.' });
    response.destroy();
  }
}

export const config = { api: { bodyParser: false } };
