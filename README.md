# firefox-control

A Claude Code plugin that lets Claude control Firefox on Windows, macOS and Linux: open pages, read them, click, fill in forms, take screenshots, and check console errors.

It talks to Firefox over WebDriver BiDi, the automation protocol built into Firefox. There is nothing else to install: no geckodriver, no npm packages, no browser extension.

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

Tools that run only in a browser or on a phone, such as grok.com, cannot start a program on your computer, so the plugin does not work there.

The options below belong to Claude Code. Elsewhere the plugin uses the defaults.

## Use

Ask in plain words ("open localhost:3000 in Firefox and check that the login form works"), or run `/firefox-control:firefox <task>`.

| Tools | Purpose |
| --- | --- |
| `firefox_navigate`, `firefox_tabs` | Open pages, go back or forward, manage tabs |
| `firefox_snapshot`, `firefox_screenshot` | Read the page as text, or take a picture |
| `firefox_click`, `firefox_hover`, `firefox_type`, `firefox_press_key`, `firefox_select`, `firefox_upload`, `firefox_scroll` | Act on the page |
| `firefox_wait`, `firefox_dialog` | Wait for content, answer alerts |
| `firefox_console`, `firefox_evaluate`, `firefox_resize` | Debug and test |
| `firefox_status`, `firefox_launch`, `firefox_close` | Manage Firefox itself |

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

## Test matrix

For version 0.1.0-beta. ✅ tested and passed, 🟡 partly tested, ⬜ not tested.

**Systems.** The full suite of 17 tests, which drives a real Firefox:

| System | Firefox | With a window | Headless |
| --- | --- | --- | --- |
| Windows Server 2025 (x64) | 162 | ✅ | ✅ |
| macOS 26.7 | current release, exact version not recorded yet | ✅ | ✅ |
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
- Remote and cloud sessions need Firefox installed on that machine, and cannot open `localhost` on yours.

## Tests

```
node --test
```

The end-to-end tests start a real headless Firefox. Set `FIREFOX_CONTROL_PATH` if it is not found automatically. The GitHub Actions workflow runs them on all three systems, with and without a window.

## Feedback

Report problems and ideas in [GitHub Issues](https://github.com/chejungchang26/firefox-control/issues/new/choose), in English or Chinese. The plugin collects no usage data.

## Authors

CHE JUNG CHANG and Claude (AI, by Anthropic). MIT license.
