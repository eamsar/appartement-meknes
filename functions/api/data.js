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

export async function onRequestGet({ env }) {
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

export async function onRequestPost({ request, env }) {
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
