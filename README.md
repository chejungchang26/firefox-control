# firefox-control

A Claude Code plugin that lets Claude control Firefox on Windows, macOS and Linux: open pages, read them, click, fill in forms, take screenshots, and check console errors.

It talks to Firefox over WebDriver BiDi, the automation protocol built into Firefox. There is nothing else to install: no geckodriver, no npm packages, no browser extension.

This is an independent project. It is not made, endorsed or supported by Mozilla or Anthropic. Firefox is a trademark of the Mozilla Foundation.

## Requirements

- Firefox 153 or newer (tested with 162 and ESR 153; older versions may work)
- Node.js 22 or newer, available as `node` on your PATH
- Claude Code, or another tool from the [test matrix](#test-matrix) (experimental)

## Install

In Claude Code:

```
/plugin marketplace add chejungchang26/firefox-control
/plugin install firefox-control@firefox-control-marketplace
```

To try a local copy for one session without installing:

```
claude --plugin-dir /path/to/firefox-control
```

### Other tools (experimental)

The plugin also installs in GitHub Copilot CLI and Grok Build without changes. See the [test matrix](#test-matrix) for what has been checked, and please [report](https://github.com/chejungchang26/firefox-control/issues/new/choose) what works and what does not.

GitHub Copilot CLI:

```
copilot plugin marketplace add chejungchang26/firefox-control
copilot plugin install firefox-control@firefox-control-marketplace
```

Grok Build (`--trust` skips its confirmation prompt, so look at the code first):

```
grok plugin install https://github.com/chejungchang26/firefox-control --trust
```

VS Code: run **Chat: Install Plugin from Source** from the Command Palette and enter `https://github.com/chejungchang26/firefox-control`.

Any other tool that can start local MCP servers: use the [npm package](https://www.npmjs.com/package/firefox-control). It is listed in the [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.chejungchang26/firefox-control) as `io.github.chejungchang26/firefox-control`. Many tools accept this form, though the file and the top-level name differ:

```json
{
  "mcpServers": {
    "firefox": { "command": "npx", "args": ["-y", "firefox-control"] }
  }
}
```

Tools that run only in a browser or on a phone, such as grok.com, cannot start a program on your computer, so the plugin does not work there.

The options below belong to Claude Code. Elsewhere, set the environment variables `FIREFOX_CONTROL_PATH`, `FIREFOX_CONTROL_HEADLESS` and `FIREFOX_CONTROL_PROFILE` instead.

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
| `firefox_snapshot`, `firefox_screenshot` | Read the page as text, or take a picture |
| `firefox_click`, `firefox_hover`, `firefox_type`, `firefox_press_key`, `firefox_select`, `firefox_upload`, `firefox_scroll` | Act on the page |
| `firefox_wait`, `firefox_dialog` | Wait for content, answer alerts |
| `firefox_console`, `firefox_evaluate`, `firefox_resize` | Debug and test |
| `firefox_status`, `firefox_launch`, `firefox_close` | Manage Firefox itself |

## Which tool should I use?

Other good tools let an AI use Firefox. This one is the smallest and does the least. Checked against their documentation on 2026-12-29:

| | firefox-control | [Playwright MCP](https://github.com/microsoft/playwright-mcp) | [Mozilla's Firefox MCP](https://github.com/mozilla/firefox-mcp) |
| --- | --- | --- | --- |
| Firefox it uses | The one you installed | [Its own patched build](https://playwright.dev/docs/browsers#firefox), a separate download | The one you installed |
| Other browsers | No | Chrome, Edge, WebKit | Firefox for Android |
| Direct npm dependencies | None | 2 | 5, including geckodriver and Selenium |
| Network requests | Failed ones only | Yes | Yes |
| Debugger and profiler | No | Tracing | Yes |
| Maintained by | One person and an AI | Microsoft | Mozilla |

- **Choose Playwright MCP** to test in several browsers.
- **Choose Mozilla's Firefox MCP** for full Firefox developer tools.
- **Choose firefox-control** for everyday page checks in your own Firefox, with nothing else to install and code short enough to read before you trust it.

Something out of date? [Tell us](https://github.com/chejungchang26/firefox-control/issues/new/choose).

## Differences between systems

| System | Where Firefox is found |
| --- | --- |
| Windows | Program Files, per-user installs, PATH, then the registry |
| macOS | `/Applications` and `~/Applications`, then PATH |
| Linux | PATH and common folders, including snap; then Flatpak |

Snap and Flatpak builds can only reach their own folders, so their profile is stored there. On Linux without a display, Firefox runs headless.

## Options

Claude Code asks for these when you enable the plugin. All are optional.

| Option | Default | Meaning |
| --- | --- | --- |
| Firefox path | detected | The executable, or the `.app` on macOS |
| Headless mode | `auto` | `true`, `false`, or `auto` |
| Profile folder | dedicated | Firefox profile to use |

## Your logins

By default the plugin uses its own Firefox profile, so Claude cannot see your everyday logins, history or cookies. Sites you sign in to in that window stay signed in for next time.

You can point "Profile folder" at your everyday profile, but Claude can then act on every site you are signed in to, and Firefox must be closed first.

To let Claude attach to a Firefox you started yourself, run it with `--remote-debugging-port 9222` and ask Claude to connect to port 9222. Any program on your computer can control Firefox through that port while it is open.

## Privacy

- The plugin has no server, no account, and no telemetry. Its author receives nothing.
- It runs on your computer and talks to Firefox over a local connection.
- What it reads from a page (text, screenshots, console messages, script results) goes to the AI tool you use it with, such as Claude Code, and is handled under that tool's own privacy terms.
- The websites you open see a normal visit from Firefox. Firefox itself may contact Mozilla, as it always does.
- Cookies, logins and history are kept in the plugin's own Firefox profile on your computer. `firefox_status` shows the folder while Firefox is running. To erase them, close Firefox and delete that folder.
- Screenshots are written to disk only when a path is given.

## Troubleshooting

First ask Claude to "run firefox_status". It shows your system, the Firefox that was found, and whether it is running.

| Problem | What to do |
| --- | --- |
| "Firefox was not found" | Install Firefox, or set the "Firefox path" option |
| "This plugin needs Node.js 22 or newer", or the server does not start | Check `node --version`, then install a newer Node.js and restart your tool |
| "Firefox did not start" | Close Firefox windows that use the same profile, then try again |
| "uses a temporary profile" | Another session is using the plugin. Close it to get your saved logins back |
| No window appears | Set "Headless mode" to `false`. Linux without a display has no window |
| "covered by" when clicking | A banner or pop-up is in the way. Ask Claude to close it |
| "dialog is open" | Ask Claude to accept or dismiss it |

Still stuck? [Open an issue](https://github.com/chejungchang26/firefox-control/issues/new/choose).

## Test matrix

For version 0.1.0-beta.4. ✅ tested and passed, 🟡 partly tested, ⬜ not tested.

**Systems.** The full suite of 19 tests, which drives a real Firefox:

| System | Firefox | With a window | Headless |
| --- | --- | --- | --- |
| Windows Server 2025 (x64) | 162 | ✅ | ✅ |
| macOS 26.7 (arm64) | 162 | ✅ | ✅ |
| Ubuntu 26.04 (x64) | 162 | ✅ | ✅ |
| Ubuntu 24.04 (x64) | ESR 153 | ⬜ | ✅ |
| Linux, Snap or Flatpak Firefox | - | ⬜ | ⬜ |

**Tools:**

| Tool | Installs from GitHub | Finds the 19 tools | Used in a real conversation |
| --- | --- | --- | --- |
| Claude Code 2.1.358 | ✅ | ✅ | 🟡 Linux only |
| GitHub Copilot CLI 1.0.129 | ✅ | 🟡 server is listed, not started | ⬜ |
| Grok Build 1.0.122 | ✅ | ✅ | ⬜ |
| VS Code with Copilot | ⬜ | ⬜ | ⬜ |

The tools were checked on Linux. Tried a combination that is not covered? [Tell us](https://github.com/chejungchang26/firefox-control/issues/new/choose).

## Safety

- **Web pages can try to mislead Claude.** Text on a page may be written to look like instructions. The plugin marks page content as untrusted and tells Claude not to follow it, but no such protection is complete. Take care on sites where you are signed in, and read what Claude is about to do before you approve it.
- **Actions are real.** Claude can click "Buy", "Send" or "Delete" like you can. Prefer a local or test site.
- **`firefox_evaluate` runs JavaScript in the page**, and `firefox_upload` gives a local file to the page. Approve these one by one unless you trust the site.

To report a security problem, see [SECURITY.md](SECURITY.md).

## Known limits

This is a beta.

- Support for tools other than Claude Code is experimental.
- Snap and Flatpak builds of Firefox are detected, but starting them has not been tested.
- Downloads, browser extensions and Firefox's own settings pages are not supported.
- Only one client can be connected to a Firefox at a time.
- All projects share one Firefox profile. A second session at the same time gets a temporary profile without saved logins. To keep projects apart, see [#8](https://github.com/chejungchang26/firefox-control/issues/8).
- Remote and cloud sessions need Firefox installed on that machine, and cannot open `localhost` on yours.

## Tests

```
node --test
```

The end-to-end tests start a real headless Firefox. Set `FIREFOX_CONTROL_PATH` if it is not found automatically. The GitHub Actions workflow runs them on all three systems, with and without a window.

## Feedback

Report problems and ideas in [GitHub Issues](https://github.com/chejungchang26/firefox-control/issues/new/choose), in English or Chinese. The plugin collects no usage data.

See the [roadmap](https://github.com/chejungchang26/firefox-control/blob/main/ROADMAP.md) for what is planned and which requests are waiting for a decision.

## Authors

CHE JUNG CHANG and Claude (AI, by Anthropic). MIT license.
