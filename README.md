# Add Remote Torrent

**Send magnet links and `.torrent` URLs from your browser straight to your BitTorrent client — local or remote — with a single click.**

[![Chrome Web Store Users](https://img.shields.io/chrome-web-store/users/holiffefjdehbfhliggafhhlecphpdof)](https://chromewebstore.google.com/detail/add-remote-torrent/holiffefjdehbfhliggafhhlecphpdof)
[![Chrome Web Store Rating](https://img.shields.io/chrome-web-store/rating/holiffefjdehbfhliggafhhlecphpdof)](https://chromewebstore.google.com/detail/add-remote-torrent/holiffefjdehbfhliggafhhlecphpdof)
[![Chrome Web Store Version](https://img.shields.io/chrome-web-store/v/holiffefjdehbfhliggafhhlecphpdof)](https://chromewebstore.google.com/detail/add-remote-torrent/holiffefjdehbfhliggafhhlecphpdof)
[![Mozilla Add-on](https://img.shields.io/amo/v/add-remote-torrent?label=firefox)](https://addons.mozilla.org/firefox/addon/add-remote-torrent/)
[![GitHub release](https://img.shields.io/github/v/release/jgkme/Add-Remote-Torrent)](https://github.com/jgkme/Add-Remote-Torrent/releases)
[![GitHub stars](https://img.shields.io/github/stars/jgkme/Add-Remote-Torrent)](https://github.com/jgkme/Add-Remote-Torrent)

[Install](#install) · [Features](#features) · [Clients](#supported-clients) · [Link catching](#link-catching) · [Shortcuts](#keyboard-shortcuts) · [Clipboard](#clipboard) · [Troubleshooting](#troubleshooting--faq) · [Development](#development) · [Changelog](#changelog)

---

## Install

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/add-remote-torrent/holiffefjdehbfhliggafhhlecphpdof)**

**[Install from Firefox Add-ons](https://addons.mozilla.org/firefox/addon/add-remote-torrent/)**

Store versions can lag behind the newest build. Every release also ships installable packages on [GitHub Releases](https://github.com/jgkme/Add-Remote-Torrent/releases): `add-remote-torrent-vX.Y.Z.zip` / `.crx` for Chromium and `add-remote-torrent-vX.Y.Z-firefox.zip` for Firefox (see [Firefox build notes](docs/firefox.md)).

1. Open the extension **Options**, add your server (client type, host, credentials), and allow site access for it.
2. Click a magnet or torrent link — or use the popup / context menu.

Tip: if left-click still downloads a `.torrent` to disk, enable **on-page link catching** and adjust patterns under [Link catching](#link-catching).

## Features

- **One-click add** — magnets and `.torrent` URLs go to your client's WebUI instead of the browser Downloads folder
- **Context menu on buttons** — right-click download buttons and icons that are not regular links (needs site access for that page)
- **Clipboard auto-add** — optionally add a magnet or torrent URL when it is copied or when the popup opens
- **Multi-server profiles** — pick a target per link via the context menu, or route by source-site URL rules; export and import profiles and settings
- **Optional on-page catching** — left-click matched links; custom regex for private-tracker URL shapes; site access only when enabled
- **Advanced Add dialog** — tags, category/label, directory, paused state, file selection, and client-specific options (e.g. qBittorrent force start); remembers your last confirm choices per server
- **Labels & directories** — per-server defaults, label→path maps, and tracker-URL rules
- **Beyond add-only** — popup torrent list / speeds, dashboard, completion notifications, optional sounds
- **Search & RSS** — Jackett, Prowlarr, and qBittorrent search plugins; extension RSS auto-add and qBittorrent RSS reader
- **Private-tracker friendly** — download `.torrent` bytes in your browser session (cookies) before uploading to the client
- **Auth flexibility** — client login, reverse-proxy Basic Auth, URL-embedded credentials, qBittorrent cookie / WebUI Basic / API key
- **Privacy** — settings stay local; Manifest V3. See [Privacy Policy](PRIVACY_POLICY.md)

## Supported Clients

- qBittorrent
- Transmission
- Deluge
- uTorrent / BitTorrent (including uTorrent Old)
- rTorrent (XML-RPC)
- ruTorrent (WebUI)
- Synology Download Station
- QNAP Download Station
- Hadouken
- Tixati
- Torrentflux
- Vuze (HTML WebUI and XML WebUI)
- Flood
- Tribler
- BiglyBT
- Kodi Elementum
- Buffalo Torrent Client
- Porla
- tTorrent

## Link catching

### Adding Torrents with a Single Click (On-Page Catching)

The extension can automatically detect torrent links on any webpage and allow you to add them with a **single left-click**, without needing to use the right-click context menu. This is an intended feature—not a Chrome “file downloads” permission. If left-click still saves a `.torrent` file to your Downloads folder, on-page catching is either off, missing site access, or the link URL does not match any catch pattern (see below and [#17](https://github.com/jgkme/Add-Remote-Torrent/issues/17)).

**How to Enable:**

1.  Open the extension's **Options** page.
2.  Go to the **"Other Global Settings"** section.
3.  Check the box next to **"Enable on-page link/form catching"**.
4.  **v0.4.49+:** Approve the **site access** prompt when it appears (required for the extension to run on web pages).
5.  Reload the current tab, or open a new one, if the link you want to click was already open before you enabled catching.

Once enabled, the extension monitors pages for torrent links (like `magnet:` or URLs matching built-in/custom patterns). When you **left-click** a matched link, it is sent to your configured torrent client instead of downloading in Chrome.

**What is caught by default**

Out of the box, patterns include:

- `magnet:` links
- URLs containing `.torrent` (with common word-boundary rules)
- `torrents.php?action=download` (common private-tracker style)
- `download_torrent?id=` followed by digits

If your tracker uses a different URL shape, you need a custom pattern (next section).

#### **Catching links that don't end in `.torrent`**

Many private trackers use download URLs that **do not** end in `.torrent` (e.g. `https://www.example-tracker.com/torrent.php/12345/download`). The browser will keep downloading those files until you add a regex that matches the **full href** of the link you click.

1.  Enable on-page link catching (and site access) as above.
2.  Scroll to the bottom of **Other Global Settings** and expand **Advanced: Custom Link Catching Patterns** (easy to miss—it is inside a collapsed `<details>` block; thanks [@ddouglas87](https://github.com/ddouglas87) for calling this out in [#17](https://github.com/jgkme/Add-Remote-Torrent/issues/17)).
3.  Copy the **exact** download URL from the page (right-click the link → copy link address).
4.  Add a regex that matches that URL shape. Test it on [regex101.com](https://regex101.com/) (JavaScript flavor) by pasting the real URL—if it matches, the extension will catch it.
5.  Reload the page and left-click again.

**Example ([issue #17](https://github.com/jgkme/Add-Remote-Torrent/issues/17), thanks [@TheShaze](https://github.com/TheShaze)):** For links like `https://www.example-tracker.com/torrent.php/12345/my-release.torrent`, a pattern that is too short (e.g. only `example-tracker.com/torrent.php`) may **not** match. A working pattern often needs more of the path, for example:

```text
https://www\.example-tracker\.com/torrent\.php/
```

Adjust the hostname and path for your tracker; escape dots as `\.` in regex.

**Troubleshooting left-click vs. right-click**

| Symptom | What to check |
| --- | --- |
| Right-click → “Add Torrent…” works, left-click downloads the file | Enable on-page catching; approve site access (**v0.4.49+**); add a **Custom Link Catching Pattern** for that site’s download URL. |
| Extension badge shows `1` but left-click still downloads | The badge counts **matched** links on the page—the link you clicked may use a different URL. Copy its href and verify your regex on [regex101.com](https://regex101.com/). |
| Nothing happens on left-click | Confirm a server is configured; check **Last Action** in the popup; try right-click as a fallback. |

**Thanks:** Community tips from [issue #17](https://github.com/jgkme/Add-Remote-Torrent/issues/17)—[@TheShaze](https://github.com/TheShaze) (original report and working regex example), [@newadventure079](https://github.com/newadventure079) (custom patterns pointer), and [@ddouglas87](https://github.com/ddouglas87) (step-by-step setup notes).

For private trackers that do **not** provide magnet links, you may also want to enable **"Always download .torrent files before sending to client"** in **Other Global Settings**. This makes the extension download the `.torrent` file in your browser session (with your cookies) and upload it to the remote client, which is especially helpful when the client itself cannot reach the tracker URL directly.

## Keyboard shortcuts

Add Remote Torrent registers optional keyboard commands in Chrome. In Firefox, open `about:addons`, click the gear icon, and choose **Manage Extension Shortcuts**. You can assign, change, or remove them at any time—Chrome does **not** let extensions change your shortcuts automatically when you update.

**Open the shortcut editor**

1. In Chrome’s address bar, go to [`chrome://extensions/shortcuts`](chrome://extensions/shortcuts)  
   (or open **Extensions** → **Keyboard shortcuts** at the bottom of `chrome://extensions`).
2. Find **Add Remote Torrent** in the list.

**Available commands**

| Command | What it does |
| --- | --- |
| **Quick add torrent from clipboard** | Adds a magnet or torrent URL if your clipboard contains one |
| **Toggle on-page torrent link catching** | Turns on-page link catching on or off |
| **Open popup** (browser action) | Opens the extension popup |

**Assign a shortcut**

1. Click the shortcut field next to the command you want.
2. Press the key combination you want (must include **Ctrl** or **Alt** on Windows/Linux; **⌘** or **Ctrl** on macOS).
3. Chrome saves it immediately.

**Remove a shortcut (recommended if it conflicts with Chrome)**

1. Click the shortcut field for that command.
2. Press **Backspace** or **Delete** until the field is empty.
3. The command stays available from the popup and context menus; it just won’t have a hotkey.

**Paste without formatting (Ctrl+Shift+V)**

Older versions of this extension suggested **Ctrl+Shift+V** / **⌘⇧V** for “quick add from clipboard,” which is the same shortcut Chrome uses for **paste without formatting**. **v0.4.42+** ships with **no default** shortcut for that command so Chrome’s behavior is not overridden on new installs.

If **Ctrl+Shift+V** still does nothing after updating, your browser is still using the **old** binding:

1. Open [`chrome://extensions/shortcuts`](chrome://extensions/shortcuts).
2. Under **Add Remote Torrent**, find **Quick add torrent from clipboard**.
3. Clear that shortcut (**Backspace**), or remap it to something else (for example **Ctrl+Shift+U**).
4. Try **Ctrl+Shift+V** again in a text field—Chrome paste-without-formatting should work.

After updating to **v0.4.42+**, you may also see a one-time notification if the extension still detects the conflicting binding.

The extension **Options** page (under **Other Global Settings**) links to the same shortcut editor for quick access.

## Clipboard

Two optional settings live under **Other Global Settings**. Both are off until you turn them on.

| Setting | What it does |
| --- | --- |
| **Auto-add supported clipboard link when popup opens** | When you open the extension popup, a magnet or torrent URL already on the clipboard is added. |
| **Auto-add when a magnet or torrent URL is copied** | Adds the link to the active server as soon as it is copied on a site this extension can access. You do not need to open the popup. Turning it on asks for site access. A link that is already on the clipboard at that moment is not added; copy it again, or copy a new one. |

Both settings only act on `magnet:` links, URLs ending in `.torrent`, common torrent download endpoints, and URLs matching your **Custom Link Catching Patterns**. Ordinary web pages are ignored. If a tracker URL is not picked up, add a custom pattern for it.

## Troubleshooting & FAQ

**Q: Why does Chrome show a warning about "Enhanced Protection" when I install the extension?**
A: Chrome's Enhanced Safe Browsing shows this warning for new extensions or extensions from new developers. To become "trusted," a developer must follow the Chrome Web Store Developer Program Policies for a few months. Our extension is fully compliant with these policies, including a strict privacy policy and the use of minimal permissions. Your security is a top priority.

**Q: Clicking Grant access shows no permission prompt.**
A: Some Chromium-based browsers do not show the extension permission prompt. Open the browser’s **Extensions** page, open **Details** for Add Remote Torrent, and enable **Site access** for your server (or **On all sites**). Then reload the Options page or dashboard ([#75](https://github.com/jgkme/Add-Remote-Torrent/issues/75)).

**Q: I'm having trouble connecting to my client, especially with qBittorrent v4.3.0+ or ruTorrent.**
A:

- **qBittorrent:** For versions 4.3.0 and newer (especially v5.1.0+), you may need to disable "CSRF Protection" in the WebUI options under the "Web UI" tab. Our extension needs to interact with the API in a way that can be blocked by this feature. If you use **several qBittorrent server profiles**, each logs in separately (v0.4.39+). On **qBittorrent 5.2+**, you can optionally generate a **Web API key** in the same Web UI settings and enter it in the extension’s server profile when cookie-based API access still fails—it is **not** required for normal username/password login.
- **qBittorrent 401 on Firefox:** The Firefox build rewrites the extension `Origin` header so qBittorrent’s CSRF check accepts it, and expired sessions log in again automatically. If a reverse proxy still returns 401 until you open the WebUI in a tab, check whether the proxy needs its own Basic Auth or sign-in ([#72](https://github.com/jgkme/Add-Remote-Torrent/issues/72)).
- **qBittorrent categories:** In Options, use **Sync categories** / **Import categories** on a qBittorrent profile to pull category names and save paths from the server, or paste/import a `categories.json` export (works best on 5.2+). The extension uses the Web API (`torrents/categories`, `createCategory`)—it cannot read files directly on the server.
- **qBittorrent authentication:** Default is **Web UI cookie login**. If that fails (CSRF, proxies), try **Web API HTTP Basic** (qBittorrent 5.2+, Web API 2.15+) with the same username/password, or paste a **Web API key** (Bearer, 5.2+). Do not enable reverse-proxy Basic Auth in the extension at the same time as Web API Basic—they use the same HTTP header. **Rotate** / **Delete API key on server** (Options, 2.14.1+) call `app/rotateAPIKey` / `app/deleteAPIKey`; save the profile after rotate.
- **qBittorrent metadata & file lists:** Run **Test connection** to store the Web API version. Confirm-add uses `torrents/fetchMetadata` for magnets (2.11.9+, may take up to ~45s) and `parseMetadata` / browser fetch for `.torrent` URLs when the page cannot supply a file list.
- **Search:** Besides Jackett/Prowlarr, you can set **Search provider** to **qBittorrent Search** (5.2+ recommended) to search via installed qBittorrent Search plugins using your active server from the popup.
- **ruTorrent:** For the best results, enter the full URL to your ruTorrent installation in the **"Server URL"** field (e.g., `https://your-server.com/rutorrent`) and leave the **"ruTorrent Relative Path"** field blank. Alternatively, you can enter the base URL (e.g., `https://your-server.com`) and the path (e.g., `/rutorrent`) in their respective fields.

**Q: A torrent link didn't get added correctly.**
A: Some websites use intermediate links or redirects. The extension tries to follow these, but it may not always succeed. If a link fails, try right-clicking and using the "Add Torrent to Remote WebUI" context menu option. If the problem persists, please open an issue on GitHub with the details.

**Q: I'm using an old version of uTorrent (like v2.0.4) and getting a "Failed to obtain uTorrent CSRF token" error.**
A: Very old versions of the uTorrent WebUI have a different API. When you configure your server in the extension's options, make sure you select **"uTorrent (Old)"** as the "Client Type". This uses a legacy API handler that is compatible with older clients. If you have selected the standard "uTorrent" client type, it will fail with a token error.

**Q: Left-click downloads the `.torrent` file instead of sending it to my client (right-click works).**
A: Yes, **left-click interception is supported**—it is the **Enable on-page link/form catching** feature, not Chrome’s file-download permission ([#17](https://github.com/jgkme/Add-Remote-Torrent/issues/17)). Enable it under **Other Global Settings**, approve **site access** when prompted (**v0.4.49+**), and reload the tab. If the download URL does not end in `.torrent` or match the built-in patterns, expand **Advanced: Custom Link Catching Patterns** at the bottom of Options, add a regex for that site’s link shape, and test the URL on [regex101.com](https://regex101.com/). A badge count of `1` only means *some* link on the page matched—not necessarily the button you clicked. Right-click → **Add Torrent to Remote WebUI** remains a reliable fallback. Thanks to [@TheShaze](https://github.com/TheShaze), [@newadventure079](https://github.com/newadventure079), and [@ddouglas87](https://github.com/ddouglas87) for the community write-up in that thread.

**Q: Clicking torrent links on a page doesn't do anything.**
A: Enable **Enable on-page link/form catching** under **Other Global Settings** on the Options page. **v0.4.49+** prompts for **site access** when you turn it on—approve that prompt so the extension can intercept links on web pages. **v0.4.43+** only loads the on-page script when that option is on (it is **off by default** for new installs). Tabs in the focused window activate immediately; refresh other open tabs if needed. If you enabled link catching before **v0.4.49**, toggle it off and on once to grant site access. If links are detected but not intercepted, add **Custom Link Catching Patterns** (see [On-Page Catching](#adding-torrents-with-a-single-click-on-page-catching) and [#17](https://github.com/jgkme/Add-Remote-Torrent/issues/17)). If it still fails, open an issue on GitHub with your browser, OS, the page URL, and whether you saw the permission prompt.

**Q: I'm having trouble connecting to rTorrent on seedbox.io.**
A: For older `seedbox.io` accounts, you may need a specific URL format. When configuring the `rTorrent (XML-RPC)` client, try the following:

- **rTorrent Web UI URL:** `https://<full_username>.seedbox.io/`
- **SCGI/HTTPRPC URL (for rTorrent):** `https://<full_username>.seedbox.io/RPC/<username_numbers_only>/`

**Q: As a developer, I see a lot of console messages from this extension. Can it be disabled?**
A: Yes. The extension uses a `MutationObserver` to detect dynamically added links, which can be verbose. You can disable this logging without losing functionality.

- Go to the extension's **Options** page.
- At the bottom, find the **"Debug & Log Settings"** section.
- Uncheck the boxes for "content-script" to disable the on-page console messages.

**Q: Ctrl+Shift+V (paste without formatting) stopped working when the extension is enabled.**
A: That shortcut was previously assigned to **Quick add torrent from clipboard**. **v0.4.42+** no longer sets a default for that command, but Chrome keeps your old binding until you clear it. Open [`chrome://extensions/shortcuts`](chrome://extensions/shortcuts), clear or remap **Quick add torrent from clipboard**, then try again. See [Keyboard shortcuts](#keyboard-shortcuts) for step-by-step instructions.

## Reporting Issues

If you encounter a bug, please [open an issue on our GitHub page](https://github.com/jgkme/Add-Remote-Torrent/issues). To help us resolve the issue quickly, please include the following information:

1.  **The version of the extension** you are using.
2.  **The name and version of your torrent client** (e.g., qBittorrent v4.4.2).
3.  **A clear description of the problem.** What did you do? What did you expect to happen? What actually happened?
4.  **The exact error message** you received. You can find this in the extension's popup under "Last Action".
5.  **Enable debugging** to get more detailed error logs:
    - Go to the extension's **Options** page.
    - At the bottom, find the **"Debug & Log Settings"** section.
    - Enable all checkboxes for both "content-script" and "background-script".
    - Reproduce the error.
    - Open the browser's developer console (Right-click anywhere on the options page -> Inspect -> Console tab).
    - Copy and paste any relevant error messages from the console into your GitHub issue. **Please review the logs and remove any sensitive information like passwords or IP addresses before posting.**

We are working on a feature to make this process easier by allowing you to report issues directly from the extension.

## Development

This project uses [Bun](https://bun.sh) as the package manager and runtime. If Node.js is installed, use **22.18 or newer** (required by `webpack-cli` 8).

**Cursor:** repo **rules** live in **`.cursor/rules/`**; task **skills** in **`.cursor/skills/`** only (not `.agents/skills/`). Maintainer notes are gitignored (see `agent.md` locally).

To get started:

1. Install Bun: `curl -fsSL https://bun.sh/install | bash`
2. Install dependencies: `bun install`
3. Build for the browser you are testing:
   - **Chrome / Chromium:** `bun run build` → load unpacked `dist/`. Signing the `.crx` needs a `private.pem` in the project root; run `bunx webpack --mode production` to build only `dist/`.
   - **Firefox:** `bun run build:firefox` → load `dist/manifest.json` via `about:debugging` (see [docs/firefox.md](docs/firefox.md))
4. Run tests: `bun test`

### Release builds (both stores)

Before a release, compile **both** packages from the same version:

```bash
bun test
bun run build          # add-remote-torrent-vX.Y.Z.zip (+ .crx)
bun run build:firefox  # add-remote-torrent-vX.Y.Z-firefox.zip
```

Chrome and Firefox share one codebase; the Firefox build rewrites the manifest (`background.scripts`, no `offscreen`, Gecko id / data-collection keys, `webRequest` + `webRequestBlocking`). Details: [docs/firefox.md](docs/firefox.md).

### Releases

Installable builds are published on [GitHub Releases](https://github.com/jgkme/Add-Remote-Torrent/releases). Maintainer-only bump/build/push steps live in **gitignored** local files (not in this README).

## Changelog

- **v0.4.67 (2026-12-30):**
  - **Fix (Advanced Add):** Keep percent-encoded characters in magnet and `.torrent` URLs intact, so tracker parameters and links containing `%` open and add correctly.
  - **Fix (clipboard):** Ignore the loose built-in `.torrent` pattern even when it was migrated from older settings, and honor it when you have rewritten that entry ([#73](https://github.com/jgkme/Add-Remote-Torrent/issues/73)).
  - **Security:** Show Advanced Add file-list errors as plain text and only accept `http(s)` and `magnet:` URLs from context-menu targets.
  - **Docs:** Link the Firefox Add-ons listing and document clipboard matching and site-access troubleshooting in the README.
  - **Chore:** Update build dependencies (`webpack`, `webpack-cli` 8, `@babel/core`, `postcss`, `glob`), pinned overrides, and GitHub Actions, and repair Dependabot updates for Bun.
  - **Build:** Chrome + Firefox release artifacts.
- **v0.4.66 (2026-12-08):**
  - **Fix / Feat:** Restrict clipboard auto-add to magnet and torrent URLs with duplicate suppression (#73), harden site-access permission requests with manual Extensions guidance (#75), and update dependencies.
  - **Build:** Chrome + Firefox release artifacts for `v0.4.66`.
- **v0.4.65 (2026-10-23):**
  - **Fix / Feat:** Add an option to auto-add a magnet or torrent URL as soon as it is copied, without opening the popup (#73).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.65`.
- **v0.4.64 (2026-10-14):**
  - **Fix / Feat:** Show Add Torrent on non-link download buttons, including M-Team, and fix Brave clipboard reads (#74, #73).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.64`.
- **v0.4.63 (2026-09-15):**
  - **Fix / Feat:** Fix Firefox qBittorrent 401: reuse SID cookies on Test Connection, drop WebUI warmup GET, rewrite moz-extension Origin for CSRF (#72).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.63`.
- **v0.4.62 (2026-09-10):**
  - **Fix / Feat:** Fix qBittorrent cookie login after Firefox restart: GET the WebUI origin first so reverse-proxy cookies are set, then login (#72).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.62`.
- **v0.4.61 (2026-09-07):**
  - **Fix / Feat:** Fix qBittorrent cookie login behind reverse proxies: do not re-POST auth/login when the API still returns 401 after a successful login (#72).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.61`.
- **v0.4.60 (2026-09-06):**
  - **Fix / Feat:** Fix qBittorrent cookie login expiry: re-authenticate and retry on 401/403 so the popup torrent list recovers without Test Connection (#72).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.60`.
- **v0.4.59 (2026-08-13):**
  - **Fix / Feat:** Fix on-page link catching when Chrome site access is specific sites only, not On all sites (#67).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.59`.
- **v0.4.58 (2026-08-12):**
  - **Fix / Feat:** Clarify ruTorrent private-tracker URL-add failures instead of dumping noty() JS into Recent Activity (#70).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.58`.
- **v0.4.57 (2026-08-10):**
  - **Fix / Feat:** Fix ruTorrent 401 by preferring browser session auth and only retrying Basic Auth after Unauthorized (#69).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.57`.
- **v0.4.56 (2026-08-08):**
  - **Fix / Feat:** Fix Chrome link catching when a stale <all_urls> content-script registration survives upgrades (#67).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.56`.
- **v0.4.55 (2026-08-08):**
  - **Fix / Feat:** Show Site access granted/missing per server (Options + Dashboard) with Grant access; link-catching site-access status (#66).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.55`.
- **v0.4.54 (2026-08-08):**
  - **Fix / Feat:** Private-tracker .torrent download via page session (fixes HTTP 403); ruTorrent Basic Auth for seedboxes; re-request host permissions on settings import (#66).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.54`.
- **v0.4.53 (2026-08-08):**
  - **Fix / Feat:** Fix ruTorrent crash when browser-session .torrent download fails (Buffer.from null / Received type object); clearer cookie/session Recent Activity errors for private trackers (#66).
  - **Build:** Chrome + Firefox release artifacts for `v0.4.53`.
- **v0.4.52 (2026-08-01):**
  - **Feat:** Advanced Add remembers your last tags, category/label, and download directory **per server** after a successful add.
  - **Fix:** Advanced Add tag prefill now uses the server profile `tags` field (with fallback for older `defaultTags` data).
  - **Feat:** Label→directory map applies when the dialog opens for the initially selected category, not only after you change the dropdown.
  - **Docs:** README product landing (badges, features, client list); GitHub topics and store homepage metadata.
  - **Chore:** Dependency updates (webpack, webpack-cli, postcss); `bun test` for confirmAdd defaults helpers.
  - **Build:** Generated release artifacts for `v0.4.52`.
- **v0.4.51 (2026-08-01):**
  - **Fix:** Choosing a download directory from the right-click context menu now also assigns the uniquely mapped category/label (qBittorrent and other category-aware clients). Ambiguous mappings (multiple categories → same path) are left alone. Thanks [@peter-fillmore](https://github.com/peter-fillmore) ([#64](https://github.com/jgkme/Add-Remote-Torrent/pull/64)).
  - **Build:** Release artifacts for `v0.4.51`.
- **v0.4.50 (2026-07-24):**
  - **Chore:** Dependency updates (webpack, Tailwind CSS, PostCSS, terser, and related build tooling).
  - **Security:** Transitive dependency overrides to clear `bun audit` findings.
  - **Build:** Release artifacts for `v0.4.50`.
- **v0.4.49 (2026-07-04):**
  - **Fix:** On-page link catching requests site access when enabled—works immediately without a browser restart ([#63](https://github.com/jgkme/Add-Remote-Torrent/issues/63)).
  - **Chore:** Babel 8 dev dependency bump.
  - **Build:** Release artifacts for `v0.4.49`.
- **v0.4.48 (2026-05-25):**
  - **Feat (qBittorrent):** **RSS Reader** — feeds, articles, double-click add, download rules on server; import feeds to extension auto-add.
  - **Feat:** Per-server delete torrent **with files** (qBittorrent, Transmission, Deluge, rTorrent).
  - **Build:** Release artifacts for `v0.4.48`.
- **v0.4.47 (2026-05-25):**
  - **Fix (MV3):** One background bundle—no broken lazy chunks; Options/Popup load correctly after reload.
  - **Fix (qBittorrent):** v5+ **start/stop** API for pause/resume after add.
  - **Feat:** Torrent status/actions in popup; dashboard per-server torrent list and filters (recent/active/all).
  - **Fix (Dashboard):** Server list and responsive manage-torrents layout.
  - **Build:** Release artifacts for `v0.4.47`.
- **v0.4.46 (2026-05-22):**
  - **Fix:** Per-server sessions for major non-qBittorrent clients (multi-profile safe).
  - **Feat:** Transmission completion notify; Flood/Porla richer adds; Synology API version + opt-in auto-resume.
- **v0.4.45 (2026-05-22):**
  - **Feat (qBittorrent):** `fetchMetadata` magnet file lists; Web API Basic auth; rotate/delete API key on server; global speed limits in popup (2.16+).
  - **Docs:** README and Options hints for auth and metadata APIs.
- **v0.4.44 (2026-05-22):**
  - **Feat (qBittorrent):** Options tools to **sync/import categories**, **sync tags**, and **sync default save path**; import `categories.json` locally with optional push via Web API.
  - **Feat (qBittorrent):** Popup **Search** provider using installed qBittorrent Search plugins (active server).
  - **Feat (qBittorrent):** Confirm-add **skip checking**, **sequential download**, **first/last piece priority**, **rename**, **free-space hint** (Web API 2.15.2+), and **metadata API fallback** for file selection.
  - **Feat (qBittorrent):** Web API **2.14+** add feedback (`added_torrent_ids`) and **add-time file priorities** for uploaded `.torrent` files.
  - **Fix (qBittorrent):** Search job ID matching, partial results on slow searches, host permission preflight, clearer sync/import errors.
  - **Security:** Escape search plugin names in Options.
  - **Docs:** FAQ for categories sync/import and qBittorrent Search.
  - **Build:** Generated release artifacts for `v0.4.44`.
- **v0.4.43 (2026-05-22):**
  - **Perf:** Lazy-load client API handlers (smaller service worker).
  - **Perf / Privacy:** Link-catching content script only when enabled in Options; preserved setting for existing users; optional host permissions unchanged (LAN/VPS/custom URLs still work).
  - **Fix:** `activeTab` clipboard quick-add; advanced dialog after service worker restart.
  - **Docs / Chore:** Privacy & store metadata; dev dependency updates.
- **v0.4.42 (2026-05-22):**
  - **Fix (Shortcuts):** Quick-add-from-clipboard has no default shortcut (was **Ctrl+Shift+V** / **⌘⇧V**, which blocked Chrome paste-without-formatting). Assign at `chrome://extensions/shortcuts` if wanted; clear the old **Ctrl+Shift+V** binding there after update if paste-without-formatting still fails ([#59](https://github.com/jgkme/Add-Remote-Torrent/issues/59)).
- **v0.4.41 (2026-05-13):**
  - **Fix (Synology Download Station):** Restore **SID-only** Web API auth like **v0.4.23** (no `enable_syno_token` / **SynoToken** on requests). Newer builds had added SynoToken flow; some DSM setups responded with API **105** or failed adds until reverted—validated against working **v0.4.23** behaviour.
  - **Fix / UX (Synology):** Clearer user-visible messages for common Synology API error codes (e.g. **105** permission).
  - **Feat / Fix (Diagnostics):** Persist **last connection error** per server for offline checks; dashboard **Show Details** lists it; failed adds append a short **technical hint** to “Last Action” / notifications when available.
- **v0.4.40 (2026-05-12):**
  - **Fix (qBittorrent):** Accept successful `auth/login` with an empty body or **HTTP 204** (Web API 5.2+), not only legacy `Ok.` text—fixes false “connection failed / CSRF” errors when username and password are correct.
- **v0.4.39 (2026-05-13):**
  - **Fix (qBittorrent):** Per-server cookie login sessions. A single shared session caused the second (and later) servers to skip `auth/login`, which produced HTTP 401 on the API and misleading prompts about Web API keys—especially noticeable with multiple profiles or qBittorrent 5.2+.
  - **Fix (qBittorrent):** Clearer unauthorized / connection-test copy: username/password and CSRF first; optional Web API key described only as a fallback when cookie access cannot reach the API.
- **v0.4.38 (2026-05-08):**
  - **Fix (Deluge):** Apply custom label/category after adding (Label plugin). Creates label if missing (`label.add`) and retries once to avoid Deluge 2.x timing issues.
- **v0.4.37 (2026-05-05):**
  - **Feat / Fix (qBittorrent):** Web API 2.14+ `torrents/add` JSON responses (including 202/409); legacy `Ok.` unchanged.
  - **Feat:** Optional qBittorrent Web API key (Bearer auth, v5.2+).
  - **Fix:** Auth vs network error messages on add; HTTP 401 hints on connection test.
  - **Feat:** Immediate server status check on startup; persist **Web API** version for qBittorrent.
  - **Fix:** Restore `.crx` signing by patching `crx3` for CommonJS `pbf` and pinning `pbf@3`.
  - **Chore:** Dev dependency updates (webpack, tailwind, postcss, terser, etc.).
- **v0.4.36 (2026-05-04):**
  - **Feat / Fix (qBittorrent):** Parse `torrents/add` JSON responses (Web API 2.14+) with legacy `Ok.` fallback.
  - **Feat:** Optional `qbittorrentApiKey` (Bearer auth) and clearer auth vs network errors.
  - **Feat:** Persist detected `webApiVersion`; run server status check on install/startup.
  - **Build:** More resilient packaging when `.crx` signing fails.
  - **Chore:** Dev dependency updates.
- **v0.4.35 (2026-04-13):**
  - **Fix (UI):** Fixed options/popup/confirm dialog scripts failing to run by loading them as ES modules (`type="module"`), so settings persist correctly and related UI flows work as expected.
- **v0.4.34 (2026-04-03):**
  - **Fix (Private Trackers):** Improved handling of on-page and context-menu torrent adds by downloading `.torrent` files in the browser (with cookies) whenever the request originates from a real page, even if the URL does not obviously look like a torrent link.
  - **Fix (Diagnostics):** Added clearer history entries and notifications when the extension cannot download a `.torrent` file and falls back to sending only the URL, making private-tracker failures easier to understand and debug.
  - **Docs:** Clarified options/help text for the "Always download .torrent files before sending to client" setting and recommended usage for private trackers without magnet links.
  - **Build:** Generated release artifacts for `v0.4.34`.
- **v0.4.33 (2026-03-15):**
  - **UX (Onboarding):** Added clearer guided empty states in popup/dashboard/options so first-time users know exactly where to configure their first server.
  - **UX (Clarity):** Reworked status/help copy in Confirm Add and popup empty results to be more human-readable and action-oriented.
  - **UX (Details View):** Improved dashboard "Show Details" behavior so server diagnostics are easier to read without dumping raw JSON noise into the main flow.
  - **UI Polish:** Added subtle button feedback and transition refinements across popup, dashboard, options, and confirm dialog.
  - **Performance:** Lazy-loaded `bencode` in the background path that parses `.torrent` file content, reducing initial service worker bundle pressure.
  - **Build:** Generated release artifacts for `v0.4.33`.
- **v0.4.32 (2026-03-14):**
  - **Performance (Popup):** Optimized popup rendering and interactions to feel snappier during repeated add/refresh/action workflows.
  - **UI Polish (Dashboard):** Refined dashboard rendering and spacing for better readability of server status and recent activity blocks.
  - **Interaction Consistency:** Standardized interactive controls and hover/active behavior to reduce jarring UI differences between views.
  - **Build:** Generated release artifacts for `v0.4.32`.
- **v0.4.31 (2026-03-14):**
  - **Roadmap Completion:** Closed hardening/roadmap gaps and moved previously partial implementations to production-ready behavior.
  - **Multi-Client Controls:** Implemented active torrent listing plus pause/resume/delete actions beyond qBittorrent, including Transmission/Deluge/rTorrent client flows.
  - **Compatibility (Synology):** Hardened Download Station authentication logic for broader token/SID compatibility across Synology setups.
  - **Settings Wiring:** Completed options wiring for force-start behavior, RSS manager controls, and search integration configuration.
  - **Stability & QA:** Ran full build/lint hardening and fixed integration regressions introduced by the roadmap expansion.
  - **Accessibility/UX:** Improved control sizing, interaction flow, and status messaging in high-frequency popup/dashboard actions.
  - **Build:** Generated release artifacts for `v0.4.31`.
- **v0.4.3 (2026-03-14):**
  - **Feature (Shortcuts):** Added extension keyboard commands for quick add from clipboard, toggle on-page link catching, and open popup action.
  - **Feature (Popup UX):** Added live active-server DL/UL speed display, active torrents list, and quick refresh.
  - **Feature (Popup Actions):** Added per-torrent pause/resume/delete controls (for clients with action support, currently implemented for qBittorrent).
  - **Feature (Progress):** Added transfer progress bars in popup and dashboard.
  - **Feature (Badge):** Added configurable badge modes (`links`, `speed`, `active_count`, `off`) and server-health color indicator.
  - **Feature (Add Flows):** Added batch add from multiline input and local `.torrent` upload via drag-and-drop/file picker.
  - **Feature (Clipboard):** Added clipboard inspection and optional auto-add on popup open.
  - **Feature (qBittorrent):** Added `Force Start` toggle in Confirm Add and server defaults.
  - **Feature (Rules):** Added label-to-directory mapping (`label=/path`) with confirm-dialog auto-fill and background fallback.
  - **Feature (Search):** Added Jackett/Prowlarr search integration in popup with one-click add from results.
  - **Feature (RSS):** Added RSS feed polling with regex filtering and auto-add support.
  - **Feature (Profiles):** Added per-server profile export/import in options.
  - **Compatibility:** Added Firefox build notes and Gecko manifest settings for easier cross-browser packaging.
  - **Build:** Regenerated extension artifacts for this release.
- **v0.4.26 (2026-03-14):**
  - **Chore (Release):** Bumped extension versions to `0.4.26` across `manifest.json` and `package.json` and generated fresh release artifacts.
  - **DevEx:** Added project Cursor skills for MV3 workflow, client handler consistency, issue triage, and release/version workflows.
  - **DevContainer:** Improved Bun setup reliability by exporting Bun paths in the container environment and hardening post-create installation checks.
- **v0.4.24 (2025-12-16):**
  - **Fix (rTorrent):** Fixed an issue where labels/categories selected in the advanced add dialog were not being applied to torrents. The background script now correctly checks both `defaultCategory` and `category` server configuration fields when determining the label to use.
- **v0.4.23 (2025-12-04):**
  - **Fix (Critical, rTorrent):** Fully resolved XML-RPC fault -506 ("Method 'get_free_disk_space' not defined") during server status checks and "Test Connection". Removed faulty call entirely.
  - **Feat (rTorrent):** Implemented complete `testConnection` stats compatibility: client version, torrent count (`download_list`), global download/upload speeds (`get_down_rate`/`get_up_rate`), `torrentsInfo` object for dashboard/popup display.
  - **Feat (rTorrent):** Added `getTorrentsInfo(serverConfig, hashes)` using per-hash `d.complete` RPC calls, enabling targeted download completion notifications.
  - **Refactor (rTorrent):** Added `parseNumberFromXmlRpcResponse` helper with robust DOMParser-based XML parsing for `<i4>`/`int` values.
- **v0.4.22 (2025-12-04):**

  - **Fix (rTorrent):** Suppressed 'get_free_disk_space' XML fault (-506) in testConnection; now optional with try-catch, logs warning, sets freeSpace=-1.

- **v0.4.21 (2025-12-04):**

  - **Feat (Options):** Added credential validation warning for ruTorrent on save. Warns if username/password empty (common cause of Unauthorized errors).

- **v0.4.20 (2025-12-03):**

  - **Fix (rTorrent):** Fixed labels not being applied when adding torrents. Improved XML-RPC hash list parsing in `getLatestTorrentHash` to reliably identify the newly added torrent for post-add operations like `d.custom1.set` (label).

- **v0.4.19 (2025-11-19):**
  - **Security:** Updated zip-a-folder and glob dependencies to address CVE-2025-64756 (command injection via -c/--cmd with shell:true in glob CLI).
- **v0.4.18 (2025-11-16):**
  - **Fix:** Corrected Options page client version display where some clients appeared as `vv5.1.2`.
  - **Docs:** Updated README to reflect the new Custom Link Catching Patterns UI and clarified sound notification behavior.
- **v0.4.17 (2025-11-15):**
  - **Fix:** Resolved a critical bug where custom link catching patterns were not being included in exported settings files. This ensures that custom URL patterns for torrent link detection are properly backed up and restored.
- **v0.4.16 (2025-11-14):**
  - **Feature:** Added comprehensive basic authentication support for reverse proxy setups. All client handlers now support basic auth headers for servers behind authentication gateways (Nginx, Apache, etc.).
  - **Feature:** Automatic credential extraction from URLs - URLs with embedded credentials (e.g., `http://user:pass@server.com`) are automatically parsed and configured.
  - **Enhancement:** Per-server basic auth configuration, independent of client authentication, providing flexible deployment options.
- **v0.4.15 (2025-11-14):**
  - **Chore:** Replaced deprecated `crx` package with `crx3` for CRX file generation, ensuring continued compatibility with Chrome Web Store requirements.
  - **Security:** Updated all dependencies to address security vulnerabilities, including the moderate severity issue in the `tar` package.
- **v0.4.14 (2025-09-20):**
  - **Feature:** Added sound notifications for success/failure, controlled from the Options page.
  - **Enhancement:** Improved sound system with programmatic beep generation and automatic detection of available sound files.
- **v0.4.13 (2025-09-20):**
  - **Fix (Critical):** Overhauled session management for qBittorrent and Deluge clients to be per-server, fixing major stability issues and race conditions in multi-server environments.
  - **Fix (Critical):** Corrected a bug in the Options page that prevented URL-to-server mapping rules from being edited.
  - **Fix (Security):** Patched a cross-site scripting (XSS) vulnerability on the dashboard page by implementing secure HTML escaping.
  - **Fix (Performance):** Improved the background server status check to use a concurrent queue, preventing performance issues when many servers are configured.
  - **Fix:** Hardened error handling for context menu creation.
  - **Refactor:** Improved the consistency and reliability of dynamic link detection.
- **v0.4.12 (2025-09-11):**
  - **Fix (Critical):** Resolved qBittorrent authentication issues that were causing "Failed to resume torrent" errors and dashboard "N/A" values. The `getBuildInfo` function now performs proper authentication before making API calls to `/api/v2/sync/maindata`, ensuring valid session data is returned for download/upload speeds and torrent counts.
  - **Fix:** Fixed dashboard display showing "N/A" for download speeds, upload speeds, and torrent counts on qBittorrent v5.0+ installations.
  - **Fix:** Added proper Referer and Origin headers for all qBittorrent API requests to ensure compatibility with reverse proxy setups.
  - **Enhancement:** Added debug logging to help diagnose API response data and authentication issues.
- **v0.4.11 (2025-09-11):**
  - **Fix (Critical):** Corrected a regression in the qBittorrent handler that caused a "404 Not Found" error when attempting to resume a torrent after adding it.
- **v0.4.10 (2025-09-11):**
  - **Fix (Critical):** Implemented a more robust `safeSendMessage` wrapper in the content script to finally resolve the "Extension context invalidated" errors that occurred on dynamic pages.
  - **Fix:** Corrected a `ReferenceError: onAlarm is not defined` in the background script, ensuring periodic tasks (like server status checks and completion notifications) now run correctly.
  - **Fix:** Hardened the server statistics handling logic to prevent "N/A" values from appearing for qBittorrent and other clients.
- **v0.4.9 (2025-09-11):**
  - **Internal:** This version was part of the iterative process to fix the critical bugs and was superseded by v0.4.10.
- **v0.4.8 (2025-09-11):**
  - **Fix (Critical):** Overhauled the "Download Complete" notification system to fix a major bug that caused notification spam. The system now intelligently tracks only torrents added _by the extension_ and sends a single notification upon completion.
  - **Fix:** Resolved an issue where qBittorrent servers would incorrectly display "N/A" for Torrents, DL Speed, and UL Speed in the popup and dashboard.
  - **Feature:** Added a new setting on the Options page to allow users to enable or disable the "Download Complete" notifications.
- **v0.4.7 (2025-09-10):**
  - **Feat(Notifications):** Added support for "Download Complete" notifications for qBittorrent, Transmission, Deluge, and rTorrent clients.
- **v0.4.6 (2025-09-10):**
  - **Fix(Dashboard):** The dashboard now correctly displays advanced server information for all supported clients.
  - **Feat(Dashboard):** Added a "Show More" button to each server card on the dashboard to help with debugging.
- **v0.4.5 (2025-09-10):**
  - **Enhancement:** Completed a comprehensive review of all API handlers to provide advanced information on the Dashboard. The following clients now report extended details:
    - **qBittorrent:** Version & Free Space, Global Speeds, Total Torrents
    - **Transmission:** Version & Free Space, Global Speeds, Total Torrents
    - **Deluge:** Version & Free Space, Global Speeds, Total Torrents
    - **rTorrent:** Version & Free Space
    - **Transmission:** Version & Free Space
    - **Deluge:** Version & Free Space
    - **rTorrent:** Version & Free Space
    - **Synology Download Station:** Version & Free Space
    - **QNAP Download Station:** Version
    - **uTorrent:** Version
    - **BiglyBT:** Version & Free Space
    - **Vuze (XML WebUI):** Version & Free Space
    - **Porla:** Version
    - **Hadouken:** Version
  - **Feature:** Added a new "Vuze (XML WebUI)" client type to support the modern, Transmission-compatible API.
  - **Fix:** Corrected a critical bug where the "context invalidated" error would spam the console on pages with dynamic content. The content script now handles this error gracefully.
  - **Fix:** Improved the `LinkMonitor` to more reliably detect torrent links on dynamic web pages (e.g., Telegram, Facebook) by re-scanning sections of the page when significant changes are detected.
  - **Fix:** Added the `dashboard` directory to the build process, resolving an `ERR_FILE_NOT_FOUND` error when trying to access the new Dashboard page.
- **v0.4.3 (2025-09-10):**
  - **Fix:** Added the missing "alarms" permission to the manifest file, which was causing the service worker to fail and preventing the periodic server status check from running.
  - **Fix:** Corrected a data-loss bug where editing and saving an existing server profile would unintentionally erase its stored status information (version, free space, online status).
- **v0.4.0 (2025-09-10):**
  - **Feature: Dashboard Page:** Added a new Dashboard page accessible from the popup, which displays the online/offline status of all servers, advanced client information (version, free space), and a log of the last 10 actions.
  - **Feature: Advanced Connection Testing:** The "Test Connection" feature now fetches and displays the client version and free disk space for qBittorrent, Transmission, and Deluge servers.
  - **Feature: Client-Specific Advanced Options:** Added a "Content Layout" dropdown in the "Confirm Add" dialog for qBittorrent, a "Bandwidth Priority" option for Transmission, and a "Move when Completed" option for Deluge, which appear contextually based on the target client.
  - **Feature: UI/UX Enhancements:**
    - Added client-specific setup hints to the options page.
    - Added instructional text for Tags, Categories, and Directories to guide users.
    - Added a Regex Helper section with examples to assist in creating custom link-catching patterns.
  - **Feature: Action History:** The extension now logs the last 10 success or failure messages for display in the dashboard.
  - **Feature: Periodic Server Status Check:** A background task now runs every 15 minutes to check the online/offline status of all configured servers.
  - **Fix:** Resolved a UI bug where the "Confirm Add" dialog would sometimes show a scrollbar on different screen sizes or scaling settings.
  - **Chore:** Updated project dependencies to the latest versions.
- **v0.3.21 (2025-09-06):**
  - **Fix:** Resolved a critical "Extension context invalidated" error that occurred during extension reloads. The content script now handles this expected error gracefully, preventing console errors on every page load and improving overall stability.
- **v0.3.20 (2025-09-06):**
  - **Fix:** Corrected a regression where the "URL-to-Server Mappings" feature was being ignored. The server selection logic now correctly prioritizes URL-based rules over context menu selections, restoring the expected automatic routing behavior.
- **v0.3.19 (2025-09-05):**
  - **Feature:** Overhauled the "Custom Link Catching Patterns" setting. It now features a user-friendly UI for adding, editing, and deleting individual regex patterns, replacing the old, single-string input.
  - **Feature:** Added two default patterns to catch common `.torrent` file links and `torrents.php` download links, improving out-of-the-box functionality.
  - **Migration:** Implemented a seamless, one-time migration for existing users. The old `linkmatches` tilde-separated string is automatically converted into the new array-based format, preserving all user-defined patterns.
- **v0.3.18 (2025-09-05):**
  - **Feature:** Added support for four new clients: BiglyBT, Flood, Porla, and an updated Elementum handler.
  - **Feature:** Added a new option to show download directories in the context menu. This allows for adding torrents to specific directories in one click.
  - **Fix:** Corrected a bug where the context menu would fail to update if a server had no download directories defined.
  - **Fix:** Added error handling to the content script to prevent "context invalidated" errors on dynamic pages.
- **v0.3.17 (2025-08-29):**
  - **Fix:** Implemented a comprehensive fix for uTorrent connectivity. The handler now correctly uses a user-configurable "Relative Path" for all API requests (including token fetching and connection testing), resolving errors for non-standard WebUI paths. The connection test now uses a more reliable `getsettings` check.
  - **UX:** The options page now auto-detects and separates the relative path if it's included in the main server URL for uTorrent clients, and the "Open WebUI" button in both the options page and the popup correctly constructs the URL using this path.
- **v0.3.11 (2025-08-19):**
  - **Feature:** Added an accessibility option to enable/disable text-based (visual) notifications for success or failure, providing an alternative to sound-based feedback.
- **v0.3.10 (2025-08-18):**
  - **Security:** Fixed multiple cross-site scripting (XSS) vulnerabilities in the options page where user-provided data was not properly sanitized before being rendered. This hardens the extension against malicious data injection in the URL mapping and tracker rules lists.
- **v0.3.9 (2025-08-18):**
  - **Fixed:** Resolved an issue where torrent links on a page were not being detected or intercepted due to a `ReferenceError` in the content script. On-page link catching should now work correctly again.
- **v0.3.8 (2025-08-16):**
  - **Feature:** Added the ability to specify a list of download directories per server and select one from a dropdown in the "Add Torrent" dialog.
- **v0.3.7 (2025-08-15):**
  - **Fixed:**
    - **ruTorrent:** Improved torrent file handling by always attempting to download the `.torrent` file content, even with incorrect `Content-Type` headers. This resolves upload issues with clients like ruTorrent that cannot access torrent URLs directly.
    - **Notifications:** Corrected all error notification titles to `Add Remote Torrent Error`.
- **v0.3.6 (2025-08-14):**
  - **Feature:** Added a "Report Issue" button in the popup to streamline bug reporting.
  - **Fixed:**
    - **ruTorrent:** Corrected URL construction logic to prevent 404 errors.
    - **uTorrent (Old):** Modified the API handler to support very old, token-less clients.
  - **Docs:**
    - Added a "Reporting Issues" section to the README with instructions for debugging.
    - Updated troubleshooting guide for ruTorrent and old uTorrent versions.
- **v0.3.5 (2025-08-13):**
  - **Fixed:**
    - **ruTorrent:** Corrected an issue where the server URL was not being constructed properly, causing connection failures.
    - **uTorrent:** Added a new "uTorrent (Old)" client type to support older versions of the uTorrent WebUI (e.g., v2.0.4) that do not support modern API features like setting labels or download directories.
- **v0.3.4 (2025-08-13):**
  - **Added:**
    - **WebUI Link:** The "Active Server Details" section in the popup is now a clickable link that opens the server's WebUI.
  - **Improved:**
    - **Dependencies:** Updated all project dependencies to their latest versions.
    - **Documentation:** Updated the README with a more compliant overview, a link to the Chrome Web Store, and a new Troubleshooting/FAQ section.
- **v0.3.3 (2025-08-13):**
  - **Added:**
    - **New Clients:** Added support for Hadouken, Tixati, Torrentflux, Vuze (HTML WebUI), Flood, Tribler, and BiglyBT.
  - **Fixed:**
    - **ruTorrent:** Corrected the handler to properly add torrents, addressing issues with URL construction, magnet link handling, and parameter submission based on official documentation and community implementations.
- **v0.3.2 (2025-08-12):**
  - **Added:** Client-Specific Feature Enhancements. This update introduces a wide range of new, client-specific options, giving users more granular control over how torrents are added to their servers.
- **v0.3.1 (2025-08-12):**
  - **Fixed:** qBittorrent paused state bug, Deluge response format, rTorrent reliability, CSS leaking, and link handling.
  - **Added:** ruTorrent support, add by icon click, open WebUI button, configurable download locations for Transmission.
- **v0.2.9 (2025-06-11):**
  - **Added:** Dynamic link monitoring, server-specific context menus, and debug settings.
  - **Fixed:** Click handling,
