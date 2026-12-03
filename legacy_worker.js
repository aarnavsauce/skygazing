export default {
  async fetch(request) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "https://aarnavsauce.github.io",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);
    const lat = url.searchParams.get("lat");
    const lon = url.searchParams.get("lon");
    const dist = url.searchParams.get("dist") || "15";

    if (!lat || !lon) {
      return new Response("Missing lat/lon", { status: 400, headers: corsHeaders });
    }

    const upstream = await fetch(`https://api.adsb.lol/v2/lat/${lat}/lon/${lon}/dist/${dist}`);
    const body = await upstream.text();

    return new Response(body, {
      status: upstream.status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });
  }
};