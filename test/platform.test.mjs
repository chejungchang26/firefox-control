// Per-OS logic, checked with a fake system so every platform is covered on any machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findFirefox, resolveHeadless, profileRoot } from '../server/firefox.mjs';
import { parseKeys, checkUrl } from '../server/browser.mjs';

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

test('plugin.json does not map a variable to itself, which Claude Code leaves unexpanded', () => {
  const { mcpServers } = JSON.parse(fs.readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8'));
  for (const [name, value] of Object.entries(mcpServers.firefox.env)) assert.notEqual(value, `\${${name}}`);
});

test('every manifest names the same server and version', () => {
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
});
