// Drives a real Firefox through the MCP server, the way Claude Code does.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { launchFirefox } from '../server/firefox.mjs';
import { Bidi } from '../server/bidi.mjs';

const SERVER = fileURLToPath(new URL('../server/index.mjs', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ffc-'));

function connect() {
  const child = spawn(process.execPath, [SERVER], {
    env: { FIREFOX_CONTROL_HEADLESS: 'true', FIREFOX_CONTROL_DATA: path.join(tmp, 'data'), CLAUDE_PLUGIN_OPTION_PROFILE_DIR: '${user_config.profile_dir}', ...process.env },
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
  return { rpc, raw, call, fail, stop, child };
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
before(async () => {
  site = http.createServer((req, res) => {
    const pages = {
      '/': FORM,
      '/two': '<title>Two</title><h2>Second page</h2><a href="/">Back home</a><script>setTimeout(() => document.body.append("late text"), 700); console.error("boom"); fetch("/missing")</script>',
      '/frames': `<title>Frames</title><div style="height:1500px">tall</div><iframe src="http://localhost:${port}/inner" width="300" height="200"></iframe>`,
      '/inner': '<div style="height:400px">inner top</div><input aria-label="Inner field"><button onclick="this.textContent = \'pressed \' + document.querySelector(\'input\').value">Inner button</button>',
      '/leave': '<title>Leave</title><button>x</button><script>addEventListener("beforeunload", e => e.preventDefault())</script>',
      '/csp': '<title>CSP</title><p>strict</p>',
    };
    const body = pages[req.url];
    const headers = { 'content-type': 'text/html; charset=utf-8' };
    if (req.url === '/csp') headers['content-security-policy'] = "default-src 'none'";
    res.writeHead(body ? 200 : 404, headers).end(body ?? 'nope');
  });
  await new Promise((r) => site.listen(0, r));
  port = site.address().port;
  ff = connect();
});
after(async () => {
  await ff.stop();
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
  const file = path.join(tmp, 'up.txt');
  fs.writeFileSync(file, 'x');
  await ff.call('upload', { ref: refFor(s, 'File'), files: [file] });
  assert.match(await ff.call('evaluate', { expression: '() => out.textContent' }), /up\.txt/);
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

test('a second session gets its own profile, and restarting works', async () => {
  const other = connect();
  assert.match(await other.call('navigate', { url: base() }), /temporary profile[^]*Page: Form/);
  await other.stop();
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'data')), ['profile']);
  await ff.call('close');
  assert.match(await ff.call('status'), /Running: no/);
  assert.match(await ff.call('navigate', { url: base() }), /^Page: Form/);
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
