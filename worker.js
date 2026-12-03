export default {
  async fetch(request, env, ctx) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "https://aarnavsauce.github.io",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);
    const lat = Number(url.searchParams.get("lat"));
    const lon = Number(url.searchParams.get("lon"));
    const dist = url.searchParams.get("dist") || "15";

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return new Response("Missing lat/lon", { status: 400, headers: corsHeaders });
    }

    // Snap to ~1.1 km grid so nearby users share the same 10s edge cache entry
    const gridLat = lat.toFixed(2);
    const gridLon = lon.toFixed(2);
    const cacheKey = new Request(`https://adsb-cache.internal/v2/lat/${gridLat}/lon/${gridLon}/dist/${dist}`);
    const cache = caches.default;

    let cached = await cache.match(cacheKey);
    if (cached) {
      const hitHeaders = new Headers(cached.headers);
      Object.entries(corsHeaders).forEach(([k, v]) => hitHeaders.set(k, v));
      hitHeaders.set("X-Cache", "HIT");
      return new Response(cached.body, { status: cached.status, headers: hitHeaders });
    }

    const upstream = await fetch(`https://api.adsb.lol/v2/lat/${gridLat}/lon/${gridLon}/dist/${dist}`);
    const body = await upstream.text();

    const response = new Response(body, {
      status: upstream.status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": upstream.ok ? "public, max-age=10" : "no-store",
        "X-Cache": "MISS"
      }
    });

    if (upstream.ok) {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }

    return response;
  }
};