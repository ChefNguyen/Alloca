const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const context = {};
runInNewContext(readFileSync(join(__dirname, 'cloudfront-spa.js'), 'utf8'), context);

test('rewrites browser routes to the SPA entry point', () => {
    for (const uri of ['/', '/resources/abc', '/my-bookings/']) {
        assert.equal(context.handler({ request: { uri } }).uri, '/index.html');
    }
});

test('preserves protected API, image and static asset URLs', () => {
    for (const uri of ['/api', '/api/v1/auth/refresh', '/maps/zones/a/image.png', '/assets/chunk.js', '/assets/font', '/favicon.ico']) {
        const request = { uri, method: 'GET' };
        assert.equal(context.handler({ request }), request);
        assert.equal(request.uri, uri);
    }
});
