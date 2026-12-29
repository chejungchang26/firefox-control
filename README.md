# firefox-control

A Claude Code plugin that lets Claude control Firefox on Windows, macOS and Linux: open pages, read them, click, fill in forms, take screenshots, and check console errors.

It talks to Firefox over WebDriver BiDi, the automation protocol built into Firefox. There is nothing else to install: no geckodriver, no npm packages, no browser extension.

## Requirements

- Firefox, a recent version (tested with 162)
- Node.js 22 or newer, available as `node` on your PATH
- Claude Code

## Install

In Claude Code, with the path to this folder:

```
/plugin marketplace add /path/to/firefox-control
/plugin install firefox-control@firefox-control-marketplace
```

To try it for one session without installing:

```
claude --plugin-dir /path/to/firefox-control
```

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

## Tests

```
node --test
```

The end-to-end tests start a real headless Firefox. Set `FIREFOX_CONTROL_PATH` if it is not found automatically. The GitHub Actions workflow runs them on all three systems.

## Authors

CHE JUNG CHANG and Claude (AI, by Anthropic). MIT license.
