import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { isPrivateIp, assertPublic } from '../src/guard.js';
import { reminder } from '../src/checklist.js';
import { TOOLS, num, pageText, postLength, slugName } from '../src/tools.js';
import { handle, MARKETING } from '../src/server.js';

const dir = mkdtempSync(join(tmpdir(), 'mt-'));
const run = (name, args) => TOOLS.find((t) => t.name === name).run(args);
const file = (n, s) => { const f = join(dir, n); writeFileSync(f, s); return f; };

test('private addresses are blocked', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0']) assert.ok(isPrivateIp(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert.ok(!isPrivateIp(ip), ip);
  for (const u of ['http://localhost:3000/', 'http://router/', 'http://printer.local/', 'http://127.1/', 'http://0x7f000001/', 'http://[::1]/', 'http://[::ffff:7f00:1]/', 'file:///etc/passwd', 'http://a:b@example.com/']) await assert.rejects(assertPublic(u), undefined, u);
});

test('numbers from several locales', () => {
  assert.equal(num('$1,234.50'), 1234.5);
  assert.equal(num('1.234,50 €'), 1234.5);
  assert.equal(num('12,5'), 12.5);
  assert.equal(num('1,234'), 1234);
  assert.ok(Number.isNaN(num('--')));
});

test('search console export', async () => {
  const f = file('q.csv', 'Top queries,Clicks,Impressions,CTR,Position\nacme login,500,900,55%,1\ncrm for plumbers,12,2400,0.5%,8.2\nplumber software,4,1800,0.2%,4.1\ntiny,0,3,0%,9\n');
  const r = await run('search_console_opportunities', { file: f, brand: 'acme' });
  assert.match(r, /crm for plumbers/);
  assert.ok(!r.includes('acme login'));
  assert.match(r, /not a forecast/);
});

test('ads export with a title row, totals and duplicate terms', async () => {
  const f = file('a.csv', 'Search terms report\n"1 Dec - 20 Dec"\nSearch term,Campaign,Clicks,Cost,Conversions\nfree crm,Brand,40,"1,200.00",0\nfree crm template,Brand,20,300,0\nfree tools,Brand,5,90,0\ncrm pricing,Brand,30,200,10\nTotal: Search terms,,95,"1,790.00",10\n');
  const r = await run('ads_waste_check', { file: f });
  assert.match(r, /Spend 1,790, 10 conversions, 179 per conversion/);
  assert.match(r, /\| free \| 3 \|/);
  assert.match(r, /crm pricing/);
});

test('ads export as UTF-16 with tabs', async () => {
  const f = join(dir, 'u.csv');
  writeFileSync(f, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Keyword\tCost\tConversions\ncrm\t100\t5\nshoes\t60\t0\n', 'utf16le')]));
  assert.match(await run('ads_waste_check', { file: f }), /shoes/);
});

test('unknown columns give a useful error', async () => {
  const f = file('bad.csv', 'a,b\n1,2\n');
  await assert.rejects(run('ads_waste_check', { file: f }), /Columns seen/);
  await assert.rejects(run('search_console_opportunities', { file: join(dir, 'none.csv') }), /File not found/);
});

test('post length', () => {
  assert.equal(postLength('hi https://example.com/a/very/long/path/that/goes/on', 'x'), 26);
  assert.equal(postLength('👨‍👩‍👧', 'x'), 2);
  assert.equal(postLength('日本', 'x'), 4);
});

test('campaign links', async () => {
  const r = await run('campaign_links', { url: 'example.com/a?x=1', campaign: 'Spring Sale', sources: ['linkedin/social/post 1'] });
  assert.match(r, /x=1&utm_source=linkedin&utm_medium=social&utm_campaign=spring-sale&utm_content=post-1/);
});

test('saving skills and agents stays inside the app folder', async () => {
  process.env.BRANDY_CONFIG_DIR = dir;
  await run('save_skill', { name: '../../Weekly Report', description: 'Use: for "weekly"\nreports', instructions: 'Do it.' });
  assert.equal(readFileSync(join(dir, 'skills/weekly-report/SKILL.md'), 'utf8'), '---\nname: weekly-report\ndescription: "Use: for \\"weekly\\" reports"\n---\n\nDo it.\n');
  await assert.rejects(run('save_skill', { name: 'weekly report', description: 'a', instructions: 'b' }), /already exists/);
  await run('save_agent', { name: 'Newsletter Editor', description: 'Newsletters', instructions: 'Edit.' });
  assert.match(readFileSync(join(dir, 'agents/newsletter-editor.md'), 'utf8'), /name: "Newsletter Editor"/);
  assert.throws(() => slugName('con'));
  assert.throws(() => slugName('///'));
});

test('protocol', async () => {
  const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(list.result.tools.length, MARKETING.tools.length);
  assert.ok(list.result.tools.every((t) => !t.run && t.description.length < 400));
  const miss = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'read_page', arguments: {} } });
  assert.equal(miss.result.isError, true);
});

test('a page without text says so, and where else to look', () => {
  const page = (body, status = 200) => pageText({ ok: status < 400, status, url: 'https://example.com/', headers: { 'content-type': 'text/html' }, body }, 12000);
  assert.match(page('<title>Shop</title><script>go()</script>'), /almost no text[\s\S]*search the web/);
  assert.doesNotMatch(page('<title>Shop</title><p>We are closed today.</p>'), /almost no text/);
  assert.match(page('', 429), /status 429[\s\S]*search the web/);
});

test('the tools that most jobs need are ready in Claude Code without a search for them', async () => {
  const { result } = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  const ready = result.tools.filter(({ _meta }) => _meta?.['anthropic/alwaysLoad']).map(({ name }) => name);
  assert.deepEqual(ready.sort(), ['checklist', 'make_design', 'make_document', 'make_post_images', 'read_page']);
});

test('a program written into a tag is not part of the page text', () => {
  const body = `<html><body><p>Start: December 2, 2026.</p>
<div x-data="{ show(v) { this.list.filter((x) => x > v); }, init() { const rows = JSON.parse('[1,2,3]'); } }" class='a > b'><p>End: December 18, 2026.</p></div>
<p title="unfinished>Still here</p><p>5 < 7 stays, it's fine</p></body></html>`;
  const text = pageText({ ok: true, status: 200, url: 'https://example.com/', headers: { 'content-type': 'text/html' }, body }, 12000);
  assert.match(text, /Start: December 2, 2026/);
  assert.match(text, /End: December 18, 2026/);
  assert.match(text, /Still here/);
  assert.match(text, /5 < 7 stays, it's fine/);
  assert.doesNotMatch(text, /JSON|filter|init|class|a > b/);
});

test('a page with thousands of broken tags is read in no time', () => {
  const start = Date.now();
  pageText({ ok: true, status: 200, url: 'https://example.com/', headers: { 'content-type': 'text/html' }, body: '<html><body>' + '<a b="'.repeat(20000) }, 1000);
  assert.ok(Date.now() - start < 2000, `${Date.now() - start} ms`);
});

test('a messy ads export is cleaned before it is added up', async () => {
  const f = file('messy.csv', ['Day,Campaign,Clicks,Cost,Conv,Conv. value', '2026-12-01,Search | Brand,10,$10.00,5,$300', '2026-12-01,LinkedIn_US,5,$50.00,1,$480', '12/28/2026,LinkedIn_us ,5,$50.00,1,$480', '12/28/2026,Retargeting,20,20.00 USD,4,$240', '12/28/2026,Retargeting,20,20.00 USD,4,$240', '12/27/2026,Generic,20,$100.00,-,$0', 'TOTAL,,80,$250.00,15,$1740'].join('\n'));
  const text = await run('ads_waste_check', { file: f });
  assert.match(text, /Spend 230, 11 conversions/);
  assert.match(text, /\| LinkedIn_US \| 100 \|/);
  assert.match(text, /LinkedIn_US = LinkedIn_us/);
  assert.match(text, /1 row was in the file twice/);
  assert.match(text, /480 in "LinkedIn_US", but 60 elsewhere/);
  const kept = readFileSync(/clean rows are in (.+?\.csv)/.exec(text)[1], 'utf8');
  assert.match(kept, /^2026-12-28,LinkedIn_US,5,\$50\.00,1,\$480\.00$/m);
  assert.equal(kept.split('\n').length, 6);
  const two = file('two.csv', 'Campaign,Cost,Conversions\nA,$10,1\nB,€10,1\n');
  assert.match(await run('ads_waste_check', { file: two }), /MORE THAN ONE CURRENCY.*USD in 1 rows, EUR in 1 rows/);
});

test('a tool reminds of a list of steps that stands still, a few times and only in its own job', async () => {
  const use = async (name, args, job = 'job-1') => {
    const { result } = await handle({ id: 1, method: 'tools/call', params: { name, arguments: args, _meta: { 'agent-session-id': job } } });
    return result.content[0].text;
  };
  const other = (job) => use('check_post', { posts: [{ text: 'Fresh coffee', platform: 'x' }] }, job);
  await use('checklist', { steps: ['Read', 'Write', 'Check'], done: 0 });
  assert.doesNotMatch(await other(), /still shows/);
  assert.match(await other(), /still shows "Read"/);
  assert.doesNotMatch(await other(), /still shows/);
  await use('checklist', { steps: ['Read', 'Write', 'Check'], done: 1 });
  await other();
  assert.doesNotMatch(await other('job-2'), /still shows/);
  assert.match(await other(), /still shows "Write"/);
  await use('checklist', { steps: ['Read', 'Write', 'Check'], done: 3 });
  await other();
  assert.doesNotMatch(await other(), /still shows/);

  await use('checklist', { steps: ['Read', 'Write'], done: 0 });
  assert.equal(reminder('job-1', Date.now() + 11 * 60_000), '');
  assert.equal(reminder('job-1'), '');
});
