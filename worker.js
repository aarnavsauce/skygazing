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

    // 1. Try ADSB.lol first
    const upstream = await fetch(`https://api.adsb.lol/v2/lat/${gridLat}/lon/${gridLon}/dist/${dist}`);
    if (upstream.ok) {
      const body = await upstream.text();
      const response = new Response(body, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=10",
          "X-Source": "ADSB.lol"
        }
      });
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
      return response;
    }

    // 2. Fallback to OpenSky server-side (bypasses browser CORS)
    const dLat = 0.25;
    const dLon = 0.25 / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const osUrl = `https://opensky-network.org/api/states/all?lamin=${(lat - dLat).toFixed(4)}&lamax=${(lat + dLat).toFixed(4)}&lomin=${(lon - dLon).toFixed(4)}&lomax=${(lon + dLon).toFixed(4)}`;
    const osRes = await fetch(osUrl);

    if (osRes.ok) {
      const json = await osRes.json();
      const ac = (json.states || [])
        .filter((s) => s[5] !== null && s[6] !== null && !s[8])
        .map((s) => ({
          hex: s[0],
          flight: (s[1] || "").trim(),
          lon: s[5],
          lat: s[6],
          alt_baro: s[7] !== null ? s[7] * 3.28084 : (s[13] !== null ? s[13] * 3.28084 : null),
          gs: s[9] !== null ? s[9] * 1.94384 : null,
          track: s[10],
          baro_rate: s[11] !== null ? s[11] * 196.85 : 0,
          t: ""
        }));

      const response = new Response(JSON.stringify({ ac }), {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=10",
          "X-Source": "OpenSky"
        }
      });
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
      return response;
    }

    return new Response(JSON.stringify({ error: "Upstream rate limited" }), {
      status: 429,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
};