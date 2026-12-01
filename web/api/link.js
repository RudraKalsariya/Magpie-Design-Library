// Vercel Function: POST /api/link. All the logic, and the reasons for its
// limits, are in ../server/link.js.

import { handleLink } from '../server/link.js';

const MAX_BODY = 16 * 1024;

async function respond(request) {
  const raw = await request.text();
  const result = await handleLink({
    method: request.method,
    headers: Object.fromEntries(request.headers),
    body: raw.length > MAX_BODY ? '' : raw,
    ip: (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip') || '',
  });
  return new Response(result.body, { status: result.status, headers: result.headers });
}

export const POST = respond;
export const GET = respond;
