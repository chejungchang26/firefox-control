# Roadmap

What we plan for firefox-control, and which requests are still waiting for a decision. Plans can change, and there are no promised dates.

Progress and discussion are in the linked issues. Last reviewed: 2026-12-29.

## 0.1.0: first stable release

Goal: every system and tool we claim to support has been tried in real use. See the [milestone](https://github.com/chejungchang26/firefox-control/milestone/1).

- [#1](https://github.com/chejungchang26/firefox-control/issues/1) Test and support Snap and Flatpak Firefox
- [#2](https://github.com/chejungchang26/firefox-control/issues/2) Try Claude Code on Windows and macOS in a real conversation
- [#3](https://github.com/chejungchang26/firefox-control/issues/3) Finish testing GitHub Copilot CLI, VS Code and Grok Build

You can help with all three: try it and [tell us](https://github.com/chejungchang26/firefox-control/issues/new/choose) what happened.

## 0.2: safer and more useful

Goal: clear limits on what the AI can do. In order of priority, the first item first. See the [milestone](https://github.com/chejungchang26/firefox-control/milestone/2).

- [#4](https://github.com/chejungchang26/firefox-control/issues/4) Limit which sites the AI can open. **First priority.** It must also hold for redirects, links and new tabs
- [#8](https://github.com/chejungchang26/firefox-control/issues/8) Use a separate Firefox profile for each project, so several projects can be tested at once
- [#5](https://github.com/chejungchang26/firefox-control/issues/5) Add a read-only mode
- [#6](https://github.com/chejungchang26/firefox-control/issues/6) Support downloads
- [#7](https://github.com/chejungchang26/firefox-control/issues/7) Show network requests

Downloads and network requests may move to a later version: [other tools](README.md#which-tool-should-i-use) already show network requests, so we do these when people ask for them here.

## Pending requests

Ideas that are not accepted or refused yet. They need someone who would use them.

| Idea | Asked by | What we need to know |
| --- | --- | --- |
| Save a page as PDF | Maintainers | Is a screenshot not enough? |
| Dark mode, language, time zone and location for testing | Maintainers | Which of these do you test? |
| Accessibility checks, such as buttons without a name | Maintainers | Should the plugin do this, or a separate tool? |
| Export a session as a repeatable test | Maintainers | Which test framework? |

## Not planned

- **Controlling Chrome or other browsers.** Good tools for that exist.
- **Getting around CAPTCHAs or bot detection.** It invites abuse and can break a site's rules.
- **Using your everyday Firefox profile by default.** The AI would get access to everything you are signed in to.

## How requests are handled

1. Open an [idea](https://github.com/chejungchang26/firefox-control/issues/new/choose), or add a 👍 to an existing one.
2. A maintainer adds it to **Pending requests**, with a link to the issue.
3. When it is decided, it moves to a version above and gets a milestone, or to **Not planned** with the reason, and the issue is closed.
4. When it ships, it leaves this page and appears in the [release notes](https://github.com/chejungchang26/firefox-control/releases).

Security and data-loss problems come first, then bugs, then features by how many people need them.
