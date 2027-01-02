# firefox-control

A Claude Code plugin that lets Claude control Firefox on Windows, macOS and Linux: open pages, read them, click, fill in forms, take screenshots, and check console errors and network requests.

**[Watch the video and set it up](https://manykettles.github.io/firefox-control/)** · **[中文影片與安裝步驟](https://manykettles.github.io/firefox-control/zh-TW/)**

[![Claude clicks a Checkout button that does nothing, finds the wrong address in the console, fixes it, and checks it again in Firefox](https://raw.githubusercontent.com/manykettles/firefox-control/gh-pages/media/demo.gif)](https://manykettles.github.io/firefox-control/)

It talks to Firefox over WebDriver BiDi, the automation protocol built into Firefox. There is nothing else to install: no geckodriver, no npm packages, no browser extension.

This is an independent project. It is not made, endorsed or supported by Mozilla or Anthropic. Firefox is a trademark of the Mozilla Foundation.

## Requirements

- Firefox 153 or newer (tested with 162 and ESR 153; older versions may work)
- Node.js 22 or newer, available as `node` on your PATH
- Claude Code, or another tool from the [test matrix](#test-matrix) (experimental)

## Install

In Claude Code:

```
/plugin marketplace add manykettles/firefox-control
/plugin install firefox-control@firefox-control-marketplace
```

When it asks where to install, choose **Install for you (user scope)**. If the plugin is not active right away, run `/reload-plugins`.

To update later, run this in a terminal, then restart Claude Code. `claude plugin list` shows the version you have.

```
claude plugin update firefox-control@firefox-control-marketplace
```

To try a local copy for one session without installing:

```
claude --plugin-dir /path/to/firefox-control
```

### Other tools (experimental)

The plugin also installs in GitHub Copilot CLI and Grok Build without changes. See the [test matrix](#test-matrix) for what has been checked, and please [report](https://github.com/manykettles/firefox-control/issues/new/choose) what works and what does not.

GitHub Copilot CLI:

```
copilot plugin marketplace add manykettles/firefox-control
copilot plugin install firefox-control@firefox-control-marketplace
```

Grok Build (`--trust` skips its confirmation prompt, so look at the code first):

```
grok plugin install https://github.com/manykettles/firefox-control --trust
```

VS Code: run **Chat: Install Plugin from Source** from the Command Palette and enter `https://github.com/manykettles/firefox-control`.

Any other tool that can start local MCP servers: use the [npm package](https://www.npmjs.com/package/firefox-control). It is listed in the [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.manykettles/firefox-control) as `io.github.manykettles/firefox-control`. Many tools accept this form, though the file and the top-level name differ:

```json
{
  "mcpServers": {
    "firefox": { "command": "npx", "args": ["-y", "firefox-control"] }
  }
}
```

Tools that run only in a browser or on a phone, such as grok.com, cannot start a program on your computer, so the plugin does not work there.

The options below belong to Claude Code. Elsewhere, set the environment variables `FIREFOX_CONTROL_PATH`, `FIREFOX_CONTROL_HEADLESS`, `FIREFOX_CONTROL_PROFILE`, `FIREFOX_CONTROL_DOWNLOADS`, `FIREFOX_CONTROL_SITES` and `FIREFOX_CONTROL_READ_ONLY` instead.

## Use

Ask in plain words ("open localhost:3000 in Firefox and check that the login form works"), or run `/firefox-control:firefox <task>`.

### Examples

- **Test a web app:** "Open localhost:3000 in Firefox, sign up with a made-up user, and check that the welcome message appears. Tell me about any console errors."
- **Check a layout:** "Take screenshots of example.com at 390 and 1280 pixels wide, and tell me what breaks on the narrow one."
- **Find a bug:** "Open localhost:5173/cart in Firefox, click Checkout, and find out why nothing happens. Look at the console and at failed requests."
- **Read a page:** "Open https://www.iana.org/help/example-domains in Firefox and summarize it."

| Tools | Purpose |
| --- | --- |
| `firefox_navigate`, `firefox_tabs` | Open pages, go back or forward, manage tabs |
| `firefox_snapshot`, `firefox_screenshot`, `firefox_pdf` | Read the page as text, take a picture, or save it as PDF |
| `firefox_click`, `firefox_hover`, `firefox_drag`, `firefox_type`, `firefox_press_key`, `firefox_select`, `firefox_upload`, `firefox_scroll` | Act on the page |
| `firefox_wait`, `firefox_dialog` | Wait for content or downloads, answer alerts |
| `firefox_console`, `firefox_network`, `firefox_evaluate`, `firefox_resize` | Debug and test |
| `firefox_status`, `firefox_launch`, `firefox_close` | Manage Firefox itself |

## Which tool should I use?

Other good tools let an AI use Firefox. This one is the smallest and does the least. Checked against their documentation on 2026-12-29:

| | firefox-control | [Playwright MCP](https://github.com/microsoft/playwright-mcp) | [Mozilla's Firefox MCP](https://github.com/mozilla/firefox-mcp) |
| --- | --- | --- | --- |
| Firefox it uses | The one you installed | [Its own patched build](https://playwright.dev/docs/browsers#firefox), a separate download | The one you installed |
| Other browsers | No | Chrome, Edge, WebKit | Firefox for Android |
| Direct npm dependencies | None | 2 | 5, including geckodriver and Selenium |
| Network requests | Yes, without headers and bodies | Yes | Yes |
| Debugger and profiler | No | Tracing | Yes |
| Maintained by | One person and an AI | Microsoft | Mozilla |

- **Choose Playwright MCP** to test in several browsers.
- **Choose Mozilla's Firefox MCP** for full Firefox developer tools.
- **Choose firefox-control** for everyday page checks in your own Firefox, with nothing else to install and code short enough to read before you trust it.

Something out of date? [Tell us](https://github.com/manykettles/firefox-control/issues/new/choose).

## Differences between systems

| System | Where Firefox is found |
| --- | --- |
| Windows | Program Files, per-user installs, PATH, then the registry |
| macOS | `/Applications` and `~/Applications`, then PATH |
| Linux | PATH and common folders, including snap; then Flatpak |

Snap and Flatpak builds can only reach some folders, so their profile and downloads are kept in their own folder. A file to upload can be anywhere: the plugin copies it there, and deletes the copy when Firefox closes. On Linux without a display, Firefox runs headless.

## Options

Claude Code asks for these when you enable the plugin. All are optional.

| Option | Default | Meaning |
| --- | --- | --- |
| Firefox path | detected | The executable, or the `.app` on macOS |
| Headless mode | `auto` | `true`, `false`, or `auto` |
| Profile folder | one per project | Firefox profile to use |
| Download folder | the plugin's own | Where downloads are saved, as a full path. `firefox_status` shows it. Choose a folder in your project if Claude should also read the files |
| Allowed sites | no limit | Sites Firefox may contact, such as `localhost, *.example.com` |
| Read-only mode | `false` | `true` lets Claude open and read pages, but not click, type, run JavaScript or save files |

Restart your tool after changing an option.

### Allowed sites

Write host names, separated by commas or spaces:

| Entry | Allows |
| --- | --- |
| `localhost` | `localhost` on any port, but not `127.0.0.1` |
| `localhost:3000` | Only that port |
| `example.com` | That host, but not `www.example.com` |
| `*.example.com` | Every subdomain, but not `example.com` itself |

Firefox then refuses every connection to other hosts: links, redirects, new tabs, images, scripts, fonts, workers and WebSockets. If a page looks broken, ask Claude for the failed network requests and add the hosts it needs, such as a font service or your sign-in provider.

While the list is on, local files, WebRTC, the "Profile folder" option and attaching to a running Firefox are not available, and allowed sites are reached directly, not through your system's proxy. If a company policy overrules the list, Firefox does not start.

What it does not protect against:

- An allowed site can still pass on what it receives, and Claude can still act on it.
- It limits this Firefox only. Claude's other tools, such as a shell, can still reach the network.

### Read-only mode

Opening a page can still change something on a badly built site, for example through a "delete" link. Use the list of allowed sites as well when that matters.

## Your logins

By default the plugin uses its own Firefox profiles, so Claude cannot see your everyday logins, history or cookies. Sites you sign in to in that window stay signed in for next time.

Each project has its own profile, so you can test several projects at once, each in its own window with its own sign-ins. A project is the Git repository you work in, or the folder if there is none. Git worktrees share the profile of their main repository. When your tool is started from your home folder, a shared profile is used.

**Coming from 0.1?** Sign in once more in each project. To keep using your old profile everywhere, set "Profile folder" to the `profile` folder that version 0.1 used; then only one session can run at a time.

To delete old profiles, ask Claude to run `firefox_status` while Firefox is open. It shows the profile folder. Close Firefox, then delete that folder, or the others next to it in `projects` for projects you no longer need. A profile usually takes some tens of megabytes.

You can point "Profile folder" at your everyday profile, but Claude can then act on every site you are signed in to, and Firefox must be closed first.

To let Claude attach to a Firefox you started yourself, run it with `--remote-debugging-port 9222` and ask Claude to connect to port 9222. Any program on your computer can control Firefox through that port while it is open.

## Privacy

- The plugin has no server, no account, and no telemetry. Its author receives nothing.
- It runs on your computer and talks to Firefox over a local connection.
- What it reads from a page (text, screenshots, console messages, script results) goes to the AI tool you use it with, such as Claude Code, and is handled under that tool's own privacy terms.
- The websites you open see a normal visit from Firefox. Firefox itself may contact Mozilla, as it always does.
- Cookies, logins and history are kept in the plugin's own Firefox profile on your computer. `firefox_status` shows the folder while Firefox is running. To erase them, close Firefox and delete that folder.
- Screenshots and PDFs are written to disk only when a path is given. Downloads are saved in the plugin's own folder, or the one you choose, and stay there until you delete them.

## Troubleshooting

First ask Claude to "run firefox_status". It shows your system, the Firefox that was found, and whether it is running.

| Problem | What to do |
| --- | --- |
| "Firefox was not found" | Install Firefox, or set the "Firefox path" option |
| "This plugin needs Node.js 22 or newer", or the server does not start | Check `node --version`, then install a newer Node.js and restart your tool |
| "Firefox did not start" | Close Firefox windows that use the same profile, then try again |
| "uses a temporary profile" | Another session is using Firefox in the same project. Close it to get your saved logins back |
| "not on the list of allowed sites" | Add the host to the "Allowed sites" option, if you trust it |
| No window appears | Set "Headless mode" to `false`. Linux without a display has no window |
| "covered by" when clicking | A banner or pop-up is in the way. Ask Claude to close it |
| "dialog is open" | Ask Claude to accept or dismiss it |

Still stuck? [Open an issue](https://github.com/manykettles/firefox-control/issues/new/choose).

## Test matrix

For version 0.3.5-beta.1. ✅ tested and passed, 🟡 partly tested, ⬜ not tested.

**Systems.** The full suite of 32 tests, which drives a real Firefox:

| System | Firefox | With a window | Headless |
| --- | --- | --- | --- |
| Windows Server 2025 (x64) | 162 | ✅ | ✅ |
| macOS 26.7 (arm64) | 162 | ✅ | ✅ |
| Ubuntu 26.04 (x64) | 162 | ✅ | ✅ |
| Ubuntu 24.04 (x64) | ESR 153 | ⬜ | ✅ |
| Ubuntu 26.04 (x64), Snap Firefox | 162 | ✅ | ✅ |
| Ubuntu 26.04 (x64), Flatpak Firefox | 162 | ✅ | ✅ |

**Tools:**

| Tool | Installs from GitHub | Finds the tools | Used in a real conversation |
| --- | --- | --- | --- |
| Claude Code 2.1.358 | ✅ | ✅ | 🟡 Linux only, also on a desktop with Snap Firefox 154 |
| GitHub Copilot CLI 1.0.129 | ✅ | 🟡 server is listed, not started | ⬜ |
| Grok Build 1.0.122 | ✅ | ✅ | ⬜ |
| VS Code with Copilot | ⬜ | ⬜ | ⬜ |

The tools were checked on Linux, Copilot CLI and Grok Build with version 0.1.0-beta.4. Tried a combination that is not covered? [Tell us](https://github.com/manykettles/firefox-control/issues/new/choose).

## Safety

- **Web pages can try to mislead Claude.** Text on a page may be written to look like instructions. The plugin marks page content as untrusted and tells Claude not to follow it, but no such protection is complete. Take care on sites where you are signed in, and read what Claude is about to do before you approve it.
- **Actions are real.** Claude can click "Buy", "Send" or "Delete" like you can. Prefer a local or test site, and set ["Allowed sites"](#allowed-sites) or ["Read-only mode"](#read-only-mode) when Claude does not need more.
- **`firefox_evaluate` runs JavaScript in the page**, and `firefox_upload` gives a local file to the page. Approve these one by one unless you trust the site.

To report a security problem, see [SECURITY.md](SECURITY.md).

## Known limits

This is a beta.

- Support for tools other than Claude Code is experimental.
- Snap and Flatpak builds of Firefox can only save downloads in some folders. Leave "Download folder" empty to use one that works.
- On Linux, a Snap Firefox can stay open without a window if the plugin crashes or loses its connection. Seen in the Claude desktop app, where AppArmor does not let the plugin stop it by force. To close it, first end your other sessions that use the plugin. Then find its number with `pgrep -af claude-firefox-control` in a normal terminal, and run `kill` with that number. See the [fix plan](ROADMAP.md#known-issues-and-fix-plan).
- Browser extensions and Firefox's own settings pages are not supported.
- Firefox does not finish an HTML drag that is started by automation, so the plugin sends the drop events to the page itself. A page that checks for a real mouse may ignore them.
- Only one client can be connected to a Firefox at a time.
- A second session in the same project at the same time gets a temporary profile without saved logins.
- Loading without the cache does not skip a service worker that serves its own copies.
- Remote and cloud sessions need Firefox installed on that machine, and cannot open `localhost` on yours.

## Tests

```
node --test
```

The end-to-end tests start a real headless Firefox. Set `FIREFOX_CONTROL_PATH` if it is not found automatically. The GitHub Actions workflow runs them on all three systems, with and without a window.

## Feedback

Report problems and ideas in [GitHub Issues](https://github.com/manykettles/firefox-control/issues/new/choose), in English or Chinese. The plugin collects no usage data.

See the [roadmap](https://github.com/manykettles/firefox-control/blob/main/ROADMAP.md) for what is planned and which requests are waiting for a decision.

## Authors

CHE JUNG CHANG and Claude (AI, by Anthropic). MIT license.
