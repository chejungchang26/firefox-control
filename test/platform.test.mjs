// Per-OS logic, checked with a fake system so every platform is covered on any machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findFirefox, firefoxVersion, resolveHeadless, profileRoot, profileName, projectRoot } from '../server/firefox.mjs';
import { parseKeys, checkUrl } from '../server/browser.mjs';
import { releaseNotes } from '../scripts/release-notes.mjs';
import { maskUrl, parseSites, urlAllowed } from '../server/limits.mjs';

const fake = (platform, files, { env = {}, run = () => '', heads = {} } = {}) => ({
  platform, env, home: platform === 'win32' ? 'C:\\Users\\me' : '/home/me',
  exists: (p) => files.includes(p), readHead: (p) => heads[p] ?? '', realpath: (p) => p, run,
});

test('Windows: Program Files, per-user install and registry', () => {
  const env = { ProgramFiles: 'C:\\Program Files', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' };
  const std = 'C:\\Program Files\\Mozilla Firefox\\firefox.exe';
  assert.equal(findFirefox('', fake('win32', [std], { env })).command, std);
  const user = 'C:\\Users\\me\\AppData\\Local\\Mozilla Firefox\\firefox.exe';
  assert.equal(findFirefox('', fake('win32', [user], { env })).command, user);
  const custom = 'D:\\My Apps\\Firefox\\firefox.exe';
  const run = (cmd, args) => (args[1].startsWith('HKLM') ? `\r\nHKEY_LOCAL_MACHINE\\...\r\n    (Default)    REG_SZ    ${custom}\r\n\r\n` : '');
  assert.equal(findFirefox('', fake('win32', [custom], { env, run })).command, custom);
});

test('macOS: system and user Applications, and a configured .app bundle', () => {
  const sys = '/Applications/Firefox.app/Contents/MacOS/firefox';
  assert.equal(findFirefox('', fake('darwin', [sys])).command, sys);
  const user = '/home/me/Applications/Firefox.app/Contents/MacOS/firefox';
  assert.equal(findFirefox('', fake('darwin', [user])).command, user);
  assert.equal(findFirefox('/Applications/Firefox.app', fake('darwin', [sys])).command, sys);
});

test('Linux: package, snap wrapper and flatpak', () => {
  const env = { PATH: '/usr/local/bin:/usr/bin' };
  assert.equal(findFirefox('', fake('linux', ['/usr/bin/firefox'], { env })).kind, 'native');
  const heads = { '/usr/bin/firefox': '#!/bin/sh\nexec /snap/bin/firefox "$@"' };
  assert.equal(findFirefox('', fake('linux', ['/usr/bin/firefox'], { env, heads })).kind, 'snap');
  assert.equal(findFirefox('', fake('linux', ['/snap/bin/firefox'])).kind, 'snap');
  const flat = findFirefox('', fake('linux', [], { run: (c) => (c === 'flatpak' ? 'app/org.mozilla.firefox/x86_64/stable' : '') }));
  assert.deepEqual([flat.command, ...flat.args], ['flatpak', 'run', 'org.mozilla.firefox']);
  assert.match(profileRoot('snap', '/data', '/home/me'), /snap.firefox.common/);
  assert.equal(profileRoot('native', '/data'), '/data');
});

test('the installed version is known without starting Firefox', () => {
  const ini = '[App]\nVendor=Mozilla\nName=Firefox\nVersion=154.0\nBuildID=1';
  const version = (platform, command, heads, { kind = 'native', run } = {}) => firefoxVersion({ command, kind }, fake(platform, [], { heads, run }));
  assert.equal(version('win32', 'C:\\Firefox\\firefox.exe', { 'C:\\Firefox\\application.ini': ini }), '154.0');
  assert.equal(version('win32', 'C:\\Firefox\\firefox.exe', {}), null);
  assert.equal(version('darwin', '/Applications/Firefox.app/Contents/MacOS/firefox', { '/Applications/Firefox.app/Contents/Resources/application.ini': ini }), '154.0');
  assert.equal(version('linux', '/usr/bin/firefox', { '/snap/firefox/current/usr/lib/firefox/application.ini': ini }, { kind: 'snap' }), '154.0');
  assert.equal(version('linux', 'flatpak', {}, { kind: 'flatpak', run: () => '\n          ID: org.mozilla.firefox\n     Version: 154.0.1\n' }), '154.0.1');
  assert.equal(version('linux', '/usr/bin/firefox', {}, { run: (c, a) => (a[0] === '--version' ? 'Mozilla Firefox 154.0\n' : '') }), '154.0');
});

test('a missing Firefox gives install advice', () => {
  assert.throws(() => findFirefox('', fake('win32', [])), /www\.firefox\.com/);
  assert.throws(() => findFirefox('', fake('darwin', [])), /www\.firefox\.com/);
  assert.throws(() => findFirefox('/nope', fake('linux', [])), /configured path/);
});

test('headless only without a display on Linux', () => {
  assert.equal(resolveHeadless('auto', { platform: 'linux', env: {} }), true);
  assert.equal(resolveHeadless('auto', { platform: 'linux', env: { WAYLAND_DISPLAY: 'wayland-0' } }), false);
  assert.equal(resolveHeadless('auto', { platform: 'win32', env: {} }), false);
  assert.equal(resolveHeadless('true', { platform: 'darwin', env: {} }), true);
});

test('Mod is Command on macOS and Control elsewhere', () => {
  assert.deepEqual(parseKeys('Mod+a', 'darwin'), ['\uE03D', 'a']);
  assert.deepEqual(parseKeys('Mod+a', 'win32'), ['\uE009', 'a']);
  assert.throws(() => parseKeys('Bogus'), /Unknown key/);
});

test('URLs', () => {
  assert.equal(checkUrl('example.com'), 'https://example.com/');
  assert.equal(checkUrl('localhost:3000/a'), 'http://localhost:3000/a');
  assert.equal(checkUrl('example.com:8443'), 'https://example.com:8443/');
  assert.equal(checkUrl('file:///tmp/a.html'), 'file:///tmp/a.html');
  for (const bad of ['javascript:alert(1)', 'about:config', 'chrome://browser/content/']) assert.throws(() => checkUrl(bad), /Refusing/);
});

test('allowed sites: exact hosts, subdomains, ports and look-alikes', () => {
  const rules = parseSites('localhost:3000, Example.com *.example.org\n[::1] bücher.example');
  const ok = ['http://localhost:3000/a', 'ws://localhost:3000/', 'https://example.com/', 'http://example.com:81/', 'https://a.b.example.org/', 'http://[::1]:5/', 'https://xn--bcher-kva.example/', 'about:blank'];
  const no = ['http://localhost/', 'http://localhost:30000/', 'http://127.0.0.1:3000/', 'https://www.example.com/', 'https://example.org/', 'https://badexample.org/',
    'https://example.com.evil.test/', 'https://example.com@evil.test/', 'https://x:3000@localhost/', 'https://evil.test/?example.com', 'https://evil.test/localhost:3000/'];
  for (const u of ok) assert.ok(urlAllowed(rules, u), u);
  for (const u of no) assert.ok(!urlAllowed(rules, u), u);
  assert.ok(urlAllowed(parseSites(' , '), 'https://any.test/'));
  assert.ok(urlAllowed(parseSites('example.com:443'), 'https://example.com/'));
  for (const bad of ['https://example.com', 'example.com/path', '*', 'a.*.com', 'user@host', 'localhost:', 'localhost:abc']) assert.throws(() => parseSites(`localhost, ${bad}`), /not a valid allowed site/, bad);
});

test('secrets in addresses are hidden', () => {
  assert.equal(maskUrl('https://me:pw@x.test/cb?code=1&page=2&access_token=3&X-Amz-Signature=4#id_token=5'), 'https://***@x.test/cb?code=***&page=2&access_token=***&X-Amz-Signature=***');
  assert.equal(maskUrl('http://x.test/a@b?q=mail@y'), 'http://x.test/a@b?q=mail@y');
});

test('one profile per project; subfolders and Git worktrees share it', () => {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ffc-p-')));
  const dir = (...p) => (fs.mkdirSync(path.join(tmp, ...p), { recursive: true }), path.join(tmp, ...p));
  const app = dir('My App!');
  dir('My App!', '.git', 'worktrees', 'wt');
  assert.equal(projectRoot(dir('My App!', 'src', 'deep'), tmp), app);
  fs.writeFileSync(path.join(dir('wt'), '.git'), `gitdir: ${path.join(app, '.git', 'worktrees', 'wt')}\n`);
  assert.equal(projectRoot(path.join(tmp, 'wt'), tmp), app);
  fs.writeFileSync(path.join(dir('sub'), '.git'), 'gitdir: ../My App!/.git/modules/sub\n');
  assert.equal(projectRoot(path.join(tmp, 'sub'), tmp), path.join(tmp, 'sub'));
  assert.equal(projectRoot(dir('plain'), tmp), path.join(tmp, 'plain'));
  dir('.git'); // people who keep their settings in Git
  assert.equal(projectRoot(tmp, tmp), null);
  assert.equal(projectRoot(path.parse(tmp).root, tmp), null);
  assert.match(profileName(app), /^projects.My-App--[0-9a-f]{10}$/);
  assert.notEqual(profileName('/a/web'), profileName('/b/web'));
  assert.equal(profileName(null), 'profile');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('plugin.json does not map a variable to itself, which Claude Code leaves unexpanded', () => {
  const { mcpServers } = JSON.parse(fs.readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8'));
  for (const [name, value] of Object.entries(mcpServers.firefox.env)) assert.notEqual(value, `\${${name}}`);
});

test('every manifest names the same server and version, and the version has notes', () => {
  const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const pkg = JSON.parse(read('package.json'));
  const listing = JSON.parse(read('server.json'));
  assert.equal(listing.name, pkg.mcpName);
  assert.equal(listing.packages[0].identifier, pkg.name);
  assert.ok(listing.description.length <= 100);
  for (const v of [listing.version, listing.packages[0].version, JSON.parse(read('.claude-plugin/plugin.json')).version]) {
    assert.equal(v, pkg.version);
  }
  assert.ok(read('server/index.mjs').includes(`'${pkg.version}'`));
  assert.ok(releaseNotes(read('CHANGELOG.md'), pkg.version).length > 100, 'a release needs notes');
  assert.throws(() => releaseNotes(read('CHANGELOG.md'), '9.9.9'), /no notes/);
});
