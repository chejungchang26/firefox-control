// Everything that differs between operating systems: finding, starting and stopping Firefox.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { sitePrefs } from './limits.mjs';

const FLATPAK_ID = 'org.mozilla.firefox';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Does not keep Node running once whatever it races against is done.
const idle = (ms) => new Promise((r) => setTimeout(r, ms).unref());

const realSystem = () => ({
  platform: process.platform,
  env: process.env,
  home: os.homedir(),
  exists: (p) => fs.existsSync(p),
  readHead: (p) => {
    try {
      const fd = fs.openSync(p, 'r');
      const buf = Buffer.alloc(2048);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      return buf.toString('latin1', 0, n);
    } catch {
      return '';
    }
  },
  realpath: (p) => {
    try { return fs.realpathSync(p); } catch { return p; }
  },
  run: (cmd, args) => {
    try {
      return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, windowsHide: true });
    } catch {
      return '';
    }
  },
});

/** Find Firefox. Returns { command, args, kind }, where kind is native, snap or flatpak. */
export function findFirefox(explicit, sys = realSystem()) {
  const { platform, env, home, exists } = sys;
  const p = platform === 'win32' ? path.win32 : path.posix;
  if (explicit) {
    // Accept the .app bundle on macOS, since that is what people see in Finder.
    const exe = platform === 'darwin' && /\.app\/?$/.test(explicit) ? p.join(explicit, 'Contents/MacOS/firefox') : explicit;
    if (!exists(exe)) throw new Error(`Firefox was not found at the configured path: ${exe}`);
    return describe(exe, sys);
  }

  const candidates = [];
  if (platform === 'win32') {
    for (const root of [env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)'], env.LOCALAPPDATA]) {
      if (!root) continue;
      for (const dir of ['Mozilla Firefox', 'Firefox Developer Edition', 'Firefox Nightly']) candidates.push(p.join(root, dir, 'firefox.exe'));
    }
  } else if (platform === 'darwin') {
    for (const app of ['Firefox', 'Firefox Developer Edition', 'Firefox Nightly']) {
      for (const root of ['/Applications', p.join(home, 'Applications')]) candidates.push(p.join(root, `${app}.app/Contents/MacOS/firefox`));
    }
  }
  const pathVar = env.PATH ?? env.Path ?? '';
  const names = platform === 'win32' ? ['firefox.exe'] : ['firefox', 'firefox-esr', 'firefox-developer-edition', 'firefox-nightly'];
  for (const name of names) {
    for (const dir of pathVar.split(p.delimiter)) if (dir) candidates.push(p.join(dir, name));
  }
  if (platform === 'linux') candidates.push('/usr/lib/firefox/firefox', '/opt/firefox/firefox', '/snap/bin/firefox');

  const hit = candidates.find(exists);
  if (hit) return describe(hit, sys);

  if (platform === 'win32') {
    // Covers custom install folders.
    for (const hive of ['HKCU', 'HKLM']) {
      const out = sys.run('reg', ['query', `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\firefox.exe`, '/ve']);
      const exe = out.match(/REG_SZ\s+(.+?)\s*$/m)?.[1]?.replace(/^"|"$/g, '');
      if (exe && exists(exe)) return describe(exe, sys);
    }
  }
  if (platform === 'linux' && sys.run('flatpak', ['info', '--show-ref', FLATPAK_ID]).trim()) {
    return { command: 'flatpak', args: ['run', FLATPAK_ID], kind: 'flatpak' };
  }

  throw new Error(`Firefox was not found on this computer. Get it from www.firefox.com, or set the plugin's "Firefox path" option.`);
}

function describe(exe, sys) {
  if (sys.platform === 'linux') {
    // On Ubuntu /usr/bin/firefox is a shell script that starts the snap.
    const head = sys.readHead(exe);
    if (exe.startsWith('/snap/') || sys.realpath(exe) === '/usr/bin/snap' || (head.startsWith('#!') && head.includes('/snap/bin/firefox'))) {
      return { command: exe, args: [], kind: 'snap' };
    }
    if (head.startsWith('#!') && head.includes(FLATPAK_ID)) return { command: exe, args: [], kind: 'flatpak' };
  }
  return { command: exe, args: [], kind: 'native' };
}

/** The version of an installed Firefox, without starting it, or null. */
export function firefoxVersion({ command, kind }, sys = realSystem()) {
  if (kind === 'flatpak') return sys.run('flatpak', ['info', FLATPAK_ID]).match(/^\s*Version:\s*(\S+)/m)?.[1] ?? null;
  const p = sys.platform === 'win32' ? path.win32 : path.posix;
  const dir = p.dirname(sys.realpath(command) ?? command);
  const folders = kind === 'snap' ? ['/snap/firefox/current/usr/lib/firefox'] : [dir, p.join(dir, '../Resources')];
  for (const f of folders) {
    const version = sys.readHead(p.join(f, 'application.ini')).match(/^Version=(\S+)/m)?.[1];
    if (version) return version;
  }
  // A start script says nothing about the folder. Windows prints no version.
  return sys.platform === 'win32' ? null : sys.run(command, ['--version']).match(/Firefox (\S+)/)?.[1] ?? null;
}

/** Sandboxed builds can only reach their own folders, so the profile has to live there. */
export function profileRoot(kind, dataDir, home = os.homedir()) {
  if (kind === 'snap') return path.join(home, 'snap/firefox/common/claude-firefox-control');
  if (kind === 'flatpak') return path.join(home, `.var/app/${FLATPAK_ID}/claude-firefox-control`);
  return dataDir || path.join(home, '.claude-firefox-control');
}

/** The project folder: the top of the Git repository, or the folder itself. Worktrees count as their main repository. */
export function projectRoot(dir, home = os.homedir()) {
  const real = (p) => {
    try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
  };
  const start = real(dir);
  for (let d = start; ; d = path.dirname(d)) {
    const git = path.join(d, '.git');
    const stat = d === real(home) ? undefined : fs.statSync(git, { throwIfNoEntry: false });
    if (stat?.isFile()) {
      const gitDir = fs.readFileSync(git, 'utf8').match(/^gitdir: (.+?)\s*$/m)?.[1];
      const main = gitDir && path.resolve(d, gitDir).match(/^(.+)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/)?.[1];
      return main ? real(main) : d;
    }
    if (stat) return d;
    if (d === path.dirname(d)) break;
  }
  // Not a project: the tool was started from the home folder or the root of a disk.
  return start === real(home) || start === path.dirname(start) ? null : start;
}

/** Where a project's profile lives, below profileRoot(). */
export function profileName(project) {
  if (!project) return 'profile';
  const name = path.basename(project).replace(/[^\w.-]+/g, '-').slice(0, 30);
  return path.join('projects', `${name}-${createHash('sha256').update(project).digest('hex').slice(0, 10)}`);
}

/** Where downloads go. Snap and Flatpak builds can only write to their own folders. */
export function downloadFolder({ downloads, dataDir }, kind) {
  const folder = downloads ? downloads.replace(/^~(?=[\\/])/, os.homedir()) : path.join(profileRoot(kind, dataDir), 'downloads');
  if (!path.isAbsolute(folder)) throw new Error(`The download folder must be an absolute path: ${downloads}`);
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}

export function resolveHeadless(setting, sys = { platform: process.platform, env: process.env }) {
  if (setting === true || setting === 'true') return true;
  if (setting === false || setting === 'false') return false;
  return sys.platform === 'linux' && !sys.env.DISPLAY && !sys.env.WAYLAND_DISPLAY;
}

const PREFS = {
  'browser.shell.checkDefaultBrowser': false,
  'browser.aboutwelcome.enabled': false,
  'browser.startup.homepage_override.mstone': 'ignore',
  'browser.startup.page': 0,
  'browser.sessionstore.resume_from_crash': false,
};

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

const portOpen = (port) =>
  new Promise((resolve) => {
    const s = net.connect({ port, host: '127.0.0.1' });
    const done = (v) => (s.destroy(), resolve(v));
    s.setTimeout(1000, () => done(false));
    s.on('connect', () => done(true)).on('error', () => done(false));
  });

const readJson = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
};

/** A profile can be open in one Firefox at a time; another Claude session may hold it. */
async function claimProfile(dir) {
  const lock = path.join(dir, 'claude-firefox-control.lock');
  const owner = readJson(lock);
  const bootedAt = Date.now() - os.uptime() * 1000;
  if (owner && owner.pid !== process.pid && owner.at > bootedAt && alive(owner.pid)) return null;
  const server = readJson(path.join(dir, 'WebDriverBiDiServer.json'));
  if (server?.ws_port && (await portOpen(server.ws_port))) return null;
  try {
    fs.rmSync(lock, { force: true });
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: Date.now() }), { flag: 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST') return null;
    throw e;
  }
  return lock;
}

/** Firefox copies user.js into prefs.js, so take the site list out again when it is switched off. */
function forgetSites(dir) {
  const file = path.join(dir, 'prefs.js');
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (!text.includes('siteAllowed')) return;
  const ours = Object.keys(sitePrefs([])).map((k) => `user_pref("${k}",`);
  fs.writeFileSync(file, text.split('\n').filter((l) => !ours.some((o) => l.startsWith(o))).join('\n'));
}

export async function launchFirefox({ executable, headless, profile, dataDir, project, sites, timeout = 60_000 }) {
  const found = findFirefox(executable);
  const root = profileRoot(found.kind, dataDir);
  const notes = [];
  let dir = profile || path.join(root, profileName(project));
  let temporary = false;
  if (profile && sites) throw new Error('The "Allowed sites" list needs the plugin\'s own profile. Clear the "Profile folder" option, or the list.');
  if (profile && !fs.existsSync(profile)) throw new Error(`The profile folder does not exist: ${profile}`);
  fs.mkdirSync(dir, { recursive: true });
  let lock = await claimProfile(dir);
  if (!lock) {
    if (profile) throw new Error(`The profile ${profile} is already in use by another Firefox or Claude session.`);
    dir = fs.mkdtempSync(path.join(root, 'temp-'));
    temporary = true;
    notes.push('The profile of this project is in use by another session, so this one uses a temporary profile (no saved logins).');
  }
  if (!profile) {
    if (!sites) forgetSites(dir);
    fs.writeFileSync(path.join(dir, 'user.js'), Object.entries({ ...PREFS, ...(sites && sitePrefs(sites)) }).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});\n`).join(''));
  }
  // Snap and Flatpak builds cannot read most folders, so files to upload are copied here until Firefox closes.
  const uploads = path.join(dir, 'claude-firefox-control-uploads');
  fs.rmSync(uploads, { recursive: true, force: true });
  const portFile = path.join(dir, 'WebDriverBiDiServer.json');
  fs.rmSync(portFile, { force: true });

  const args = [...found.args, '--no-remote', '--profile', dir, '--remote-debugging-port', '0'];
  if (headless) args.push('--headless');
  // On Windows firefox.exe is a launcher that would otherwise exit at once.
  if (process.platform === 'win32') args.push('--wait-for-browser');
  if (process.platform === 'darwin') args.push('--foreground');
  args.push('about:blank');

  const child = spawn(found.command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let log = '';
  let url;
  let failure;
  child.stderr.on('data', (d) => {
    if (url) return; // keep draining, stop collecting
    log = (log + d).slice(-4000);
    url = log.match(/WebDriver BiDi listening on (ws:\/\/[^\s]+)/)?.[1];
  });
  child.on('error', (e) => (failure = e.message));
  const exited = new Promise((r) => child.on('close', (code) => (r(), (failure ??= `it exited with code ${code}`))));

  const cleanup = () => {
    try {
      fs.rmSync(uploads, { recursive: true, force: true });
      if (lock) fs.rmSync(lock, { force: true });
      if (temporary) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch { /* a leftover temp folder is harmless */ }
  };

  const deadline = Date.now() + timeout;
  while (!url && !failure && Date.now() < deadline) {
    const info = readJson(portFile);
    if (info?.ws_port) url = `ws://${info.ws_host}:${info.ws_port}`;
    else await sleep(50);
  }
  if (!url) {
    child.kill();
    cleanup();
    throw new Error(`Firefox did not start: ${failure ?? `no response within ${timeout / 1000}s`}.\n${log.trim()}`.trim());
  }

  return {
    url,
    command: found.command,
    kind: found.kind,
    profile: dir,
    uploads: found.kind === 'native' ? null : uploads,
    notes,
    /** Wait for a graceful exit, then force it. */
    async stop(pid) {
      const graceful = await Promise.race([exited.then(() => true), idle(8000).then(() => false)]);
      if (!graceful) {
        // A Flatpak has its own process numbers, so the one Firefox reports could be another program here.
        for (const target of [found.kind === 'flatpak' ? null : pid, child.pid]) {
          try { if (target) process.kill(target, 'SIGKILL'); } catch { /* already gone */ }
        }
        await Promise.race([exited, idle(3000)]);
      }
      cleanup();
    },
  };
}
