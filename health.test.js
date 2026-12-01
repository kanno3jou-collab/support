const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { startHealthServer } = require('./health');

test('health endpoint reflects readiness and rejects unrelated paths', async t => {
  let ready = false;
  const server = startHealthServer(() => ready, 0);
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(url + '/healthz')).status, 503);
  ready = true;
  const response = await fetch(url + '/healthz');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'OK\n');
  assert.equal((await fetch(url + '/', {method:'HEAD'})).status, 200);
  assert.equal((await fetch(url + '/other')).status, 404);
  assert.equal((await fetch(url + '/healthz', {method:'POST'})).status, 404);
});
