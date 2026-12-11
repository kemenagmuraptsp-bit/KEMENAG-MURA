import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import app from '../api/index.ts';

test('SMTP API runs without Vite and protects credentials', async () => {
  const originalFetch = globalThis.fetch;
  const previousSecret = process.env.SMTP_CONFIG_SECRET;
  let savedFields: Record<string, { stringValue?: string }> | undefined;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith('http://127.0.0.1:')) return originalFetch(input, init);
    if (url.startsWith('https://identitytoolkit.googleapis.com/')) {
      const token = JSON.parse(String(init?.body)).idToken;
      return Response.json({ users: [{ localId: 'test-admin', emailVerified: true,
        email: token === 'admin-test-token' ? 'kemenagmuraptsp@gmail.com' : 'public@example.test' }] });
    }
    if (url.startsWith('https://firestore.googleapis.com/') && url.endsWith('documents:commit')) {
      savedFields = JSON.parse(String(init?.body)).writes[0].update.fields;
      return Response.json({ writeResults: [] });
    }
    if (url.startsWith('https://firestore.googleapis.com/')) {
      return new Response('{}', { status: 404 });
    }
    throw new Error(`Unexpected external request: ${url}`);
  };
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const request = (route: string, token?: string, body?: object) => fetch(origin + route, {
    method: body ? 'POST' : 'GET',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  try {
    assert.equal((await request('/api/health')).status, 200);
    for (const route of ['/api/admin/smtp-config', '/api/admin/smtp-test', '/api/ptsp/notify-completion']) {
      const response = await request(route, undefined, route.endsWith('smtp-config') ? undefined : {});
      assert.equal(response.status, 401);
      assert.match(response.headers.get('content-type') || '', /application\/json/);
    }
    assert.equal((await request('/api/admin/smtp-config', 'public-test-token')).status, 403);
    const defaults = await (await request('/api/admin/smtp-config', 'admin-test-token')).json();
    assert.equal(defaults.host, 'smtp.gmail.com');
    assert.equal(defaults.user, 'kemenagmuraptsp@gmail.com');
    assert.equal(defaults.fromEmail, defaults.user);
    assert.equal(defaults.enabled, false);
    assert.equal(defaults.hasPassword, false);
    const settings = { enabled: true, host: defaults.host, port: 587, secure: false,
      user: defaults.user, fromEmail: defaults.user, fromName: 'PTSP test', pass: 'synthetic-test-only' };
    delete process.env.SMTP_CONFIG_SECRET;
    const blocked = await request('/api/admin/smtp-config', 'admin-test-token', settings);
    assert.equal(blocked.status, 500);
    assert.match((await blocked.json()).error, /SMTP_CONFIG_SECRET/);
    assert.equal(savedFields, undefined);
    process.env.SMTP_CONFIG_SECRET = 'synthetic-encryption-key-for-tests-only-12345';
    const saved = await request('/api/admin/smtp-config', 'admin-test-token', settings);
    assert.equal(saved.status, 200);
    const publicResult = await saved.json();
    assert.equal(publicResult.config.hasPassword, true);
    assert.equal(publicResult.config.configured, true);
    const stored = savedFields as Record<string, { stringValue?: string }> | undefined;
    assert.match(stored?.encryptedPass?.stringValue || '', /^v1:/);
    assert.ok(!JSON.stringify(savedFields).includes(settings.pass));
    assert.ok(!JSON.stringify(publicResult).includes(settings.pass));
    assert.ok(!JSON.stringify(publicResult).includes('encryptedPass'));
    const unknown = await request('/api/does-not-exist');
    assert.equal(unknown.status, 404);
    assert.match(unknown.headers.get('content-type') || '', /application\/json/);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousSecret === undefined) delete process.env.SMTP_CONFIG_SECRET;
    else process.env.SMTP_CONFIG_SECRET = previousSecret;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
