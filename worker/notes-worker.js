/**
 * Cloudflare Worker endpoint for Grandma's family message board.
 *
 * Setup in Cloudflare Dashboard:
 * 1. Create a KV Namespace (e.g. NOTES_KV) and bind it to your Worker as `NOTES_KV`.
 * 2. Add a Worker Secret (or Environment Variable) named `FAMILY_PIN` (e.g. "1234").
 * 3. Either deploy this as its own Worker, OR paste the `/notes` route block inside
 *    your existing `tight-meadow-e6e3` Worker's `fetch(request, env)` handler
 *    (before your `/rainfall` handler) so both endpoints share the same *.workers.dev URL.
 */

const NOTES_KEY = 'grandma:notes:v1';
const PINNED_ROUTE_KEY = 'grandma:pinned-route:v1';
const MAX_NOTES = 20;

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Family-Pin',
    'Access-Control-Max-Age': '86400'
  };
}

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(request)
    }
  });
}

async function readActiveNotes(env) {
  const raw = await env.NOTES_KV.get(NOTES_KEY);
  if (!raw) return [];
  let list = [];
  try {
    list = JSON.parse(raw);
    if (!Array.isArray(list)) list = [];
  } catch {
    list = [];
  }
  const now = Date.now();
  return list.filter((n) => !n.expiresAt || n.expiresAt > now);
}

function checkPin(request, env) {
  if (!env.FAMILY_PIN) return false;
  const provided = (request.headers.get('X-Family-Pin') || '').trim();
  return provided.length > 0 && provided === String(env.FAMILY_PIN).trim();
}

export async function handleNotesRequest(request, env) {
  const url = new URL(request.url);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  if (!env.NOTES_KV) {
    return jsonResponse({ error: 'NOTES_KV binding missing' }, 500, request);
  }

  // GET /notes
  if (request.method === 'GET' && url.pathname === '/notes') {
    const notes = await readActiveNotes(env);
    notes.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return jsonResponse({ notes, serverTime: Date.now() }, 200, request);
  }

  // POST /notes
  if (request.method === 'POST' && url.pathname === '/notes') {
    if (!checkPin(request, env)) {
      return jsonResponse({ error: 'Invalid family PIN' }, 401, request);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400, request);
    }

    const author = String(body?.author || '家人').trim().slice(0, 24);
    const text = String(body?.text || '').trim().slice(0, 300);
    if (!text) {
      return jsonResponse({ error: 'Message text is required' }, 400, request);
    }

    const ttlHours = Number(body?.ttlHours);
    const now = Date.now();
    const expiresAt =
      Number.isFinite(ttlHours) && ttlHours > 0
        ? now + ttlHours * 60 * 60 * 1000
        : null;

    const existing = await readActiveNotes(env);
    const note = {
      id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
      author: author || '家人',
      text,
      createdAt: now,
      expiresAt
    };

    const nextNotes = [note, ...existing].slice(0, MAX_NOTES);
    await env.NOTES_KV.put(NOTES_KEY, JSON.stringify(nextNotes));
    return jsonResponse({ note, notes: nextNotes }, 201, request);
  }

  // DELETE /notes/:id
  if (request.method === 'DELETE' && url.pathname.startsWith('/notes/')) {
    if (!checkPin(request, env)) {
      return jsonResponse({ error: 'Invalid family PIN' }, 401, request);
    }
    const id = decodeURIComponent(url.pathname.slice('/notes/'.length)).trim();
    if (!id) {
      return jsonResponse({ error: 'Missing note ID' }, 400, request);
    }

    const existing = await readActiveNotes(env);
    const nextNotes = existing.filter((n) => n.id !== id);
    await env.NOTES_KV.put(NOTES_KEY, JSON.stringify(nextNotes));
    return jsonResponse({ deleted: id, notes: nextNotes }, 200, request);
  }

  // GET /pinned-route
  if (request.method === 'GET' && url.pathname === '/pinned-route') {
    const raw = await env.NOTES_KV.get(PINNED_ROUTE_KEY);
    let route = null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.route && parsed.stopId) route = parsed;
      } catch {}
    }
    return jsonResponse({ route, serverTime: Date.now() }, 200, request);
  }

  // PUT or POST /pinned-route (pins 1 route at a time, replacing any previous one)
  if (
    (request.method === 'PUT' || request.method === 'POST') &&
    url.pathname === '/pinned-route'
  ) {
    if (!checkPin(request, env)) {
      return jsonResponse({ error: 'Invalid family PIN' }, 401, request);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400, request);
    }

    const provider = String(body?.provider || 'kmb').trim().toLowerCase();
    const route = String(body?.route || '').trim().toUpperCase();
    const stopId = String(body?.stopId || '').trim();
    const stopName = String(body?.stopName || '').trim().slice(0, 80);
    const dest = String(body?.dest || '').trim().slice(0, 80);
    const serviceType = Number(body?.serviceType) || 1;
    const dir = String(body?.dir || '').trim().toUpperCase();

    if (!route || !stopId) {
      return jsonResponse({ error: 'route and stopId are required' }, 400, request);
    }

    const pinned = {
      provider: provider === 'ctb' || provider === 'lwb' ? provider : 'kmb',
      route,
      stopId,
      stopName: stopName || stopId,
      dest,
      serviceType,
      dir,
      updatedAt: Date.now()
    };

    await env.NOTES_KV.put(PINNED_ROUTE_KEY, JSON.stringify(pinned));
    return jsonResponse({ route: pinned }, 200, request);
  }

  // DELETE /pinned-route
  if (request.method === 'DELETE' && url.pathname === '/pinned-route') {
    if (!checkPin(request, env)) {
      return jsonResponse({ error: 'Invalid family PIN' }, 401, request);
    }
    await env.NOTES_KV.delete(PINNED_ROUTE_KEY);
    return jsonResponse({ route: null }, 200, request);
  }

  return jsonResponse({ error: 'Not found' }, 404, request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (
      url.pathname === '/notes' ||
      url.pathname.startsWith('/notes/') ||
      url.pathname === '/pinned-route'
    ) {
      return handleNotesRequest(request, env);
    }
    return new Response('Not found', { status: 404 });
  }
};
