const KV_KEY = "apartment";
const ADMIN_PIN = "1234";
const MAX_VALUE_BYTES = 24 * 1024 * 1024;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function hasKV(env) {
  return env.APARTMENT_KV
    && typeof env.APARTMENT_KV.get === "function"
    && typeof env.APARTMENT_KV.put === "function";
}

async function getData(env) {
  if (!hasKV(env)) {
    return jsonResponse({ error: "APARTMENT_KV is not configured." }, 503);
  }

  try {
    const data = await env.APARTMENT_KV.get(KV_KEY, "json");
    return jsonResponse({ data: data ?? null });
  } catch (error) {
    console.error("Unable to read apartment data from KV.", error);
    return jsonResponse({ error: "Unable to load saved apartment data." }, 500);
  }
}

async function saveData(request, env) {
  if (!hasKV(env)) {
    return jsonResponse({ error: "APARTMENT_KV is not configured." }, 503);
  }

  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return jsonResponse({ error: "Expected an application/json request." }, 415);
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_VALUE_BYTES) {
    return jsonResponse({ error: "The saved data exceeds the 24 MiB limit." }, 413);
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_VALUE_BYTES) {
    return jsonResponse({ error: "The saved data exceeds the 24 MiB limit." }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Invalid JSON request." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid request body." }, 400);
  }
  if (body.pin !== ADMIN_PIN) {
    return jsonResponse({ error: "Incorrect PIN." }, 401);
  }

  if (!Object.hasOwn(body, "data")) {
    return jsonResponse({ authenticated: true });
  }
  if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
    return jsonResponse({ error: "Apartment data must be a JSON object." }, 400);
  }

  try {
    await env.APARTMENT_KV.put(KV_KEY, JSON.stringify(body.data));
    return jsonResponse({ saved: true });
  } catch (error) {
    console.error("Unable to save apartment data to KV.", error);
    return jsonResponse({ error: "Unable to save apartment data." }, 500);
  }
}

function methodNotAllowed(allow) {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: { Allow: allow },
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/data") {
      if (request.method === "GET") return getData(env);
      if (request.method === "POST") return saveData(request, env);
      return methodNotAllowed("GET, POST");
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return methodNotAllowed("GET, HEAD");
    }
    if (!env.ASSETS || typeof env.ASSETS.fetch !== "function") {
      return new Response("Static assets are not configured.", { status: 503 });
    }

    return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
  },
};
