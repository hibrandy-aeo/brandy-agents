import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { apiServer, buildRequest, readOptions } from '../src/api.js';
import { kindsOf } from '../src/rules.js';
import { handle } from '../src/server.js';

const options = (extra = []) => readOptions(['--name', 'Shop', '--base', 'https://api.shop.co/v3/', ...extra]);

test('the key goes where the API wants it', () => {
  assert.equal(buildRequest(options(), 'k1', 'GET', '/x').init.headers.authorization, 'Bearer k1');
  assert.equal(buildRequest(options(['--auth', 'header X-Api-Key: {key}']), 'k1', 'GET', 'x').init.headers['x-api-key'], 'k1');
  assert.equal(buildRequest(options(['--auth', 'header Authorization: Basic {key64}']), 'a:b', 'GET', 'x').init.headers.authorization, 'Basic YTpi');
  assert.equal(String(buildRequest(options(['--auth', 'query key={key}']), 'k1', 'GET', '/x', { limit: 2 }).url), 'https://api.shop.co/v3/x?limit=2&key=k1');
});

test('requests stay under the base address', () => {
  assert.equal(String(buildRequest(options(), '', 'GET', '//evil.co/a').url), 'https://api.shop.co/v3/evil.co/a');
  assert.throws(() => buildRequest(options(), '', 'GET', 'https://evil.co/a'));
  assert.throws(() => buildRequest(options(), '', 'GET', '../v1/admin'));
});

test('changes count as send, delete or publish', () => {
  assert.deepEqual(kindsOf('shop__read_data', { path: '/messages' }), []);
  assert.deepEqual(kindsOf('shop__change_data', { method: 'POST', path: '/mail/send' }), ['send']);
  assert.deepEqual(kindsOf('shop__change_data', { method: 'POST', path: '/messages' }), ['send']);
  assert.deepEqual(kindsOf('shop__change_data', { method: 'DELETE', path: '/messages/1' }), ['delete']);
  assert.deepEqual(kindsOf('shop__change_data', { method: 'POST', path: '/products' }), ['publish']);
});

test('a full round trip', async () => {
  const web = createServer((req, res) => {
    res.statusCode = req.headers.authorization === 'Bearer good' ? 200 : 401;
    res.end(JSON.stringify({ url: req.url, echo: req.headers.authorization }));
  }).listen(0);
  await new Promise((resolve) => web.once('listening', resolve));
  const base = `http://127.0.0.1:${web.address().port}/v1`;
  const ask = (key) =>
    handle({ id: 1, method: 'tools/call', params: { name: 'read_data', arguments: { path: '/a', query: { b: 1 } } } }, apiServer(readOptions(['--name', 'T', '--base', base]), key));
  const good = await ask('good');
  assert.match(good.result.content[0].text, /\/v1\/a\?b=1/);
  assert.doesNotMatch(good.result.content[0].text, /good/);
  assert.equal((await ask('bad')).result.isError, true);
  web.close();
});
