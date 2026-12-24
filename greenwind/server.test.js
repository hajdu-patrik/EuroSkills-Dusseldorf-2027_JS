const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// server.js reads its configuration on load, so the environment has to be set first.
// The tests run on a temporary database and never touch database.json.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'greenwind-'));
const dbFile = path.join(tmpDir, 'db.json');
const cells = [
    { x: 0, y: 0, type: 'Grass', hasTurbine: false },
    { x: 1, y: 0, type: 'Lake', hasTurbine: false }
];
fs.writeFileSync(dbFile, JSON.stringify({ projects: [{ id: 'p1', name: 'A(1)', mapData: `${'a'.repeat(40)}!`, cells }] }));
Object.assign(process.env, { NODE_ENV: 'test', DB_FILE: dbFile, ADMIN_TOKEN: 'test-token' });

const { createApp } = require('./server');

let server;
let base;

before(async () => {
    server = createApp().listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
    server.closeAllConnections();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
});

const send = (method, url, body, headers = {}) => fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body && JSON.stringify(body)
});

test('errors raised inside the json-server router do not expose a stack trace', async t => {
    t.mock.method(console, 'error', () => {});
    const res = await send('POST', '/projects', { id: 'p1' }, { Authorization: 'Bearer test-token' });
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'Internal server error.' });
});

test('_like filters match literal text and never run as a regular expression', async () => {
    const names = async query => {
        const res = await send('GET', `/projects?${query}`);
        assert.equal(res.status, 200);
        return (await res.json()).map(p => p.name);
    };
    assert.deepEqual(await names('name_like=('), ['A(1)']);
    assert.deepEqual(await names('name_like[0][0]=('), ['A(1)']);
    assert.deepEqual(await names('name_like=a(1'), ['A(1)']);
    assert.deepEqual(await names('name_like=.*'), []);
});

test('writes are refused without a valid admin token', async () => {
    assert.equal((await send('DELETE', '/projects/p1')).status, 401);
    assert.equal((await send('POST', '/projects/p1', {}, { 'X-HTTP-Method-Override': 'DELETE' })).status, 401);
    assert.equal((await send('DELETE', '/projects/p1', undefined, { Authorization: 'Bearer wrong' })).status, 403);
});

test('a public PUT can only change valid turbine placement', async () => {
    const place = index => cells.map((c, i) => ({ ...c, hasTurbine: i === index }));
    const ok = await send('PUT', '/projects/p1', { name: 'changed', cells: place(0) });
    assert.equal(ok.status, 200);
    const project = await ok.json();
    assert.equal(project.name, 'A(1)');
    assert.equal(project.cells[0].hasTurbine, true);
    assert.equal((await send('PUT', '/projects/p1', { cells: place(1) })).status, 422);
});
