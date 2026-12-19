import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import worker from "./worker.mjs";

test("API reaches the fixed private origin with method, query, body and credentials", async () => {
    const request = new Request("https://alloca.example.workers.dev/api/v1/bookings?q=test", {
        method: "POST",
        headers: { Authorization: "Bearer test", Cookie: "refresh=test", "Idempotency-Key": "idem-edge-1" },
        body: "{}",
    });
    const response = await worker.fetch(request, {
        ALLOCA_ORIGIN: {
            async fetch(forwarded, options) {
                assert.equal(forwarded.url, "http://127.0.0.1:8081/api/v1/bookings?q=test");
                assert.equal(forwarded.method, "POST");
                assert.equal(forwarded.headers.get("Authorization"), "Bearer test");
                assert.equal(forwarded.headers.get("Cookie"), "refresh=test");
                assert.equal(forwarded.headers.get("Idempotency-Key"), "idem-edge-1");
                assert.equal(await forwarded.text(), "{}");
                assert.equal(options.redirect, "manual");
                return new Response(null, {
                    status: 201,
                    headers: {
                        "Cache-Control": "no-store",
                        Location: "/api/v1/bookings/1",
                        "Idempotency-Replayed": "true",
                    },
                });
            },
        },
    });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("Location"), "/api/v1/bookings/1");
    assert.equal(response.headers.get("Idempotency-Replayed"), "true");
});

test("image requests stay on the private origin and image writes are rejected", async () => {
    const url = "https://alloca.example.workers.dev/maps/zones/zone/map.png";
    const env = {
        ALLOCA_ORIGIN: {
            async fetch(forwarded) {
                assert.equal(new URL(forwarded.url).pathname, "/maps/zones/zone/map.png");
                return new Response("image", { headers: { "Content-Type": "image/png" } });
            },
        },
    };
    assert.equal(await (await worker.fetch(new Request(url), env)).text(), "image");
    assert.equal((await worker.fetch(new Request(url, { method: "PUT" }), env)).status, 405);
});

test("SPA routing leaves API and maps out of static fallback", async () => {
    const config = JSON.parse(await readFile(new URL("./wrangler.json", import.meta.url), "utf8"));
    assert.equal(config.assets.not_found_handling, "single-page-application");
    assert.deepEqual(config.assets.run_worker_first, ["/api", "/api/*", "/maps", "/maps/*"]);
    const response = await worker.fetch(new Request("https://alloca.example.workers.dev/bookings"), {
        ASSETS: { fetch: () => new Response("SPA") },
    });
    assert.equal(await response.text(), "SPA");
});

test("an unreachable private origin returns an uncached 502", async () => {
    const response = await worker.fetch(new Request("https://alloca.example.workers.dev/api"), {
        ALLOCA_ORIGIN: { fetch: () => { throw new Error("internal"); } },
    });
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(await response.text(), "Origin unavailable");
});
