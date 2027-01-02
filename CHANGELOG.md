# Changelog

The notes of each release, newest first. Older ones are on the [releases page](https://github.com/manykettles/firefox-control/releases).

## 0.3.6-beta.1

### Fixed

- **Firefox could stay open without a window after a start failed**, for example because of a wrong download folder. Seen with the Snap build on Ubuntu, in the Claude desktop app. The plugin now asks Firefox to quit first.

### Still open

- A Snap Firefox can stay open after the plugin crashes or loses its connection ([#16](https://github.com/manykettles/firefox-control/issues/16)). The [README](https://github.com/manykettles/firefox-control#known-limits) says how to close it.

## 0.3.5-beta.1

Firefox starts more reliably on Windows.

### Fixed

- **Sometimes no page could be opened after Firefox started on Windows.** Now and then all tabs of a new Firefox stop working. The plugin now notices this and starts Firefox again. If that happens later, it tells you that the other tabs are gone.
- **A tab that Firefox lost is now also replaced when scripts still run in it.** Before, the plugin kept using it, and opening a page failed until Firefox was restarted.
- **Opening a page now also works when Firefox removes the tab at that moment.** The plugin uses an empty tab or opens a new one, and leaves your other tabs alone.

## 0.3.4-beta.1

firefox-control moved from `chejungchang26` to the `manykettles` organization on GitHub. The plugin itself works as before.

### Changed

- **Old GitHub links and install commands still work.** GitHub sends them to the new place.
- **The website is now https://manykettles.github.io/firefox-control/.**
- **The MCP Registry name is now `io.github.manykettles/firefox-control`.** The npm package name has not changed.

## 0.3.3-beta.1

Two problems found while testing on a Linux desktop with Snap Firefox 154.

### Fixed

- **`firefox_resize` with only a width or only a height now works.** Before, it reset the size without saying so. The value you leave out now stays as it is.
- **`firefox_status` shows the installed Firefox version** before Firefox has started.

## 0.3.2-beta.1

Dragging now works on ordinary boards and lists. We noticed the problem while recording a demo.

### Fixed

- **Cards that can be dragged now have a ref.** Before, a card that was only marked as draggable had none, so Claude could not drag it without changing the page.
- **`firefox_drag` also accepts a CSS selector**, for example to drop a card in an empty column.

- **A tab that Firefox has lost is replaced.** In one of our Windows test runs, the tab stopped working right after Firefox restarted, and every later action failed with "no such frame". The plugin now notices this and continues in a new tab.

## 0.3.1-beta.1

Snap and Flatpak builds of Firefox now work and are fully tested. Ubuntu installs Firefox as a Snap by default.

### Fixed

- **Uploads with Snap and Flatpak Firefox** (#1). These builds cannot read most folders, so an upload could fail. The plugin now gives Firefox a copy, and deletes it when Firefox closes.
- **Downloads with Snap and Flatpak Firefox** (#1). When Firefox could not save to the chosen folder, the download was still reported as finished. Claude is now told that the file is not there.
- **A Flatpak Firefox that hangs** (#1). Stopping it could have stopped another program instead, because a Flatpak has its own process numbers.

### Changed

- All tests now also run with the Snap and Flatpak builds before each release.

## 0.3.0-beta.1

Downloads, drag and drop, and saving a page as PDF. These were the last actions missing for normal page checks.

### New

- **Downloads** (#6). A click that starts a download now reports the file name, and where it was saved or that it failed. Files go to the plugin's own folder, or to one you choose with the new "Download folder" option. Existing files are never overwritten. `firefox_wait` can wait for a large download.
- **`firefox_drag`** (#11). Drag an element onto another one, or by a distance. It works with HTML drag and drop and with pointer-based lists, boards and sliders.
- **`firefox_pdf`** (#10). Save a page as PDF the way it would be printed, with a choice of paper size and orientation. An existing file is only replaced when asked.

In read-only mode, downloads are refused, and dragging and PDF are not offered.

### Changed

- Releases are now published automatically, and only when all tests have passed.

### Update

```
/plugin marketplace update firefox-control-marketplace
/plugin update firefox-control@firefox-control-marketplace
```

Then restart Claude Code. With npm, use `npx -y firefox-control@latest`. Coming from 0.1? Read the notes of [0.2.0-beta.1](https://github.com/manykettles/firefox-control/releases/tag/v0.2.0-beta.1) first: you need to sign in once more in each project.

### Known limits

- Firefox does not finish an HTML drag that is started by automation, so the plugin sends the drop events to the page itself. A page that checks for a real mouse may ignore them.
- Snap and Flatpak builds of Firefox are still untested. If you use one, please [tell us how it goes](https://github.com/manykettles/firefox-control/issues/new/choose).

**Tested** with Firefox 162 on Windows, macOS and Ubuntu, with and without a window, and with Firefox ESR 153 on Ubuntu.

## 0.2.0-beta.1

Better for working on several projects, and new limits on what the AI can do.

### New

- **One Firefox profile per project** (#8). Test several projects at once, each in its own window with its own sign-ins. Git worktrees share the profile of their main repository.
- **Allowed sites** (#4). Give a list such as `localhost, *.example.com`, and Firefox refuses every connection to other sites. This includes redirects, new tabs, scripts, workers and WebSockets.
- **Read-only mode** (#5). The AI can open and read pages, but not click, type or run JavaScript.
- **`firefox_network`** (#7). Shows recent requests with status, size and duration. Headers and bodies are never shown, and values in addresses that look like secrets are hidden.
- **Loading without the cache** (#9). `firefox_navigate` has a `no_cache` option, for when CSS or JavaScript changes do not show.

### Before you update

You need to **sign in once more in each project**, because each one now has its own profile. Your old profile is not deleted. The [README](https://github.com/manykettles/firefox-control#your-logins) explains how to keep using it, and how to delete it.

### Update

```
/plugin marketplace update firefox-control-marketplace
/plugin update firefox-control@firefox-control-marketplace
```

Then restart Claude Code. With npm, use `npx -y firefox-control@latest`.

### Known limits

- The site list limits this Firefox only, not the AI's other tools. An allowed site can still pass on what it receives.
- Snap and Flatpak builds of Firefox are still untested. If you use one, please [tell us how it goes](https://github.com/manykettles/firefox-control/issues/new/choose).

**Tested** with Firefox 162 on Windows, macOS and Ubuntu, with and without a window, and with Firefox ESR 153 on Ubuntu.
