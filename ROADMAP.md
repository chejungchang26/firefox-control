# Roadmap

What we plan for firefox-control, and which requests are still waiting for a decision. Plans can change, and there are no promised dates.

Progress and discussion are in the linked issues. Last reviewed: 2027-01-01.

## 0.1.0: first stable release

Goal: every system and tool we claim to support has been tried in real use. See the [milestone](https://github.com/manykettles/firefox-control/milestone/1).

- [#1](https://github.com/manykettles/firefox-control/issues/1) Test and support Snap and Flatpak Firefox (done in 0.3.1-beta.1)
- [#2](https://github.com/manykettles/firefox-control/issues/2) Try Claude Code on Windows and macOS in a real conversation
- [#3](https://github.com/manykettles/firefox-control/issues/3) Finish testing GitHub Copilot CLI, VS Code and Grok Build

You can help with #2 and #3: try it and [tell us](https://github.com/manykettles/firefox-control/issues/new/choose) what happened.

## 0.2: safer, and good for several projects

Goal: clear limits on what the AI can do, and no mix-ups between projects. In order of priority. All five are built and part of 0.2.0-beta.1. Next: feedback from people who use them. See the [milestone](https://github.com/manykettles/firefox-control/milestone/2).

- [#8](https://github.com/manykettles/firefox-control/issues/8) Use a separate Firefox profile for each project, so several projects can be tested at once
- [#4](https://github.com/manykettles/firefox-control/issues/4) Limit which sites the AI can open, also for redirects, links and new tabs
- [#7](https://github.com/manykettles/firefox-control/issues/7) Show network requests
- [#9](https://github.com/manykettles/firefox-control/issues/9) Reload a page without the cache
- [#5](https://github.com/manykettles/firefox-control/issues/5) Add a read-only mode

## 0.3: everyday page work

Goal: the actions that are still missing for normal page checks. In order of priority. All three are built and part of 0.3.0-beta.1. Next: feedback from people who use them. See the [milestone](https://github.com/manykettles/firefox-control/milestone/3).

- [#6](https://github.com/manykettles/firefox-control/issues/6) Support downloads
- [#11](https://github.com/manykettles/firefox-control/issues/11) Drag and drop
- [#10](https://github.com/manykettles/firefox-control/issues/10) Save a page as PDF

## 0.4: see a page the way others see it

Goal: check a page for people with other settings and screens, in fewer steps. In order of priority. Not started yet. See the [milestone](https://github.com/manykettles/firefox-control/milestone/4).

- [#12](https://github.com/manykettles/firefox-control/issues/12) Test a page in dark mode, another language or another time zone
- [#13](https://github.com/manykettles/firefox-control/issues/13) Check a whole page in one step: several widths, things that stick out, errors and missing images
- [#14](https://github.com/manykettles/firefox-control/issues/14) Basic accessibility check

## Known issues and fix plan

**A Snap Firefox can stay open without a window.** Seen on Ubuntu in the Claude desktop app. No data is lost, but it keeps using memory. The [README](README.md#known-limits) says how to close it.

| Step | Status |
| --- | --- |
| Close Firefox when a start fails, for example because of a wrong download folder | Fixed, in the next release |
| Tell the user when Firefox could not be stopped, with the command to close it | Planned |
| Find a way to close it after the plugin crashes or loses its connection | Needs research: Firefox then accepts no new connection, and AppArmor refuses to stop it by force |

## Pending requests

Ideas that are not accepted or refused yet. They need someone who would use them.

| Idea | Asked by | What we need to know |
| --- | --- | --- |
| Record a video of the page | Maintainers | Are screenshots not enough? Needs Firefox 154 or newer |
| Export a session as a repeatable test | Maintainers | Which test framework? |

## Not planned

- **Performance profiler, script debugger, browser extensions, Android and Firefox's internal settings.** [Mozilla's Firefox MCP](https://github.com/mozilla/firefox-mcp) has them, and you can use both. This plugin stays small enough to read.
- **Controlling Chrome or other browsers.** Good tools for that exist.
- **Getting around CAPTCHAs or bot detection.** It invites abuse and can break a site's rules.
- **Using your everyday Firefox profile by default.** The AI would get access to everything you are signed in to.

## How we work through this page

- We take the issues of a version from top to bottom, and finish a version before starting the next. The one exception: 0.1.0 depends on people trying the plugin on their own systems, so work on 0.2 goes on while it waits.
- An issue is done when every box under "Done when" is ticked, the tests pass on Windows, macOS and Linux, and the README is updated. Then it is closed.
- A version is released when all its issues are closed. A beta can come earlier, to get feedback.
- To release, add the notes to `CHANGELOG.md` and raise the version number everywhere. GitHub then runs all tests and publishes only if they pass.

## How requests are handled

1. Open an [idea](https://github.com/manykettles/firefox-control/issues/new/choose), or add a 👍 to an existing one.
2. A maintainer adds it to **Pending requests**, with a link to the issue.
3. When it is decided, it moves to a version above and gets a milestone, or to **Not planned** with the reason, and the issue is closed.
4. When it ships, it leaves this page and appears in the [release notes](https://github.com/manykettles/firefox-control/releases).

Security and data-loss problems come first, then bugs, then features by how many people need them.
