export default {
    async fetch(request, env) {
        const incoming = new URL(request.url);
        const isApi = incoming.pathname === "/api" || incoming.pathname.startsWith("/api/");
        const isMaps = incoming.pathname === "/maps" || incoming.pathname.startsWith("/maps/");

        if (!isApi && !isMaps) {
            return env.ASSETS.fetch(request);
        }
        if (isMaps && request.method !== "GET" && request.method !== "HEAD") {
            return new Response(null, {
                status: 405,
                headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" },
            });
        }

        const origin = new URL("http://127.0.0.1:8081");
        origin.pathname = incoming.pathname;
        origin.search = incoming.search;
        const forwarded = new Request(origin, request);
        try {
            return await env.ALLOCA_ORIGIN.fetch(forwarded, { redirect: "manual" });
        } catch {
            return new Response("Origin unavailable", {
                status: 502,
                headers: { "Cache-Control": "no-store" },
            });
        }
    },
};
