// Drives a real Firefox through the MCP server, the way Claude Code does.
import { Browser } from '../server/browser.mjs';
import { BidiError } from '../server/bidi.mjs';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { findFirefox, launchFirefox, profileRoot } from '../server/firefox.mjs';
import { Bidi } from '../server/bidi.mjs';

const SERVER = fileURLToPath(new URL('../server/index.mjs', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ffc-'));

const running = new Set();

function connect(env = {}, cwd = tmp) {
  const child = spawn(process.execPath, [SERVER], {
    env: { FIREFOX_CONTROL_HEADLESS: 'true', FIREFOX_CONTROL_DATA: path.join(tmp, 'data'), CLAUDE_PLUGIN_OPTION_PROFILE_DIR: '${user_config.profile_dir}', ...process.env, CLAUDE_PROJECT_DIR: '', ...env },
    cwd,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const waiting = new Map();
  let id = 0;
  createInterface({ input: child.stdout }).on('line', (l) => {
    const m = JSON.parse(l);
    waiting.get(m.id)?.(m);
  });
  const rpc = (method, params) => new Promise((r) => {
    waiting.set(++id, r);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  const raw = async (name, args = {}) => (await rpc('tools/call', { name: `firefox_${name}`, arguments: args })).result;
  const call = async (name, args) => {
    const r = await raw(name, args);
    assert.ok(!r.isError, `${name}: ${r.content[0].text}`);
    return r.content[0].text;
  };
  const fail = async (name, args) => {
    const r = await raw(name, args);
    assert.ok(r.isError, `${name} should fail, got: ${r.content[0].text}`);
    return r.content[0].text;
  };
  const stop = () => new Promise((r) => (child.on('close', r), child.stdin.end()));
  const session = { rpc, raw, call, fail, stop, child };
  running.add(session);
  child.on('close', () => running.delete(session));
  return session;
}

const FORM = `<!doctype html><title>Form</title><h1>Sign up</h1>
<form onsubmit="event.preventDefault(); out.textContent = JSON.stringify(Object.fromEntries(new FormData(this)))">
<label>Name <input name="name" value="old"></label><label>Bio <textarea name="bio"></textarea></label>
<label>Day <input type="date" name="day"></label><label>Secret <input type="password" name="pw" value="hunter2"></label>
<label>Color <select name="color"><option value="r">Red<option value="g">Green</select></label>
<label>File <input type="file" name="f" onchange="out.textContent = this.files[0].name"></label>
<label><input type="checkbox" name="ok"> Agree</label><button>Send</button></form>
<p id="out"></p><p style="display:none">HIDDEN TEXT</p>
<div id="host"></div><script>host.attachShadow({mode:'open'}).innerHTML = '<button onclick="document.title=\\'shadow hit\\'">In shadow</button>';</script>
<button onclick="out.textContent = 'got ' + confirm('Sure?')">Ask</button>
<button onclick="out.textContent = 'hi ' + prompt('Who?')">Prompt</button>
<a href="/two">Go to two</a> <a href="/two" target="_blank">New tab</a>
<div style="position:relative"><button>Under</button><div id="cover" style="position:absolute;inset:0;background:red">Cover</div></div>`;

let site, port, ff;
let styles = 0;
before(async () => {
  site = http.createServer((req, res) => {
    const pages = {
      '/': FORM,
      '/two': '<title>Two</title><h2>Second page</h2><a href="/">Back home</a><script>setTimeout(() => document.body.append("late text"), 700); console.error("boom"); fetch("/missing")</script>',
      '/frames': `<title>Frames</title><div style="height:1500px">tall</div><iframe src="http://localhost:${port}/inner" width="300" height="200"></iframe>`,
      '/inner': '<div style="height:400px">inner top</div><input aria-label="Inner field"><button onclick="this.textContent = \'pressed \' + document.querySelector(\'input\').value">Inner button</button>',
      '/leave': '<title>Leave</title><button>x</button><script>addEventListener("beforeunload", e => e.preventDefault())</script>',
      '/cached': '<title>Cached</title><link rel="stylesheet" href="/style.css"><p>x</p>',
      '/drag': DRAG,
      '/downloads': '<title>Downloads</title><a href="/file">Report</a> <a href="/broken">Broken</a> <a href="/slow">Slow</a> <a id="made" download="made.txt">Made here</a><script>made.href = URL.createObjectURL(new Blob(["x"]))</script>',
      '/csp': '<title>CSP</title><p>strict</p>',
    };
    const attach = (name, headers) => res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${name}"`, ...headers });
    if (req.url === '/file') return attach('../report.csv').end('a,b');
    if (req.url === '/broken') return attach('broken.zip', { 'content-length': 100 }).write('x', () => setTimeout(() => res.destroy(), 200));
    if (req.url === '/slow') return attach('slow.zip', { 'content-length': 2 }).write('x', () => setTimeout(() => res.end('y'), 4500));
    if (req.url === '/style.css') return res.writeHead(200, { 'content-type': 'text/css', 'cache-control': 'max-age=999' }).end(`body { color: rgb(0, 0, ${++styles}) }`);
    const body = pages[req.url.replace(/^(\/cached)\?.*/, '$1')];
    const headers = { 'content-type': 'text/html; charset=utf-8' };
    if (req.url === '/csp') headers['content-security-policy'] = "default-src 'none'";
    res.writeHead(body ? 200 : 404, headers).end(body ?? 'nope');
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  port = site.address().port;
  ff = connect();
});
after(async () => {
  await Promise.all([...running].map((s) => s.stop())); // also those of failed tests, which would keep Node running
  site.closeAllConnections();
  site.close();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
});

const base = () => `http://127.0.0.1:${port}`;
const refFor = (snap, label) => {
  const m = snap.match(new RegExp(`\\[(e\\d+)\\] [\\w-]+ "${label}`));
  assert.ok(m, `no ref for ${label} in:\n${snap}`);
  return m[1];
};

test('MCP handshake and tool list', async () => {
  const init = await ff.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  const { result } = await ff.rpc('tools/list');
  assert.ok(result.tools.length > 15);
  for (const t of result.tools) {
    assert.ok(t.title && t.annotations.title, `${t.name} needs a title`);
    assert.equal(typeof t.annotations.readOnlyHint, 'boolean', t.name);
    assert.equal(typeof t.annotations.destructiveHint, 'boolean', t.name);
    assert.ok(!(t.annotations.readOnlyHint && t.annotations.destructiveHint), t.name);
  }
  assert.equal((await ff.rpc('nope')).error.code, -32601);
  assert.match(await ff.fail('click', {}), /Missing parameter: ref/);
  assert.match(await ff.call('status'), /Running: no/);
});

test('fills and submits a form', async (t) => {
  assert.match(await ff.call('navigate', { url: base() }), /Page: Form/);
  // CI also runs with FIREFOX_CONTROL_HEADLESS=false: make sure that really opened a window.
  const headed = process.env.FIREFOX_CONTROL_HEADLESS === 'false';
  const status = await ff.call('status');
  t.diagnostic(status.split('\n').filter((l) => !/^(Profile|Firefox)/.test(l)).join(' | ')); // for the README's test matrix
  assert.equal(/Running: .*, headless/.test(status), !headed);
  const s = await ff.call('snapshot');
  assert.match(s, /# Sign up/);
  assert.doesNotMatch(s, /HIDDEN TEXT|hunter2/);
  await ff.call('type', { ref: refFor(s, 'Name'), text: 'Zoë 张三 👩‍💻' });
  await ff.call('type', { ref: refFor(s, 'Bio'), text: 'one\ntwo' });
  await ff.call('type', { ref: refFor(s, 'Bio'), text: '!', append: true });
  await ff.call('type', { ref: refFor(s, 'Day'), text: '2026-03-04' });
  assert.match(await ff.fail('type', { ref: refFor(s, 'Day'), text: '4 March' }), /YYYY-MM-DD/);
  await ff.call('type', { ref: refFor(s, 'Day'), text: '2026-03-04' });
  await ff.call('type', { ref: refFor(s, 'Secret'), text: '' });
  await ff.call('select', { ref: refFor(s, 'Color'), options: ['Green'] });
  await ff.call('click', { ref: refFor(s, 'Agree') });
  await ff.call('click', { ref: refFor(s, 'Send') });
  const out = JSON.parse(await ff.call('evaluate', { expression: 'out.textContent' }).then((t) => t.split('\n')[1]));
  assert.deepEqual({ ...out, f: 0 }, { name: 'Zoë 张三 👩‍💻', bio: 'one\r\ntwo!'.replace('\r', out.bio.includes('\r') ? '\r' : ''), day: '2026-03-04', pw: '', color: 'g', ok: 'on', f: 0 });
});

test('select-all shortcut, upload, shadow DOM and covered elements', async () => {
  const s = await ff.call('snapshot');
  const name = refFor(s, 'Name');
  await ff.call('press_key', { ref: name, key: 'Mod+a' });
  await ff.call('press_key', { key: 'Backspace' });
  assert.doesNotMatch(await ff.call('snapshot'), /Zoë.*value=/);
  assert.match(await ff.call('evaluate', { expression: 'document.querySelector("[name=name]").value.length' }), /\n0\n/);
  // The Snap and Flatpak checks set a folder that Firefox cannot read itself.
  const file = path.join(fs.mkdtempSync(path.join(process.env.FFC_TEST_UPLOADS ?? tmp, 'up-')), 'up.txt');
  fs.writeFileSync(file, 'file text');
  await ff.call('upload', { ref: refFor(s, 'File'), files: [file] });
  assert.match(await ff.call('evaluate', { expression: '() => out.textContent' }), /up\.txt/);
  assert.match(await ff.call('evaluate', { expression: '() => document.querySelector("[name=f]").files[0].text()' }), /file text/);
  assert.match(await ff.call('click', { ref: refFor(s, 'In shadow') }), /shadow hit/);
  assert.match(await ff.fail('click', { ref: refFor(s, 'Under') }), /covered by <div id="cover">/);
});

test('dialogs do not hang the session', async () => {
  const s = await ff.call('snapshot');
  assert.match(await ff.call('click', { ref: refFor(s, 'Ask') }), /confirm dialog is open: "Sure\?"/);
  assert.match(await ff.fail('snapshot'), /dialog is open/);
  await ff.call('dialog', { accept: false });
  assert.match(await ff.call('snapshot'), /got false/);
  await ff.call('click', { ref: refFor(s, 'Prompt') });
  await ff.call('dialog', { accept: true, text: 'Bob' });
  assert.match(await ff.call('snapshot'), /hi Bob/);
  assert.match(await ff.fail('dialog', { accept: true }), /No dialog/);
  await ff.call('navigate', { url: `${base()}/leave` });
  await ff.call('click', { ref: refFor(await ff.call('snapshot'), 'x') });
  assert.match(await ff.call('navigate', { url: base() }), /Page: Form/);
});

test('link navigation, stale refs, history, waiting and console', async () => {
  const s = await ff.call('snapshot');
  const link = refFor(s, 'Go to two');
  assert.match(await ff.call('click', { ref: link }), /Page: Two/);
  assert.match(await ff.fail('click', { ref: link }), /no longer on the page/);
  assert.match(await ff.fail('click', { ref: 'e99999' }), /Unknown element/);
  await ff.call('wait', { text: 'late text' });
  assert.match(await ff.fail('wait', { text: 'never', timeout: 1 }), /did not appear/);
  const log = await ff.call('console', { level: 'error' });
  assert.match(log, /boom/);
  assert.match(log, /missing -> 404/);
  const start = Date.now();
  assert.match(await ff.call('navigate', { action: 'back' }), /Page: Form\nURL: \S+$/);
  assert.match(await ff.call('navigate', { action: 'forward' }), /Page: Two\nURL: \S+$/);
  assert.ok(Date.now() - start < 5000, 'going back to a cached page must not wait for a timeout');
  assert.match(await ff.call('navigate', { action: 'reload' }), /Page: Two/);
  assert.match(await ff.fail('navigate', { url: 'http://127.0.0.1:1/' }), /NS_ERROR|refused|error/i);
});

test('tabs', async () => {
  await ff.call('navigate', { url: base() });
  const s = await ff.call('snapshot');
  assert.match(await ff.call('click', { ref: refFor(s, 'New tab') }), /1 new tab opened/);
  assert.match(await ff.call('tabs', { action: 'select', index: 1 }), /\* 1: .*\/two/);
  assert.match(await ff.call('snapshot'), /Second page/);
  assert.match(await ff.call('tabs', { action: 'close', index: 1 }), /^\* 0: /);
  assert.match(await ff.call('tabs', { action: 'close', index: 0 }), /about:blank/);
  assert.match(await ff.call('tabs', { action: 'new', url: base() }), /\* 1: /);
});

test('cross-origin iframe below the fold', async () => {
  await ff.call('navigate', { url: `${base()}/frames` });
  const s = await ff.call('snapshot');
  assert.match(s, /--- iframe http:\/\/localhost/);
  await ff.call('type', { ref: refFor(s, 'Inner field'), text: 'abc' });
  await ff.call('click', { ref: refFor(s, 'Inner button') });
  assert.match(await ff.call('snapshot'), /pressed abc/);
});

test('screenshots, viewport, scrolling and strict CSP', async () => {
  await ff.call('resize', { width: 400, height: 500 });
  assert.match(await ff.call('resize', { width: 390 }), /390x500/);
  assert.match(await ff.call('resize', { height: 600 }), /390x600/);
  const status = await ff.call('status');
  const [, installed] = status.match(/^Installed version: (\d[\d.]*)/m);
  assert.match(status, new RegExp(`^Running: Firefox ${installed.replaceAll('.', '\\.')}`, 'm'));
  await ff.call('resize', { width: 400, height: 500 });
  assert.match(await ff.call('evaluate', { expression: '[innerWidth, innerHeight]' }), /400,\s+500/);
  const file = path.join(tmp, 'shots', 'a.png');
  const shot = await ff.raw('screenshot', { save_path: file });
  assert.equal(shot.content[0].type, 'image');
  assert.equal(fs.readFileSync(file).toString('base64'), shot.content[0].data);
  const full = await ff.raw('screenshot', { full_page: true });
  assert.ok(Buffer.from(full.content[0].data, 'base64').readUInt32BE(20) > 1500);
  await ff.call('scroll', { direction: 'up', amount: 9999 });
  assert.match(await ff.call('scroll', { amount: 300 }), /Position: 300/);
  await ff.call('resize');
  await ff.call('navigate', { url: `${base()}/csp` });
  assert.match(await ff.call('evaluate', { expression: '1 + 1' }), /\n2\n/);
  assert.match(await ff.fail('evaluate', { expression: '(() => { throw new Error("oops") })()' }), /oops/);
});

test('a second session in the same project gets a temporary profile, and restarting works', async () => {
  const other = connect();
  assert.match(await other.call('navigate', { url: base() }), /temporary profile[^]*Page: Form/);
  const [, profile] = (await other.call('status')).match(/^Profile: (.*[\\/]temp-\w+)/m);
  assert.ok(fs.existsSync(profile));
  await other.stop();
  assert.ok(!fs.existsSync(profile)); // the temporary one is gone
  await ff.call('close');
  assert.match(await ff.call('status'), /Running: no/);
  assert.match(await ff.call('navigate', { url: base() }), /^Page: Form/);
});

test('two projects run at once, each with its own remembered sign-in', async () => {
  const dirs = ['shop', 'blog'].map((n) => path.join(tmp, n));
  for (const d of dirs) fs.mkdirSync(path.join(d, '.git'), { recursive: true });
  const cookie = (s) => s.call('evaluate', { expression: 'document.cookie' });
  const visit = async (dir, check) => {
    const s = connect({}, dir);
    assert.match(await s.call('navigate', { url: base() }), /^Page: Form/); // no temporary profile
    assert.match(await s.call('status'), new RegExp(`Profile: .*${path.basename(dir)}-[0-9a-f]{10}`));
    await check(s);
    return s;
  };
  const open = await Promise.all(dirs.map((d) => visit(d, (s) => s.call('evaluate', { expression: `document.cookie = "user=${path.basename(d)}; max-age=999"` }))));
  await Promise.all(open.map(async (s, i) => assert.match(await cookie(s), new RegExp(`user=${path.basename(dirs[i])}\\n`))));
  await Promise.all(open.map((s) => s.stop()));
  const again = await visit(dirs[0], async (s) => assert.match(await cookie(s), /user=shop\n/));
  await again.stop();
});

test('allowed sites: nothing else is contacted', async (t) => {
  const hits = [];
  const other = http.createServer((req, res) => (hits.push(req.url), res.writeHead(200, { 'access-control-allow-origin': '*' }).end('x')));
  other.on('connection', () => hits.push('connection'));
  t.after(() => [other, host].forEach((x) => (x.closeAllConnections(), x.close())));
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  const bad = `http://localhost:${other.address().port}`;
  const host = http.createServer((req, res) => {
    if (req.url === '/redirect') return res.writeHead(302, { location: `${bad}/redirect` }).end();
    if (req.url.endsWith('.js')) {
      const fetchIt = `fetch('${bad}${req.url}', { mode: 'no-cors' }).catch(() => {})`;
      return res.writeHead(200, { 'content-type': 'text/javascript' }).end(req.url === '/service.js' ? `oninstall = (e) => e.waitUntil(${fetchIt})` : fetchIt);
    }
    res.writeHead(200, { 'content-type': 'text/html' }).end(`<title>Home</title><a href="${bad}/link">Leave</a><a href="${bad}/tab" target="_blank">Tab</a><img src="${bad}/img"><iframe src="${bad}/frame"></iframe>
      <script>fetch('${bad}/fetch').catch(() => {}); navigator.sendBeacon('${bad}/beacon', 'x'); new WebSocket('${bad.replace('http', 'ws')}/ws');
      new Worker('/worker.js'); new SharedWorker('/shared.js'); navigator.serviceWorker.register('/service.js').then(() => navigator.serviceWorker.ready).then(() => document.title = 'Ready')</script>`);
  });
  await new Promise((r) => host.listen(0, '127.0.0.1', r));
  const good = `http://localhost:${host.address().port}`;
  const dir = path.join(tmp, 'limited');
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true });

  const s = connect({ FIREFOX_CONTROL_SITES: `localhost:${host.address().port}, *.example.com` }, dir);
  const name = /not on the list of allowed sites\. .*FIREFOX_CONTROL_SITES/;
  assert.match(await s.call('navigate', { url: good }), /Page: (Home|Ready)\n/);
  await s.call('evaluate', { expression: 'navigator.serviceWorker.ready.then(() => new Promise((r) => setTimeout(r, 1000)))' });
  assert.match(await s.call('network', { status: 'failed' }), /GET failed http:\/\/localhost:\d+\/img \(not on the list/);
  assert.match(await s.fail('navigate', { url: `${bad}/direct` }), name);
  assert.match(await s.fail('tabs', { action: 'new', url: 'http://example.com.evil.test/' }), name);
  assert.match(await s.fail('navigate', { url: 'file:///tmp/x' }), /Local files/);
  assert.match(await s.fail('navigate', { url: `${good}/redirect` }), name);
  await s.call('navigate', { url: good });
  const snap = await s.call('snapshot');
  assert.match(await s.call('click', { ref: refFor(snap, 'Tab') }), /new tab opened/);
  assert.match(await s.call('click', { ref: refFor(snap, 'Leave') }), name);
  await s.call('close');
  assert.match(await s.fail('launch', { connect_port: 9222 }), /Cannot attach/);
  await s.stop();
  assert.deepEqual(hits, []);

  const free = connect({}, dir); // the same profile without the list
  assert.match(await free.call('navigate', { url: `${bad}/free` }), /URL: .*\/free$/);
  await free.stop();
  assert.ok(hits.includes('/free'));
  const wrong = connect({ FIREFOX_CONTROL_SITES: 'https://example.com/' });
  assert.match(await wrong.fail('navigate', { url: good }), /not a valid allowed site/);
  await wrong.stop();
});

test('read-only mode offers and accepts only tools that look', async () => {
  const s = connect({ FIREFOX_CONTROL_READ_ONLY: 'true', CLAUDE_PLUGIN_OPTION_READ_ONLY: 'false' });
  const names = async (c) => (await c.rpc('tools/list')).result.tools.map((t) => t.name.replace('firefox_', ''));
  const look = ['status', 'launch', 'close', 'navigate', 'snapshot', 'screenshot', 'scroll', 'wait', 'tabs', 'dialog', 'console', 'network', 'resize'];
  assert.deepEqual((await names(s)).sort(), look.sort());
  for (const n of await names(ff)) if (!look.includes(n)) assert.match(await s.fail(n), /Read-only mode is on/, n);
  await s.call('navigate', { url: base() });
  assert.match(await s.call('snapshot'), /Sign up/);
  assert.equal((await s.raw('screenshot')).content[0].type, 'image');
  assert.match(await s.fail('screenshot', { save_path: path.join(tmp, 'no.png') }), /cannot be saved/);
  assert.match(await s.fail('dialog', { accept: true }), /only be dismissed/);
  await s.stop();
});

test('network requests and loading without the cache', async () => {
  await ff.call('navigate', { url: `${base()}/cached?token=abc&page=2` });
  const color = () => ff.call('evaluate', { expression: 'getComputedStyle(document.body).color' });
  assert.match(await color(), /rgb\(0, 0, 1\)/);
  const list = await ff.call('network', { url: '/cached' });
  assert.match(list, /GET 200 \S+\/cached\?token=\*\*\*&page=2 \(text\/html, \d+ B, \d+ ms\)/);
  await ff.call('navigate', { url: `${base()}/cached` });
  assert.match(await color(), /rgb\(0, 0, 1\)/); // the server already has a newer file
  assert.match(await ff.call('navigate', { action: 'reload', no_cache: true }), /Page: Cached/);
  const fresh = (await color()).match(/rgb\(0, 0, (\d+)\)/)[1];
  assert.ok(+fresh > 1);
  await ff.call('navigate', { url: `${base()}/cached` });
  assert.match(await color(), new RegExp(`rgb\\(0, 0, ${fresh}\\)`)); // cached again
  assert.match(await ff.fail('navigate', { action: 'back', no_cache: true }), /not with back/);
  await ff.call('navigate', { url: `${base()}/gone` });
  assert.match(await ff.call('network', { status: '4xx' }), /GET 404 \S+\/gone/);
  assert.match(await ff.call('network', { status: 'failed', limit: 1 }), /older requests not shown/);
  assert.match(await ff.call('network', { url: 'no such address' }), /No matching/);
  assert.match(await ff.fail('network', { status: 'bad' }), /404, 5xx or failed/);
});

const DRAG = `<title>Drag</title><style>.b{position:absolute;width:90px;height:60px}</style>
<div class="b" id="card" draggable="true" tabindex="0" role="button" aria-label="Card" style="left:20px;top:20px">Card</div>
<div class="b" tabindex="0" role="button" aria-label="Zone" id="zone" style="left:300px;top:20px">Zone</div>
<div class="b" tabindex="0" role="button" aria-label="Wall" style="left:500px;top:20px">Wall</div>
<div class="b" tabindex="0" role="button" aria-label="Late" id="late" style="left:20px;top:120px">Late</div>
<div class="b" tabindex="0" role="button" aria-label="Box" id="box" style="left:20px;top:220px">Box</div>
<div class="b" tabindex="0" role="button" aria-label="Stuck" id="stuck" draggable="true" style="left:20px;top:320px">Stuck</div>
<div class="b" draggable="true" id="plain" style="left:20px;top:420px">Plain <small>card</small></div>
<div class="b" id="column" style="left:300px;top:420px"></div>
<div class="b" tabindex="0" role="button" aria-label="Far" style="left:20px;top:5000px">Far</div>
<script>window.seen = [];
  for (const t of ['dragstart', 'drop', 'dragend', 'click']) addEventListener(t, (e) => seen.push(t + ':' + (e.target.id || e.target.textContent)));
  column.addEventListener('dragover', (e) => e.preventDefault());
  for (const el of [card, late, plain]) el.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', el.id));
  late.addEventListener('pointerdown', () => { late.draggable = true; }); // as SortableJS does
  stuck.addEventListener('dragstart', (e) => e.preventDefault());
  zone.addEventListener('dragover', (e) => e.preventDefault());
  zone.addEventListener('drop', (e) => { e.preventDefault(); seen.push('data:' + e.dataTransfer.getData('text/plain')); });
  let held; box.onpointerdown = (e) => { held = true; box.setPointerCapture(e.pointerId); };
  box.onpointermove = (e) => { if (held) { box.style.left = e.clientX - 45 + 'px'; box.style.top = e.clientY - 30 + 'px'; } };
  box.onpointerup = () => { held = false; };
</script>`;

test('drag and drop, with HTML events and with the mouse', async () => {
  await ff.call('resize', { width: 900, height: 700 });
  await ff.call('navigate', { url: `${base()}/drag` });
  const s = await ff.call('snapshot');
  const seen = async () => (await ff.call('evaluate', { expression: 'seen.splice(0).join()' })).split('\n')[1];
  assert.match(await ff.call('drag', { ref: refFor(s, 'Card'), to: refFor(s, 'Zone') }), /Dragged e\d+ to e\d+/);
  assert.equal(await seen(), 'dragstart:card,data:card,drop:zone,dragend:card'); // and no click
  await ff.call('drag', { ref: refFor(s, 'Late'), to: refFor(s, 'Zone') });
  assert.equal(await seen(), 'dragstart:late,data:late,drop:zone,dragend:late');
  assert.match(await ff.fail('drag', { ref: refFor(s, 'Card'), to: refFor(s, 'Wall') }), /does not accept/);
  assert.equal(await seen(), 'dragstart:card,dragend:card');
  assert.match(await ff.fail('drag', { ref: refFor(s, 'Stuck'), to: refFor(s, 'Zone') }), /did not let/);
  assert.match(s, /\[e\d+\] draggable "Plain card"\n/);
  await ff.call('drag', { ref: refFor(s, 'Plain card'), to: '#column' }); // an empty column has no ref
  assert.equal(await seen(), 'dragstart:stuck,dragstart:plain,drop:column,dragend:plain');
  await ff.call('drag', { ref: '#plain', to: '#column' });
  assert.equal(await seen(), 'dragstart:plain,drop:column,dragend:plain');
  assert.match(await ff.fail('drag', { ref: '#plain', to: '#nothing' }), /No element matches #nothing/);
  await ff.call('drag', { ref: refFor(s, 'Box'), to: refFor(s, 'Wall'), by_y: 100 });
  const where = () => ff.call('evaluate', { expression: 'box.style.left + " " + box.style.top' });
  assert.match(await where(), /500px 120px/);
  await ff.call('drag', { ref: refFor(s, 'Box'), by_x: -200 });
  assert.match(await where(), /300px 120px/);
  await seen();
  await ff.call('click', { ref: refFor(s, 'Card') }); // clicks work again
  assert.equal(await seen(), 'click:card');
  assert.match(await ff.fail('drag', { ref: refFor(s, 'Card'), to: refFor(s, 'Far') }), /do not fit/);
  assert.match(await ff.fail('drag', { ref: refFor(s, 'Card') }), /Pass to/);
  await ff.call('resize');
});

test('downloads are reported, and never overwrite or leave the folder', async (t) => {
  // Snap and Flatpak builds have their own /tmp, so their files would not show up there.
  const { kind } = findFirefox(process.env.FIREFOX_CONTROL_PATH);
  let parent = tmp;
  if (['snap', 'flatpak'].includes(kind) && tmp.startsWith('/tmp/')) {
    fs.mkdirSync(profileRoot(kind), { recursive: true });
    parent = fs.mkdtempSync(path.join(profileRoot(kind), 'test-'));
    t.after(() => fs.rmSync(parent, { recursive: true, force: true, maxRetries: 5 }));
  }
  const folder = path.join(parent, 'my downloads');
  const s = connect({ FIREFOX_CONTROL_DOWNLOADS: folder }, path.join(tmp));
  await s.call('launch', { headless: process.env.FIREFOX_CONTROL_HEADLESS !== 'false' });
  await s.call('navigate', { url: `${base()}/downloads` });
  const snap = await s.call('snapshot');
  const get = (name) => s.call('click', { ref: refFor(snap, name) });
  // The plugin only waits a moment for a download, and a busy machine can need longer.
  const ended = async (session, action) => {
    const text = await action;
    return text.includes('Download started') ? session.call('wait', { download: true }) : text;
  };
  assert.match(await ended(s, get('Report')), /Page: Downloads\n[^]*Download finished: "_report\.csv", saved as .*my downloads.*report\.csv/);
  assert.match(await ended(s, get('Report')), /Download finished: "_report\(1\)\.csv"/);
  assert.match(await ended(s, get('Made here')), /Download finished: "made\.txt"/);
  assert.match(await ended(s, get('Broken')), /Download failed: "broken\.zip"/);
  assert.match(await get('Slow'), /Download started: "slow\.zip"/);
  assert.match(await s.fail('wait', { download: true, timeout: 1 }), /did not finish/);
  assert.match(await s.call('wait', { download: true }), /Download finished: "slow\.zip"/);
  assert.doesNotMatch(await s.call('snapshot'), /Download finished/); // told once
  assert.match(await ended(s, s.call('navigate', { url: `${base()}/file` })), /Page: Downloads\n[^]*Download finished: "_report\(2\)\.csv"/);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['_report(1).csv', '_report(2).csv', '_report.csv', 'made.txt', 'slow.zip']);
  assert.equal(fs.readFileSync(path.join(folder, '_report.csv'), 'utf8'), 'a,b');
  assert.ok(!fs.existsSync(path.join(parent, 'report.csv')));
  await s.stop();

  const look = connect({ FIREFOX_CONTROL_READ_ONLY: 'true', FIREFOX_CONTROL_DOWNLOADS: folder });
  await look.call('navigate', { url: base() });
  assert.match(await ended(look, look.call('navigate', { url: `${base()}/file` })), /Download failed: "_report.*\(read-only mode is on\)/);
  await look.stop();
  assert.equal(fs.readdirSync(folder).length, 5);
  const wrong = connect({ FIREFOX_CONTROL_DOWNLOADS: 'relative' });
  assert.match(await wrong.fail('navigate', { url: base() }), /absolute path/);
  await wrong.stop();
});

test('a start that fails closes Firefox', async (t) => {
  const send = t.mock.method(Bidi.prototype, 'send');
  const connects = t.mock.method(Bidi, 'connect');
  const dir = path.join(tmp, 'failed');
  fs.mkdirSync(dir);
  const b = new Browser({ executable: process.env.FIREFOX_CONTROL_PATH, headless: process.env.FIREFOX_CONTROL_HEADLESS ?? 'auto', dataDir: dir, project: dir, downloads: 'relative' });
  await assert.rejects(b.start(), /absolute path/);
  assert.ok(send.mock.calls.some((c) => c.arguments[0] === 'browser.close')); // asked to quit, not only stopped by force
  await assert.rejects(Bidi.connect(connects.mock.calls[0].arguments[0], 3000), /connect/);
});

test('starts again when Firefox cannot open a tab', async () => {
  const send = Bidi.prototype.send;
  const sessions = new Set();
  let broken = 1;
  let early = 3;
  let dead;
  Bidi.prototype.send = async function (method, ...rest) {
    if (this === dead && method === 'browsingContext.getTree') return { contexts: [{ context: null, url: 'about:blank' }] };
    if (this === dead && method.startsWith('browsingContext.')) throw new BidiError('no such frame', 'BrowsingContext does no longer exist');
    if (method === 'browsingContext.create') {
      sessions.add(this);
      if (sessions.size <= broken) throw new BidiError('no such frame', 'BrowsingContext does no longer exist');
    }
    const r = await send.call(this, method, ...rest);
    // A tab that is not ready yet has no id.
    return method === 'browsingContext.getTree' && early-- > 0 ? { contexts: [{ context: null, url: 'about:blank' }] } : r;
  };
  const dir = path.join(tmp, 'early');
  fs.mkdirSync(dir);
  const b = new Browser({ executable: process.env.FIREFOX_CONTROL_PATH, headless: process.env.FIREFOX_CONTROL_HEADLESS ?? 'auto', dataDir: dir, project: dir });
  try {
    await b.start();
    assert.ok(sessions.size >= 2);
    assert.ok(b.tabs.has(b.active));
    assert.match(await b.withRepair(() => b.navigate({ url: base() }), true), /^Page: Form/);
    // All tabs stop working later.
    dead = b.bidi;
    assert.match(await b.withRepair(() => b.navigate({ url: base() }), true), /^All tabs of Firefox stopped working[^]*\nPage: Form/);
    assert.notEqual(b.bidi, dead);
    await b.close();
    broken = Infinity; // it does not try forever
    sessions.clear();
    await assert.rejects(b.start(), /no longer exist/);
    assert.equal(sessions.size, 3);
    assert.equal(b.bidi, null);
  } finally {
    Bidi.prototype.send = send;
    await b.close();
  }
});

test('a tab that Firefox has lost is replaced', async () => {
  const dir = path.join(tmp, 'lost');
  fs.mkdirSync(dir);
  const b = new Browser({ executable: process.env.FIREFOX_CONTROL_PATH, headless: process.env.FIREFOX_CONTROL_HEADLESS ?? 'auto', dataDir: dir, project: dir });
  await b.start();
  try {
    const send = b.bidi.send.bind(b.bidi);
    let failures = 0;
    const lose = (tab, times) => {
      failures = times;
      b.bidi.send = (method, params, timeout) => {
        // Scripts still run in a lost tab.
        const hit = ['browsingContext.navigate', 'browsingContext.setViewport', 'browsingContext.print'].includes(method) && params.context === tab && failures-- > 0;
        return hit ? Promise.reject(new BidiError('no such frame', 'BrowsingContext does no longer exist')) : send(method, params, timeout);
      };
    };
    const open = () => b.withRepair(() => b.navigate({ url: base() }), true);
    const first = b.active;
    lose(first, 2); // only for a moment
    assert.match(await open(), /^Page: Form/);
    assert.equal(b.active, first);
    lose(first, Infinity);
    await assert.rejects(b.withRepair(() => b.pdf({ save_path: path.join(tmp, 'lost.pdf') }), false), /Open it again with firefox_navigate/);
    assert.match(await open(), /^Page: Form/);
    const second = b.active;
    assert.notEqual(second, first);
    lose(second, Infinity);
    assert.match(await b.withRepair(() => b.resize({ width: 400, height: 300 }), true), /400x300/);
    assert.notEqual(b.active, second);
    assert.equal(b.tabs.size, 1);
    assert.equal((await b.listTabs()).length, 1);
    // Firefox removes the tab while it opens a page. A page in another tab must stay.
    const remove = () => {
      const gone = b.active;
      let done = false;
      b.bidi.send = async (method, params, timeout) => {
        if (done || method !== 'browsingContext.navigate' || params.context !== gone) return send(method, params, timeout);
        done = true;
        await send('browsingContext.close', { context: gone });
        throw new BidiError('no such frame', 'BrowsingContext does no longer exist');
      };
      return gone;
    };
    b.bidi.send = send;
    await b.navigate({ url: `${base()}/gone` });
    const kept = b.active;
    await b.tabsAction({ action: 'new' });
    const removed = remove();
    assert.match(await open(), /^Page: Form/);
    assert.ok(![kept, removed].includes(b.active));
    const url = async (id) => (await b.listTabs()).find((c) => c.context === id)?.url;
    assert.match(await url(kept), /\/gone$/);
    b.bidi.send = send;
    await b.tabsAction({ action: 'new' });
    const blank = b.active;
    await b.tabsAction({ action: 'new' });
    remove();
    assert.match(await open(), /^Page: Form/);
    assert.equal(b.active, blank); // an empty tab is used again
    assert.match(await url(kept), /\/gone$/);
  } finally {
    await b.close();
  }
});

test('saves a page as PDF', async () => {
  await ff.call('navigate', { url: base() });
  const file = path.join(tmp, 'pdf', 'page.pdf');
  assert.match(await ff.call('pdf', { save_path: file }), /PDF \(A4, \d+ KB\) to /);
  const first = fs.readFileSync(file);
  assert.equal(first.subarray(0, 5).toString(), '%PDF-');
  assert.match(await ff.fail('pdf', { save_path: file }), /already exists/);
  assert.deepEqual(fs.readFileSync(file), first);
  assert.match(await ff.call('pdf', { save_path: file, paper: 'Letter', landscape: true, background: true, overwrite: true }), /Letter, landscape/);
  assert.notDeepEqual(fs.readFileSync(file), first);
  assert.match(await ff.fail('pdf', { save_path: path.join(tmp, 'page.txt') }), /ends in \.pdf/);
  assert.match(await ff.fail('pdf', { save_path: 'page.pdf' }), /absolute path/);
});

test('attaches to a running Firefox and leaves it open', async () => {
  const proc = await launchFirefox({ executable: process.env.FIREFOX_CONTROL_PATH, headless: true, dataDir: path.join(tmp, 'mine') });
  const port = +new URL(proc.url).port;
  for (let i = 0; i < 2; i++) {
    const other = connect();
    assert.match(await other.call('launch', { connect_port: port }), /Connected to Firefox/);
    assert.match(await other.call('navigate', { url: base() }), /Page: Form/);
    // Firefox accepts one client at a time.
    const third = connect();
    assert.match(await third.fail('launch', { connect_port: port }), /session/i);
    await third.stop();
    if (i) assert.match(await other.call('close'), /still running/);
    await other.stop();
  }
  const bidi = await Bidi.connect(`${proc.url}/session`);
  const { capabilities } = await bidi.send('session.new', { capabilities: {} });
  await bidi.send('browser.close');
  await proc.stop(capabilities['moz:processID']);
});
