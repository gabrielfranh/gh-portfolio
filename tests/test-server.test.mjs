import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHandler } from '../scripts/test-server.mjs';

test('regression server: headers, assets, removed documents and traversal', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'portfolio-server-'));

  try {
    await writeFile(join(directory, 'index.html'), '<!doctype html><title>Fixture</title>');
    await writeFile(join(directory, 'app.js'), 'console.log("fixture")');
    await writeFile(join(directory, '.env'), 'FIXTURE_ONLY=true');
    await writeFile(join(directory, 'cv.pdf'), 'fixture');
    await writeFile(join(directory, 'app.js.map'), '{}');
    await symlink('/etc/hostname', join(directory, 'external.txt'));
    const handler = await createHandler(directory);
    const request = async (path = '/', method = 'GET') => {
      const headers = new Headers();
      let status = 200;
      let body;
      await handler({ url: path, method }, {
        setHeader: (name, value) => headers.set(name, value),
        writeHead: (value) => { status = value; },
        end: (value) => { body = value; },
      });
      return new Response(body, { status, headers });
    };
    await t.test('serves HTML with strict security headers', async () => {
      const response = await request();
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'text/html');
      assert.match(response.headers.get('content-security-policy'), /script-src 'self' https:\/\/www\.google\.com\/recaptcha\//);
      assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
      assert.equal(response.headers.get('x-frame-options'), 'DENY');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('strict-transport-security'), 'max-age=31536000');
    });
    await t.test('serves scripts with the correct MIME type', async () => {
      const response = await request('/app.js');
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'text/javascript');
    });
    for (const path of ['/.env', '/.git/config', '/cv.pdf', '/app.js.map', '/external.txt', '/documents/EN_Gabriel_Habermann.pdf', '/documents/PT_Gabriel_Habermann.pdf', '/%2e%2e%2fetc%2fhostname', '/.env?raw??']) {
      await t.test(`blocks ${path}`, async () => assert.equal((await request(path)).status, 404));
    }
    await t.test('HEAD returns headers without a body', async () => {
      const response = await request('/', 'HEAD');
      assert.equal(response.status, 200);
      assert.equal(await response.text(), '');
    });
  } finally { await rm(directory, { recursive: true, force: true }); }
});
