# Changelog

The notes of each release, newest first. Older ones are on the [releases page](https://github.com/chejungchang26/firefox-control/releases).

## 0.2.0-beta.1

Better for working on several projects, and new limits on what the AI can do.

### New

- **One Firefox profile per project** (#8). Test several projects at once, each in its own window with its own sign-ins. Git worktrees share the profile of their main repository.
- **Allowed sites** (#4). Give a list such as `localhost, *.example.com`, and Firefox refuses every connection to other sites. This includes redirects, new tabs, scripts, workers and WebSockets.
- **Read-only mode** (#5). The AI can open and read pages, but not click, type or run JavaScript.
- **`firefox_network`** (#7). Shows recent requests with status, size and duration. Headers and bodies are never shown, and values in addresses that look like secrets are hidden.
- **Loading without the cache** (#9). `firefox_navigate` has a `no_cache` option, for when CSS or JavaScript changes do not show.

### Before you update

You need to **sign in once more in each project**, because each one now has its own profile. Your old profile is not deleted. The [README](https://github.com/chejungchang26/firefox-control#your-logins) explains how to keep using it, and how to delete it.

### Update

```
/plugin marketplace update firefox-control-marketplace
/plugin update firefox-control@firefox-control-marketplace
```

Then restart Claude Code. With npm, use `npx -y firefox-control@latest`.

### Known limits

- The site list limits this Firefox only, not the AI's other tools. An allowed site can still pass on what it receives.
- Snap and Flatpak builds of Firefox are still untested. If you use one, please [tell us how it goes](https://github.com/chejungchang26/firefox-control/issues/new/choose).

**Tested** with Firefox 162 on Windows, macOS and Ubuntu, with and without a window, and with Firefox ESR 153 on Ubuntu.
