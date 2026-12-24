# Changelog

All notable changes to this project will be documented in this file.

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)

## [Unreleased]

### Added

- **RDP apps**: the new **RDP app** mode opens a program published on a Windows server (RemoteApp) with an `.rdp` file that Frontdoor builds and signs at each download, so Windows can show who published it. Each app has its server, program name and an optional gateway, and decides whether to share the clipboard (on by default) and the local drives (off by default); printers, smart cards, ports and other devices are always off. The mode is available once a certificate and its key are configured with `RDP_SIGNING_CERT` and `RDP_SIGNING_KEY`; files are never served unsigned. Owners are notified when files cannot be signed and 30 days before the certificate expires. See `docs/rdp-apps.md` (#234).

## [1.9.0] — 2026-12-22

Frontdoor can now back itself up on a schedule, and deleting a group by mistake is harder to do and easier to undo: the confirmation shows what the deletion affects, the audit log keeps the full content of the group, and the groups of an app are managed without leaving the *Apps* page.

**Upgrading:** pull the new image, no configuration change; the database gets one new table at startup. Scheduled backups are off until an owner turns them on in *Customize → Maintenance → Backup*. The copies are not encrypted and use space on the data volume: copy the folder to another machine with your own tools.

### Added

- **Scheduled backups**: *Customize → Maintenance → Backup* can create a backup every day or every week, at a chosen time in the application time zone, and keep the latest 1 to 90 copies. Off by default. The files have the same format as a manual backup and are stored in `backups` next to the database (`/data/backups` in Docker, or `BACKUP_DIR`). Each copy is read back before older ones are removed. The page shows the last successful backup, the last error, the next one and the stored copies, which can be downloaded; a failure raises a notification for owners that closes with the next successful backup, and so does a cleanup that cannot remove the old copies. A backup missed while Frontdoor was stopped runs at startup, and a failed one is tried again after an hour, up to three attempts in all. Restoring a backup does not change the schedule; the page says so when it is off. ([#227](https://github.com/BuildBandits/frontdoor-oss/issues/227))
- **Impact of a group deletion**: the confirmation for deleting one or more groups lists direct members, linked local and Entra groups, the groups that include them and the assigned apps, and highlights the apps that would be left with no group. If the impact cannot be loaded, nothing can be confirmed. New endpoint `POST /api/groups/delete-impact`. ([#228](https://github.com/BuildBandits/frontdoor-oss/issues/228))
- **Deleted groups can be rebuilt from the audit log**: the `delete` event of a group stores its description, source, members, apps, linked groups and parent groups (all IDs, with names for up to 500 of each kind). It is written together with the deletion: if it cannot be saved, the group is not deleted. The entry is kept as long as the audit log (`log_retention_days`). ([#228](https://github.com/BuildBandits/frontdoor-oss/issues/228))

### Changed

- **App quick actions**: in *Admin → Apps* the order is now edit, groups, duplicate, delete, and the groups action opens the group selection dialog for that app instead of the *Groups* page, where an entire group could be deleted by mistake. The dialog shows the name of the app. Saving sends only the groups added or removed, so groups assigned by someone else in the meantime are kept, and the audit entry lists both. Read-only admins can no longer use this action. ([#229](https://github.com/BuildBandits/frontdoor-oss/issues/229))
- **New-release badge**: the footer badge now reads "Update available"; the version number is in its tooltip and in the banner under the top bar, which is unchanged.

### Removed

- **License text in the footer**: the footer now shows only the product name, the version and, when there is one, the new-release badge. Frontdoor is still released under the MIT license (see `LICENSE`).

## [1.8.0] — 2026-12-22

Owners and admins now see when a newer Frontdoor release is out. The Docker image is also safer: every build applies the latest Debian security updates and npm is gone, which clears the 40 fixable High findings (18 in Debian packages, 22 in npm's bundled `tar`) that the image scan reports on 1.7.2 (#224).

**Upgrading:** pull the new image, no configuration or database change. `npm`, `npx` and `corepack` are no longer in the image: if you run commands through npm inside the container, switch to the `node` form (see Changed). The server now contacts GitHub once a day to look for new releases; set `RELEASE_CHECK=off` to turn it off.

### Added

- **New-release notice**: when a newer Frontdoor release is out, owners and admins see a full-width banner under the top bar on every page and a "vX.Y.Z available" badge next to the version in the footer, both linking to the release notes. **Dismiss** hides the banner for 24 hours (per browser and per version); the footer badge stays until the upgrade. The server asks the public GitHub repository once a day (no token, no instance data sent; an error is retried after an hour). It runs only on images built from a release (`BUILD_CHANNEL=release`, set by the publish workflow), never on `:dev` images, and `RELEASE_CHECK=off` turns it off. Read-only admins and users never see it (#217).

### Changed

- **npm is no longer in the Docker image**: Frontdoor runs with plain `node`, so `npm`, `npx` and `corepack` are removed from the image. Commands that went through npm inside the container need the `node` form: to prewarm the avatar cache, use `docker compose exec -u frontdoor frontdoor node server/scripts/prewarmAvatars.js` instead of `npm run avatars:prewarm`. Running from source is not affected.

### Fixed

- **Scrollbars in dark mode**: the page now declares its `color-scheme`, so in dark mode the browser draws dark scrollbars and native controls (selects, date inputs) instead of light ones. Scrollbars are thin, with a gray thumb on a transparent track in both themes. The `scrollbar-gutter-stable` class used by the group detail lists now exists (Tailwind CSS 4 does not provide it), so those lists keep room for their scrollbar.

### Security

- **Image scanning**: CI now scans the built Docker image with Trivy (Debian packages and `node_modules`) and fails on High or Critical findings that have a fix available; every High and Critical finding is listed in the job summary. Triaged findings go in `.trivyignore.yaml`, each with a statement and an expiry date. A nightly `image-watch` workflow re-scans the published `:latest` and `:X.Y` images and opens, updates or closes one `security` issue, and a second one while the scan itself cannot run; it never rebuilds or publishes anything. Each GitHub release now carries a CycloneDX SBOM of its image. What to do when a check complains is in `docs/image-security.md` (#215).
- **Smaller image surface**: every image build now applies the Debian security updates published after the Node.js base image (the CI and publish workflows rebuild that layer on every run instead of taking it from the build cache), and drops npm, which Frontdoor never runs (its bundled `tar` carried 22 High findings).

## [1.7.2] — 2026-12-18

A security release. The Docker image moves to `node:26.15.1-bookworm-slim`, which fixes CVE-2026-143945 (Critical): memory corruption in `JSON.parse()` that a client can reach without signing in. **Everyone running the 1.7.0 or 1.7.1 image should upgrade.**

**Upgrading:** pull the new image, no configuration or database change. Running from source needs Node.js 24.24.0 or later on the 24 line, or 26.15.1 or later (`engines`).

### Security

- **Node.js 26.15.1 (CVE-2026-143945, Critical)**: the Docker image moves to `node:26.15.1-bookworm-slim` and the `engines` minimum on the 26 line to 26.15.1. Node.js 26 up to 26.15.0 corrupts memory in `JSON.parse()` on malformed, deeply nested JSON; the [Node.js advisory](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability) reports a working remote code execution exploit. Frontdoor parses JSON request bodies before authentication (`express.json()` on every route), so the Docker images of **1.7.0 (Node.js 26.13.1) and 1.7.1 (26.15.0) are affected**; 1.6.1 and earlier ran Node.js 24, which is not affected. Running from source on Node.js 24 is not affected either.
- **semver 7.8.6**: `jsonwebtoken` now resolves `semver` 7.8.6, which fixes a ReDoS in range parsing (GHSA-rfgr-cjwv-66j6). Frontdoor was not exposed: `jsonwebtoken` only checks fixed ranges against the running Node.js version, never input from requests.

## [1.7.1] — 2026-12-17

A security and maintenance release. The Docker image moves to `node:26.15.0-bookworm-slim`, which brings the Node.js security releases of 7 December 2026 (several High-severity fixes), and plugin webhooks are now protected against DNS rebinding. The Home search also finds apps by the text of their extended description, and icon cards in Admin → Icons keep a steady height when an icon is shared by many apps.

**Upgrading:** pull the new image, no configuration or database change. Running from source needs Node.js 24.24.0 or later on the 24 line, or 26.15.0 or later (`engines`).

### Added

- **Search in the extended description**: the Home search also matches the visible text of an app's extended description (HTML). Tag and attribute names in the markup do not match (#209).

### Fixed

- Admin → Icons: moving to the previous or next page now scrolls back to the top, so the new page's icons are in view.
- Admin → Icons: an icon shared by many apps no longer stretches its card and row. The linked-app list scrolls inside its box, and long slugs are cut short, with the full slug in the tooltip (#201).

### Security

- **Node.js security releases**: the Docker image moves to `node:26.15.0-bookworm-slim` and the `engines` minimums to 24.24.0 and 26.15.0, which carry the Node.js security releases of 7 December 2026 (several High-severity fixes, including a use-after-free, TLS client certificate validation and a denial of service).
- **helmet 9**: security headers now come from helmet 9.0.0; Frontdoor's Content-Security-Policy and defaults are unchanged (#208).
- **Plugin webhooks and DNS rebinding**: a backend webhook destination was checked by resolving its host once and then reached by `fetch`, which resolved it again. A host answering a public address to the check and a private one to the connection (DNS rebinding) could make Frontdoor deliver the event, with the plugin's `X-Frontdoor-Plugin-Secret` header, to a service on its internal network. The address is now checked inside the connection's own DNS lookup, IP literals are checked up front, redirects are still not followed and the 5-second limit covers the whole delivery. Failed deliveries report only the error code, not the address the host resolved to. Exposure was limited: the plugin platform is locked off in current releases, and webhook URLs are set by administrators and approved by the owner.

## [1.7.0] — 2026-11-26

Frontdoor now runs on Node.js 26 LTS: the Docker image moves to `node:26.13.1-bookworm-slim`, which also brings the Node.js security releases of 10 November 2026 (several High-severity fixes in `http`, `tls` and `http2`). Running from source keeps supporting Node.js 24. The group sync progress card now uses the Frontdoor colors.

**Upgrading:** the Docker image now runs on Node.js 26 LTS: pull the new image, no configuration or database change. Running from source needs Node.js 24.22.3 or later on the 24 line, or 26.13.1 or later (`engines`).

### Changed
- **Node.js 26 LTS**: the Docker image moves to `node:26.13.1-bookworm-slim` (Node.js 26 is Active LTS until October 2027 and supported until April 2029). Running from source still supports Node.js 24 until its end of life (April 2028), and CI tests both lines. `better-sqlite3` ships Node-API prebuilt binaries, so no native rebuild is needed (#186).
- **Group sync progress colors**: the progress card on Groups uses the Frontdoor palette (white or dark card, lime accent bar and icon, neutral text) instead of the light-blue info style, in both light and dark themes.

### Security
- **Node.js security releases of 10 November 2026**: the Docker image moves from Node.js 24.22.2 to 26.13.1, which includes the fixes for several High-severity issues in `http`, `tls` and `http2` (among them CVE-2026-123864, nested HTTP parser execution, and CVE-2026-126051, a remotely reachable TLS server crash). The 1.6.1 image and older do not have them. If you run from source, update to Node.js 24.22.3 or 26.13.1.

## [1.6.1] — 2026-11-26

**Sync groups** now shows how far it got: phase, users done out of the total, counters, elapsed time and an estimate of the time left, with a summary that stays on the page and survives a reload. This release also restricts CORS to the session check, hardens plugin and stored asset paths, keeps plugins locked after a restore, and publishes the Docker port on loopback only.

**Upgrading:** `docker-compose.yml` now publishes port 3001 on `127.0.0.1` only. Installations reached directly on the host IP, or through a proxy on another host, set `FRONTDOOR_BIND=0.0.0.0` (and `TRUST_PROXY=false` if no proxy is in front). Satellite pages on `CORS_ALLOWED_ORIGINS` origins can still call `GET /api/auth/me`, but no longer any other endpoint.

### Added
- **Group sync progress**: while **Sync groups** runs, Groups shows the current phase, users done out of the total with a progress bar, synced / not found / error counters, the elapsed time and an estimate of the time left. The summary stays on the page until closed instead of disappearing with the toast. A sync started before a reload, in another tab or by another admin is shown too, and its outcome still arrives if a proxy cuts the request off. New `GET /api/groups/entra/force-sync/status` endpoint (admin viewers, read-only admins included, who also see the sync errors); `POST /api/groups/entra/force-sync` accepts an optional `runId`, returns it with the summary, and answers `409` (`entra_sync_already_running`) while a sync runs. A sync that reports no progress for 5 minutes is abandoned, so a hung run cannot block the button until restart, and the Graph token request now times out after 30 seconds (#193).

### Changed
- **Docker port on loopback**: `docker-compose.yml` publishes port 3001 on `127.0.0.1` by default (`FRONTDOOR_BIND` to change it), so clients cannot bypass the reverse proxy.
- **`TRUST_PROXY` setting**: the number of reverse proxies whose `X-Forwarded-For` is trusted is now configurable (default `1`, as before). Set it to `false` when clients reach Frontdoor directly, or they can fake their IP and get around the rate limits.

### Security
- **CORS limited to the session check**: `CORS_ALLOWED_ORIGINS` now opens only `GET /api/auth/me`. Before, an allowlisted origin could read and change the whole API with the user's cookie (including the database backup), and requests that change data were accepted from it.
- **Plugin entry paths**: relative plugin entries containing `..` or encoded characters are refused, and removing a plugin bundle only deletes folders inside the plugin asset directory. Before, an admin could store an entry that made plugin deletion remove folders outside it.
- **Stored file names stay in their folder**: app icon, company logo and avatar file names read from the database are checked to be plain names inside their folder, so a crafted backup cannot make the public icon endpoint serve other files.
- **Restore keeps plugins locked**: restoring a backup always leaves the plugin platform switched off and every plugin unapproved, whatever the archive contains.

## [1.6.0] — 2026-11-10

Admin tables with Excel-style column filters: Apps, Users, Groups, the access log and the audit trail now share one table component with a funnel on each column, sorting, a **Columns** picker remembered per browser, and search inside long checklists; the log tables sort and filter in the database, across the whole period. App icons can be picked from the Media Library and shared between apps without copies, and the Media Library gets its own box in Maintenance. Modals keep `Ctrl+K` and scrolling to themselves, and the Docker image is pinned to a Node.js release that is not affected by Node2Shell.

**Upgrading:** no database or configuration change. Running from source needs Node.js 24.22.1 or later (`engines`). The Connection and Tags filters above the Apps table, the Role, Status and Personalization dropdowns in Users, the source switch in Groups and the Admin and Action dropdowns in the audit pages are replaced by column filters; the API keeps accepting the old single-value parameters. Each browser starts with the default columns.

### Added
- **Media Library icons in the app form**: in image mode, **Pick from Media Library** opens a searchable grid of the app icons already stored in the Media Library. The app links to the picked file instead of uploading a copy, so the same icon can be reused without duplicates. The Media Library lists every app that uses an icon, not only the app that uploaded it (the picker search finds an icon by any of those apps), and still refuses to delete an icon while any app uses it. The API accepts the new `iconAssetId` field on app create and update.

### Changed
- **Apps table: column filters, column picker, sorting and paging**: the Apps table in Admin is now built on a shared `DataTable` component using the headless TanStack Table library (`@tanstack/react-table` 9.3.1), as a pilot for the other admin tables. Each column header has a funnel filter: a "contains" box for App, Slug, Target URL and Description, and a checklist with **Select all** for Mode, Active, Tags and Groups. Filters on different columns combine, together with the search box and the "apps without groups" filter, and **Clear column filters** removes them all. The **Connection** and **Tags** filters above the table are replaced by the Mode and Tags column filters. A **Columns** button next to Previous / Next (above and below the table) shows or hides the optional Description, Tags, Groups and Sort order columns (hidden by default); the choice is remembered in the browser, and hiding a column also clears its filter and sort. Checklist options list every value in the catalog, not only the rows left by the search. Sortable headers expose `aria-sort`, an empty result shows a message instead of an empty table, and changing an app keeps the current page while a new filter, sort or page size goes back to page 1.
- **Users table**: the Users page is now a table on the same `DataTable` component as Apps. Columns: user (name, email and Entra or compose badges), role, status, groups and last sign-in, plus optional last activity, registration date, personalization and Microsoft Entra columns (hidden by default, shown with **Columns**). Role, status, groups, last sign-in, personalization and Entra have checklist filters that combine with the search box; they replace the Role, Status and Personalization dropdowns. Clicking a row (or its arrow) still opens the user detail under it, and "awaiting first sign-in" in the page summary now applies the last sign-in column filter and keeps the other column filters.
- **Groups table**: the Groups page is now a table on the same `DataTable` component. Columns: selection, group (name, description and default, composite or deleted-in-Entra badges), source, members, apps and linked groups, each with a filter (source with counts; members, apps and linked groups with "at least one" / "none") and sorting. The source switch above the list is replaced by the Source column filter. Bulk selection, **Select all filtered** (now including the column filters), the problem-groups shortcut and the group detail under a row work as before.
- **Access log, audit and plugin audit tables**: the three log tables use the same `DataTable` component in a new server mode, so sorting, column filters and paging run in the database and still cover every row in the period. Access log: sort by date, user, app or IP, with "contains" filters on user, app and IP. Audit: sort by date, admin, action or target, with checklist filters on admin, action and target type (listing only the values present in the period). Plugin audit: admin and action checklists and a "contains" filter on the plugin. The Admin dropdown on the audit page and the Admin and Action dropdowns on the plugin audit page are replaced by the column filters; search, period, rows and the audit event scope stay. The `/api/logs` and `/api/logs/audit` endpoints accept `sort` and `dir` (only whitelisted columns), `user_q`, `app_q` and `ip_q`, and `actions`, `target_types` and `target_q`; with `facets=1` the audit endpoint also lists the admins, actions and target types in the period (admins taken from the log, so removed users can be filtered too). In the "contains" filters and the log searches, `%` and `_` are matched literally.
- **Media Library in Maintenance**: Customize > Maintenance now gives the Media Library its own box, next to the app icon cache (half width each), with a short description, its own stats line (files, size and orphan entries whose file is missing) and an **Open media library** button. It replaces the small link that sat in the app icon cache stats line. `GET /api/branding/cache` also returns `mediaLibrary` (the library summary, with `totalFiles` and `totalBytes`).
- **Table filters: search and keyboard**: checklist filters with more than 10 values (for example many tags or admins) have a search box, and **Select all** acts on the values it shows. In the filter and **Columns** popovers, Tab past the last control or Shift+Tab before the first closes the popover and returns to its button. The funnel's accessible name says when the column is filtered instead of announcing a toggle button. ([#182](https://github.com/BuildBandits/frontdoor-oss/issues/182))
- **Back to top button**: the floating button now shows only the arrow, with "Top" as its tooltip and accessible name.

### Fixed
- **Ctrl+K in modals**: with a modal open, `Ctrl+K` (`Cmd+K` on macOS) focuses the modal's own search field instead of the search field of the page behind it. This covers the Microsoft Entra group import, add members, add apps and linked groups modals, the pre-onboarding modal and the visible apps list in Users. A modal without a search field leaves the page search alone.
- **Page scrolling behind modals**: while a modal is open, the page behind it no longer scrolls when you scroll inside the modal or past its end. The page keeps its scroll position and does not shift when its scrollbar is hidden. Nested modals (for example a confirmation over a form) restore scrolling only when the last one closes.

### Security
- **Node2Shell (CVE-2026-111497)**: the Brotli decoder bundled with Node.js before 24.22.1 has an out-of-bounds write that can lead to remote code execution, and Express 5 decompresses `Content-Encoding: br` request bodies by default, so any request could reach it. The published 1.5.2 image already runs Node.js 24.22.2 and is not affected. The Docker image is now pinned to `node:24.22.2-bookworm-slim` instead of the floating `node:24-bookworm-slim` tag, so a cached or stale base image can no longer slip in, and `package.json` `engines` requires Node.js `>=24.22.1`. If you run Frontdoor from source, or from an image built before 21 October 2026, update Node.js or pull the current image.
- **Development dependencies**: `minimatch` is forced to 11.0.4 through `overrides` (GHSA-g3hv-75wg-m249, denial of service via globparts amplification, pulled in by ESLint), `follow-redirects` moves to 1.16.2 (GHSA-mrwp-f3q8-3g9p, pulled in by axios on the Node.js side) and `zod` to 4.6.7 (GHSA-mrhx-c7xc-m3w5, pulled in by `eslint-plugin-react-hooks`). None of them ships in the runtime image or runs in the browser bundle, so production deployments are not affected.

## [1.5.2] — 2026-10-29

Fixes for the first code scanning results after the repository went public: HTML tags are stripped from group names and descriptions in linear time and can no longer be rebuilt from nested input, and app icon and media library files are always resolved inside their directory. The project now has a dedicated contact address, `frontdoor@buildbandits.com`.

**Upgrading:** nothing to change. A lone `<` without a closing `>` in a group name or description is now removed when the group is saved or synced from Microsoft Entra.

### Changed
- **Contact address**: conduct reports, trademark requests and private maintainer matters go to `frontdoor@buildbandits.com`, which replaces the placeholder addresses in CODE_OF_CONDUCT.md and TRADEMARK.md and the "contact a maintainer through GitHub" fallback in SECURITY.md. MAINTAINERS.md lists the current areas of each maintainer, and LICENSE names both maintainers as copyright holders.

### Security
- **Code scanning fixes**: group names and descriptions, and Microsoft Entra group names, are stripped of HTML tags in linear time and can no longer rebuild a tag from nested input such as `<<b>script>` (CodeQL: polynomial ReDoS and incomplete multi-character sanitization). Plugin asset path segments are trimmed without a backtracking regex. App icon and media library files are resolved only inside their directory, so a stored file name with path separators, for example from a crafted backup, is refused instead of reaching files elsewhere on disk.

## [1.5.1] — 2026-10-29

First public release. Docker images are published to GitHub Container Registry (`ghcr.io/buildbandits/frontdoor-oss`) for every release, the app links its admin pages and dialogs to the matching page of the web documentation, the README becomes a short entry point to that documentation, and dependencies get their latest patch and minor updates, including a fix for a `qs` advisory.

**Upgrading:** nothing to change. Instead of building the image, a Docker deployment can now pull `ghcr.io/buildbandits/frontdoor-oss:1.5.1` (or `:latest`).

### Added
- **Help links to the web documentation**: admin pages (Backup, Groups, Logs, Audit, Customize, Plugin docs), the Microsoft Entra group import and app dialogs, the personal menu and the browser homepage guide show a *Help* link to the matching page of the [web documentation](https://frontdoor.buildbandits.com/docs/), in the user's language. It opens in a new tab; `APP_DOCS_URL` in `src/config/appInfo.js` holds the base URL, and an empty value hides the links. ([#152](https://github.com/BuildBandits/frontdoor-oss/issues/152))
- **Docker images on GitHub Container Registry**: a published GitHub Release pushes `ghcr.io/buildbandits/frontdoor-oss` tagged `X.Y.Z`, `X.Y` and `latest`; every push to `main` updates `dev`.

### Changed
- **README**: shortened to an entry point (what Frontdoor is, quick start, stack, links). Installation, configuration, Microsoft Entra setup, API, satellite app authentication, upgrade and plugin details now live only in the [web documentation](https://frontdoor.buildbandits.com/docs/); `docs/plugins.md` points there too. ([#151](https://github.com/BuildBandits/frontdoor-oss/issues/151))
- **Dependencies**: `@azure/msal-node` 7.1.1, `dotenv` 18.0.9, `lucide-react` 1.61.0, `postcss` 8.5.31, `react-router` 8.5.0, `vite` 8.3.5 and `zustand` 5.0.16. ([#155](https://github.com/BuildBandits/frontdoor-oss/pull/155))

### Security
- **qs 6.17.1**: the `qs` dependency of `express` and `body-parser` moves from 6.16.0 to 6.17.1, which fixes an uncaught `TypeError` in `qs.stringify` with `arrayFormat: 'comma'` (CVE-2026-110816, denial of service). Frontdoor does not call `qs.stringify` itself.

## [1.5.0] — 2026-10-26

Support and Microsoft Entra lifecycle tools for admins: read-only impersonation of a user with a full audit trail, pre-onboarding of Entra users before their first sign-in, a notification center for what needs attention, and protection of the access given by Entra groups deleted in Entra. Group dialogs and lists get shared *All / Selected / Not selected* and source filters, filter menus are sorted alphabetically, and dependency updates fix advisories in `express`, `qs`, `body-parser` and `ip-address`.

**Upgrading:** the database migrates automatically. New optional settings: `IMPERSONATION_TIMEOUT_MINUTES` (default 30), `NOTIFICATION_RETENTION_DAYS` (default 30) and `ENTRA_DELETED_GROUP_POLICY` (`freeze` by default; `revoke` keeps the previous behaviour). Pre-onboarding needs the Microsoft Graph `User.Read.All` application permission with admin consent, also when `ENTRA_GROUP_SYNC` is off; nothing else changes in the Entra app registration.

### Added
- **Admin impersonation**: owners, admins and read-only admins can act as a regular user, read-only, to reproduce support issues. A reason is required, a banner shows on every page, and the session ends on stop, sign-out, admin session expiry or `IMPERSONATION_TIMEOUT_MINUTES` (default 30). App launches are blocked server side. Start, end, blocked changes and blocked launches are audited, and the Audit page can filter by session. ([#134](https://github.com/BuildBandits/frontdoor-oss/issues/134))
- **Notification center**: a bell in the top bar shows owners, admins and read-only admins what needs attention: users deactivated because they are no longer in Microsoft Entra, the first sign-in of accounts created in advance, Microsoft Entra sync errors, and imported Entra groups deleted in Entra. Each notification links to the page where it is handled; owners and admins can resolve it, and some resolve on their own. Read state is per admin; resolved notifications are kept `NOTIFICATION_RETENTION_DAYS` (default 30). ([#140](https://github.com/BuildBandits/frontdoor-oss/issues/140))
- **Entra groups deleted in Entra**: Frontdoor no longer drops the access they give silently, user by user, whether the group is imported or only linked into local groups. The deletion is detected (tenant catalog refresh, and before a user's memberships are synced, always confirmed by Microsoft Graph), the group is marked *Deleted in Entra* with a snapshot of its members, apps and linking groups, and admins are notified. By default the group is frozen: members keep their access until an admin converts it to a local group (members, apps and links kept), moves its apps to another group, unlinks or deletes it. `ENTRA_DELETED_GROUP_POLICY=revoke` keeps the previous behaviour, with snapshot and notification. A group restored in Entra is unflagged on its own. ([#141](https://github.com/BuildBandits/frontdoor-oss/issues/141))
- **Pre-onboarding of Entra users**: *Admin → Users → Pre-onboard users* searches the Microsoft Entra tenant and creates the accounts of people who have not signed in yet (up to 50 at a time), linked by object ID, in the default group and the chosen local groups, which are optional. A summary shows who was created and who was skipped (already in Frontdoor, not found in Entra). The Entra group sync covers these users too, the first sign-in completes the profile, and the action is in the audit log. Only accounts that exist in Entra can be pre-onboarded; the directory search needs the `User.Read.All` application permission, also when `ENTRA_GROUP_SYNC` is off. ([#138](https://github.com/BuildBandits/frontdoor-oss/issues/138))

### Changed
- **Filter menus in alphabetical order**: the options of the filter menus (users by role, status and personalization, audit and plugin audit by admin and action, apps by connection mode, media library by kind) are listed alphabetically in the current language, with *All* always first. Numeric menus (period, rows) and short fixed choices keep their order.
- **Selected groups filter in *Manage groups***: the dialog that assigns an app to groups has an *All / Selected / Not selected* filter, combined with the search, and the selected-groups counter opens the *Selected* view. Groups unchecked while a filtered view is open stay listed until the filter changes, so the selection can be reviewed and trimmed in one place. ([#137](https://github.com/BuildBandits/frontdoor-oss/issues/137))
- **Segmented filters for groups**: *Admin → Groups* filters by source with an *All / Local / Microsoft Entra* control that keeps the counts visible, and the *Import from Entra* and *Add linked groups* dialogs get the same *All / Selected / Not selected* filter as *Manage groups*, with the selected counter opening the *Selected* view. ([#143](https://github.com/BuildBandits/frontdoor-oss/issues/143))
- **Linked groups and members side by side**: the detail of a local group on *Admin → Groups* shows *Linked groups* and *Members* together instead of one at a time, so a composite group no longer opens on an empty *Members* list. Each box takes half of the height and scrolls on its own; when only one of them is empty, it shrinks to its message and leaves the space to the other one. ([#129](https://github.com/BuildBandits/frontdoor-oss/issues/129))

### Fixed
- **Problem groups notice**: clicking a group in *Groups without apps* or *Groups without members* on *Admin → Groups* did nothing visible when the group was on another page of the list or hidden by the source filter. The list is now filtered to that group, which opens.
- **Blank page with the development server**: since the dictionaries are loaded on demand, `npm run dev` showed a blank page because the browser refused the language file served by Vite. Production builds were not affected. The dictionaries are now imported without the JSON import attribute, which the tests add on their own.
- **Tour highlights the personal menu**: on desktop, step 6 of the Home tour sometimes left the opened personal menu under the dark overlay, because the highlight was measured before the menu had rendered (more likely on a busy Home). The highlight is now measured again whenever elements appear or disappear while the tour is open.

### Security
- **Impersonation cookie**: impersonation uses its own host-only cookie; the shared `frontdoor_token` cookie read by `shared-cookie` satellites is never changed, and the impersonation cookie is only used on requests from Frontdoor itself, so `shared-cookie` satellites and cross-origin session-check pages (CORS) keep seeing the admin, never the impersonated user.
- **Express 5.3.0**: `express` moves from 5.2.1 to 5.3.0, which brings patched `qs` (CVE-2026-2391, CVE-2026-82417, CVE-2026-82562: array limit bypasses and a denial of service in query string parsing) and `proxy-addr` (CVE-2026-90711). The same dependency refresh bumps `dotenv`, `uuid`, `concurrently`, `lucide-react` and `vite` to their latest patch or minor releases. ([#133](https://github.com/BuildBandits/frontdoor-oss/pull/133))
- **body-parser 2.4.0 and ip-address 10.7.5**: the lockfile picks up the patched `body-parser` (GHSA-27r3-jxmh-p828, high: denial of service via trailing bytes after a compressed request body) and `ip-address` (GHSA-rxp7-6hxx-x8q5, moderate: quadratic time on long IPv6 zone identifiers).

## [1.4.0] — 2026-10-09

Security hardening before the repository goes public (PKCE and browser-bound Microsoft sign-in, cross-site requests refused, stricter session tokens, images-only media, a hardened plugin platform), tools for oversized app icons (startup report and *Optimize icons* in the media library), a lighter and steadier frontend (branding loaded once, only the active language downloaded, no English flash on load, accessible dialogs) and many fixes from a full repository review.

**Upgrading:** the database migrates automatically. With Docker, `docker-compose.yml` now loads the whole `.env` (`env_file`, Docker Compose 2.24 or later): values listed under `environment` keep their precedence, but review `.env` for variables you did not mean to apply. No change is needed in the Entra app registration.

### Added
- **Optimize icons from the media library**: *Admin → Media library* lists the app icons larger than 200 KB and, for administrators who can edit apps, offers *Optimize icons*: every large PNG, JPEG or WebP icon wider or taller than 256 px is shrunk to at most 256 px in the browser and saved on its app, so each change is in the audit log. SVG icons and icons already at 256 px are listed but left as they are. `GET /api/media-assets/large-icons` returns the list. ([#94](https://github.com/BuildBandits/frontdoor-oss/issues/94))
- **Large icons reported at startup**: the startup log lists the app icons in use that are larger than 200 KB (name, size and, for PNG, pixel size; up to 20), or says that all icons are under the limit, so oversized icons can be found and uploaded again. ([#94](https://github.com/BuildBandits/frontdoor-oss/issues/94))
- **Filter groups by source**: *Admin → Groups* has a *Source* filter (All, Local, Microsoft Entra, each with its count) that works together with the search; the *default* group counts as local. ([#95](https://github.com/BuildBandits/frontdoor-oss/issues/95))
- **Sign-ins hidden in Audit**: administrator sign-in events are hidden by default on *Audit*, so the list shows actual changes; *Show sign-ins* brings them back and the choice is remembered in the browser. `GET /api/logs/audit` accepts `exclude_target_types` (comma-separated) so pagination counts stay correct. ([#92](https://github.com/BuildBandits/frontdoor-oss/issues/92))

### Changed
- **Smaller *Apps* and *Groups* page code**: `Admin.jsx` and `AdminGroups.jsx` (about 1,860 and 1,920 lines) are split into components under `src/pages/apps/` (filter bar, table, app form, group assignment) and `src/pages/groups/` (group detail panel and the create, Entra import, members, linked groups and apps dialogs); behavior is unchanged. The default group ID is defined once in `shared/groups.js`. ([#84](https://github.com/BuildBandits/frontdoor-oss/issues/84))
- **Only the active language is downloaded**: the English and Italian dictionaries are separate chunks loaded on demand, so the main bundle drops from about 216 kB to 66 kB (61 kB to 17 kB gzipped) and a page downloads only the language it shows; switching language loads the other one on the fly. Avatars and the tag input now follow the default language instead of always falling back to English. ([#84](https://github.com/BuildBandits/frontdoor-oss/issues/84))
- **Shared confirm dialog and date formatting**: the confirmation dialog state used by seven admin pages is one hook (`useConfirmDialog`), and the dialog falls back to the standard *Confirm*, *Cancel*, *Close* and *Please wait* labels. Dates in *Users*, *Logs* and the media library use one formatter (`formatLocalDateTime`). In the media library the *deleted* notice now stays visible after the list reloads. ([#84](https://github.com/BuildBandits/frontdoor-oss/issues/84))
- **One shared branding store**: branding is loaded once per page load and shared by every page, the layout, the color scheme, the document language and the plugin host (it was fetched up to four times per page). The last branding seen is kept in the browser, so pages render in the default language from the first paint; on the very first visit a neutral loading indicator is shown until the language is known, instead of English texts that switch a moment later. Saving in *Customize* updates every open view at once. The hidden login page and plugins still wait for the server's answer, never only the cached copy. ([#84](https://github.com/BuildBandits/frontdoor-oss/issues/84), [#119](https://github.com/BuildBandits/frontdoor-oss/issues/119))
- **Accessible dialogs**: every dialog (confirmations, app info, and the dialogs in *Apps*, *Groups*, *Users* and *Plugins*) now uses one shared component with dialog semantics, a labelled title and close button, focus moved into the dialog, kept inside it and given back on close. In *Groups*, closing with the backdrop or the X now asks first when there are unsaved changes, as Escape already did; confirmations start with the focus on *Cancel*. ([#83](https://github.com/BuildBandits/frontdoor-oss/issues/83), [#84](https://github.com/BuildBandits/frontdoor-oss/issues/84))
- **Dark mode and polish**: light-only badges, notices and the mobile menu user card get dark variants; long app descriptions show lists, paragraphs and headings with proper spacing, and links opening a new tab get `rel="noopener noreferrer"`; *Customize* asks before leaving the page with unsaved changes; the page-loading text follows the user's language. ([#83](https://github.com/BuildBandits/frontdoor-oss/issues/83))
- **Real access-control tests**: new end-to-end tests check app visibility and opening through the real routes for direct, nested and Entra-linked group members and outsiders, inactive apps and users, and admin-only endpoints; others cover startup configuration checks, Dev Login being refused in production, logout clearing the cookie and SVG sanitizing. ([#88](https://github.com/BuildBandits/frontdoor-oss/issues/88))
- **CI and repository hygiene**: CI runs with a read-only token, fails on high-severity vulnerabilities in production dependencies (`npm audit --omit=dev`), has job timeouts and no longer cancels runs on `main`; Dependabot also tracks the Docker base image. `package.json` is marked private, unused packages (`clsx`, `@types/react`, `@types/react-dom`) and stale overrides are removed. `.gitignore` covers every `.env.*` file except the examples, local tool folders and coverage. Tests no longer pick up settings from the developer's shell or `.env`. ([#86](https://github.com/BuildBandits/frontdoor-oss/issues/86))
- **Docker: `.env` reaches the container**: `docker-compose.yml` now loads the whole `.env` file (`env_file`, optional, Docker Compose 2.24 or later), so variables documented for Docker but missing from the compose list — `CORS_ALLOWED_ORIGINS`, `TIMEZONE`, `BACKUP_MAX_UPLOAD_MB`, `JWT_ISSUER`, the avatar cache TTLs — now take effect. Every value already listed under `environment` keeps its precedence, so existing installations behave as before; review `.env` for variables you did not mean to apply. ([#85](https://github.com/BuildBandits/frontdoor-oss/issues/85))
- **Smaller, hardened Docker image**: frontend-only packages (React, React Router, Zustand, lucide-react, dnd-kit, axios, clsx) moved to `devDependencies`, so they are no longer shipped in the runtime image; the image has its own `HEALTHCHECK` and OCI labels; the compose service runs with `no-new-privileges`; the entrypoint changes ownership only of files under `/data` that need it instead of the whole volume at every start; the build context leaves out local data, WAL files, docs and security notes. CI now also validates the production compose file. ([#85](https://github.com/BuildBandits/frontdoor-oss/issues/85))

### Fixed
- **Labelled row actions**: the *Apps* table switch, edit, delete and groups buttons and the group name editor's save and cancel buttons have accessible names, so screen readers no longer announce them as just "button". ([#84](https://github.com/BuildBandits/frontdoor-oss/issues/84))
- **Audit pages search and errors**: on *Audit* and *Plugin audit* the search now waits for typing to pause (it sent one request per keystroke), only the latest response updates the list, and a failed load shows an error with *Try again* instead of an empty log. The stale-response guard used by *Groups*, *Users*, *Logs* and the media library is now one shared hook. ([#84](https://github.com/BuildBandits/frontdoor-oss/issues/84))
- **Backend fixes from the repository review**: log pages and the retention purge get `created_at` indexes on `access_logs` and `rbac_audit_logs`; the bulk import validates slugs, refuses tags that are not a list (a string was split into single letters) and records its changes in the audit log as *API key*; the user detail lists every group that grants access, including those reached through Entra links; linking a group that is already linked as an Entra group is refused as intended; a group description sent as `null` clears it instead of failing with 500; changing only an app's mode re-checks its URL, and an app name cannot be emptied; demo apps are seeded only on a new installation, not again after every app was deleted; restoring the demo apps no longer overwrites a real app that uses the `demo`, `dashboard` or `docs` slug. ([#81](https://github.com/BuildBandits/frontdoor-oss/issues/81))
- **Admin pages no longer mix up responses**: expanding rows quickly in *Groups* and *Users* could show (and act on) the previous row's details under the new one; searching in *Logs* and the media library sent one request per keystroke and an older answer could overwrite a newer one. Only the latest response is now applied, details are cleared when switching rows, and searches wait for typing to pause. ([#82](https://github.com/BuildBandits/frontdoor-oss/issues/82))
- **Failures are shown instead of empty pages**: a failed load in *Home* and *Logs* now shows an error with *Try again* instead of an empty list, *Apps* no longer shows its loading placeholder forever, and the backup export progress stops with an error when the progress stream fails instead of waiting forever. ([#82](https://github.com/BuildBandits/frontdoor-oss/issues/82))
- **Back to the page you were on after signing in**: when a session expires (or a link is opened while signed out), the sign-in now returns to that page, also through the Microsoft sign-in; only same-origin paths are accepted. A corrupted cached profile in the browser no longer leaves a blank page, and read-only admins no longer see install, edit, test and delete controls on *Plugins*. ([#82](https://github.com/BuildBandits/frontdoor-oss/issues/82))
- **Documentation matches the code**: the README API table lists every endpoint (about 45 were missing) with the right access level (`/api/branding` and app icons are public); the configuration table documents `NODE_ENV`, `TIMEZONE`, `JWT_ISSUER`, the rate-limit variables, `COMMIT_SHA` and the real defaults of `FRONTEND_URL` and `AZURE_REDIRECT_URI`; the cross-origin example reads `{ user }` from `/api/auth/me`; UI labels are quoted in English; retention, the startup log and the icon limits are described as they are. FEATURES.md no longer mentions in-memory OAuth state, soft-deleted apps or JSON backups, and lists every admin page; the plugin guide says the platform is locked off and uses the real permission names; SECURITY.md points to GitHub private vulnerability reporting. ([#87](https://github.com/BuildBandits/frontdoor-oss/issues/87))
- **Faster, lighter Microsoft Entra sign-ins**: every Microsoft sign-in used to page through all groups of the tenant and rewrite each of them. The tenant-wide group catalog is now refreshed at sign-in at most once every `ENTRA_TENANT_REFRESH_MINUTES` (default 360) per server process, concurrent sign-ins share one refresh, and force sync still refreshes it every time; catalog rows are rewritten only when a group's name or description changes, or once a day. Graph calls retry throttling and temporary errors (429/503/504) as Graph asks (`Retry-After`, at most 4 attempts) and every outbound Graph, avatar and Gravatar request has a timeout, so a slow service can no longer hold up a sign-in. Force sync loads imported groups once instead of once per user, and Entra timestamps use the same format as the rest of the database. ([#80](https://github.com/BuildBandits/frontdoor-oss/issues/80))
- **Avatar lookups**: the sign-in passed the Microsoft ID under the wrong key, so the profile photo was looked up by email; and a fresh Gravatar avatar triggered a Microsoft Graph call on every request. Both fixed. ([#81](https://github.com/BuildBandits/frontdoor-oss/issues/81))
- **Lighter Home with large icons**: every app icon was decoded at its full size even though it is shown at a few dozen pixels, and *Home* shows every app at once, so a few large icons could use hundreds of MB. Icons are now loaded and decoded only when they are about to be visible, and PNG, JPEG and WebP icons are shrunk in the browser to at most 256 px before upload (larger source files are therefore accepted and reduced instead of refused). Existing large icons keep their size until they are uploaded again. ([#94](https://github.com/BuildBandits/frontdoor-oss/issues/94))
- **App cards all have the same height**: on *Home*, cards without tags or description (for example a single card on the last row) were shorter than the others. Cards now always reserve one line for the title, two for the description and one for the tags (up to three, then *+N*), so every card in the grid has the same height. ([#100](https://github.com/BuildBandits/frontdoor-oss/issues/100))
- **Apps list keeps its page after a save**: editing an app on page 5 of *Apps* and saving it sent the list back to page 1, because reloading the apps rebuilt the tag filter even when no tag had changed. The page is now reset only when a filter actually changes. ([#93](https://github.com/BuildBandits/frontdoor-oss/issues/93))
- **Large icons no longer crash the server**: saving an app with a very large icon (a few MB) could exhaust the Node.js memory and restart the container, because SVG sanitizing builds a full document in memory and grows faster than the file. App icons are now limited to 1 MB (SVG 512 KB) and the branding logo to 2 MB (SVG 512 KB); the size is checked before any decoding or parsing (`413 icon_too_large` / `logo_too_large`), and the app form and *Customize* refuse oversized files before uploading them. ([#91](https://github.com/BuildBandits/frontdoor-oss/issues/91))
- **Backups no longer block the database**: while a backup was being exported, sign-ins, access tracking and audit writes could fail (and audit or access rows were lost) because rows were streamed over the shared database connection. The export now reads from a separate read-only connection inside one transaction, so writes continue normally and every table in the archive comes from the same point in time. ([#79](https://github.com/BuildBandits/frontdoor-oss/issues/79))
- **Unknown API routes** return a JSON `404 not_found` instead of the web app page. ([#78](https://github.com/BuildBandits/frontdoor-oss/issues/78))

### Security
- **Plugin platform hardened before unlocking** (the platform is still locked off): plugin approval can no longer be set through create, import or update, only with the owner-only approve/revoke actions; only the entry files of enabled, approved plugins are served and the public runtime manifest no longer exposes backend details; plugin webhooks resolve their host and refuse private, loopback, link-local, CGNAT and IPv6 local destinations, do not follow redirects and report generic errors; plugin create, import, update and delete are recorded in the audit log. The Docker build accepts the `VITE_FRONTDOOR_PLUGIN_*` build arguments. ([#90](https://github.com/BuildBandits/frontdoor-oss/issues/90))
- **Icons and media served as images only**: app icons now accept only PNG, JPEG, GIF, WEBP, BMP, AVIF, ICO or (sanitized) SVG; other files are rejected with `icon_unsupported_type`. The media library takes the served type from the stored file's extension instead of the type recorded at upload, and sends anything that is not an image as a download. ([#77](https://github.com/BuildBandits/frontdoor-oss/issues/77))
- **Cross-site requests refused**: API requests that change data with the session cookie must come from Frontdoor itself (`Sec-Fetch-Site: same-origin`) or from an origin in `FRONTEND_URL` / `CORS_ALLOWED_ORIGINS`; others get `403 cross_site_request`. Requests authenticated with a bearer token or an API key are not affected. Backup check and restore require a binary content type (`application/octet-stream` or gzip). ([#78](https://github.com/BuildBandits/frontdoor-oss/issues/78))
- **Stricter session tokens**: API sessions accept only HS256 tokens with the Frontdoor issuer and no audience, so short-lived SSO tokens for apps cannot be used as sessions. Existing sessions keep working. ([#78](https://github.com/BuildBandits/frontdoor-oss/issues/78))
- **Safer account linking at sign-in**: a Microsoft sign-in is linked to an existing account by email only when that account has no Microsoft identity yet, or when its previous identity no longer exists in Microsoft Entra; otherwise the sign-in is refused with *account_conflict*. When `AZURE_TENANT_ID` is a tenant ID, tokens from other tenants are refused. ([#78](https://github.com/BuildBandits/frontdoor-oss/issues/78))
- **Logout always clears the session**: the page waits for the server to clear the cookie before going to the login page. ([#78](https://github.com/BuildBandits/frontdoor-oss/issues/78))
- **PKCE and browser-bound sign-in**: the Microsoft sign-in now uses PKCE (S256), and the `state` is tied to the browser that started it with a short-lived httpOnly cookie, so a sign-in callback cannot be completed in another browser. The verifier is stored with the pending state (new nullable columns in `auth_pending_states`). No change is needed in the Entra app registration; sign-ins already in progress during the upgrade still complete. ([#89](https://github.com/BuildBandits/frontdoor-oss/issues/89))
- **No personal data in server logs**: sign-ins and the startup owner promotion log the user ID only. ([#78](https://github.com/BuildBandits/frontdoor-oss/issues/78))

## [1.3.2] — 2026-10-08

Readable audit trail (events described in a sentence, names instead of IDs, changed fields as old → new, copyable raw JSON, compact dates), interface text and API errors fully translated with stable error codes, and fewer database writes: saves that change nothing are skipped and the Microsoft Entra sync applies only membership changes.

### Added
- **Website link in the footer**: the product name in the footer links to the Frontdoor website (frontdoor.buildbandits.com).
- **Readable audit details**: the *Details* column of *Audit* and *Plugin audit* now describes each event in a sentence (e.g. *Added 2 members to Finance*), lists changed fields as `old → new` and shows users, groups and apps by name instead of by ID. Actions and targets get readable labels, with the raw value on hover. Each row has *Copy JSON* and *Show JSON* for the stored payload. Audit rows now keep a snapshot of the names involved (`details.refs`), so they stay readable after an entity is renamed or deleted; older rows use the current names returned by `GET /api/logs/audit` (`refs`). The column is no longer hidden on narrow screens, and dates are shown as `YYYY-MM-DD, HH:MM:SS` in the viewer's time zone (they were always formatted in Italian by the server). ([#72](https://github.com/BuildBandits/frontdoor-oss/issues/72))

### Changed
- **Simpler footer**: a single line, *Frontdoor v1.3.x · Licensed under MIT license*, with the product name linking to the website. The commit hash and the "open source software" note are no longer shown; the commit is still recorded in backups when `COMMIT_SHA` is set at build time.
- **Raw database export under Advanced options**: on the backup page, *Download database file (.db)* moved into an *Advanced options* section that is closed by default, so the regular backup is the only prominent download. The raw copy is meant for upgrade rehearsals and manual recovery and cannot be restored from the page.
- **Error codes on every API error**: error responses now carry a stable snake_case `code` next to the unchanged `error` text (for example `{ "error": "App not found", "code": "app_not_found" }`), and fallback server errors return readable text such as *Failed to update branding* in `error` instead of the bare code. The admin pages translate these codes, so validation and server errors appear in the interface language instead of in English.
- **Translated plugin package review**: the checks, warnings and archive errors shown when reviewing or importing a plugin package are now translated.
- **Access log dates follow the interface language**: the access log formats timestamps in the browser with the interface locale instead of using the Italian date the server returned.

### Fixed
- **No-op saves no longer write or audit**: saving an app, a group, a user role or status, a customization form or a plugin approval without changing anything no longer rewrites the row, bumps `updated_at` (which also reloaded the app icon for everyone) or adds an audit row. App updates now write only the columns that changed, and app and group updates record a `from → to` diff of the changed fields instead of the submitted values. App transfers between groups that move nothing are not audited.
- **Audit rows in the same second** are now listed newest first.
- **Less personal data in sign-in audit rows**: administrator sign-ins no longer copy the email address and Microsoft ID into the audit details; the user is identified by the actor.
- **Fewer database writes when nothing changed**: saving data now writes only what actually changed, instead of deleting and re-inserting or rewriting values that were not touched.
  - *Microsoft Entra sync* (at sign-in and in force sync) no longer deletes all of a user's imported-group memberships and cached Entra memberships to add them back: it removes only the groups the user left and adds only the new ones, so the *added/removed* counts in the logs are real changes. Imported groups are renamed only when Entra reports a different name or description, re-importing an unchanged group is counted as skipped, and a user already marked as missing from Entra is not marked again.
  - *User preferences* (own and from *Admin → Users*) write only the fields whose value changed; saving the same favourites or app order no longer moves their timestamps or `updated_at`.
  - *Customization* saves with no changes no longer rewrite the settings row or add an empty audit row.
  - *Bulk app import* (`POST /api/apps/bulk`) writes only the changed columns of existing apps and reports apps with nothing to change as `unchanged`, so automation runs no longer mark every app as modified and reload every icon.
  - *App icons* and *avatars*: sending the same image again keeps the stored file instead of writing a new copy.
  - *Plugins*: saving or re-importing a plugin keeps its backend secret (the API never returns it, so clients could not send it back) and its enabled state when they are not supplied, and keeps the approval while the code, entry, permissions, roles and backend settings are unchanged; re-importing the same module reuses the stored bundle.
  - *Startup* no longer rewrites every user and the settings row to backfill defaults; only rows still missing a value are updated.
- **Bulk group delete** now also removes the deleted groups' linked Entra groups (as single delete already did) and reports each group's real source.
- **Home tour on desktop**: the *Find the menu button* step, which points at the mobile hamburger button, was also shown on desktop where that button does not exist. It is now mobile-only, like the *Reorder the cards* step is desktop-only.
- **Pages opened already scrolled down**: following a link from a scrolled page (for example *Open backup page* in *Customize → Maintenance*) kept the scroll position, so the new page opened halfway down. Route changes now start at the top; links to a `#section` and back/forward navigation are unchanged. The *Open backup page* button also gets dark-mode colours.
- **Empty pagination and Refresh buttons**: the *Previous*, *Next* and *Refresh* labels used by the admin lists and plugin pages were missing from the translations, so those buttons showed only an icon.
- **Hardcoded interface text**: a few labels were written directly in the code, in one language only: the *Local*/*default* group badges and the *Skip* button in the app group picker, the *at* in "saved on … at …" dates, avatar descriptions, the app count on tag groups ("1 app"/"5 apps"), page summaries in the apps, groups, users and access log lists, plugin confirmations and notices, and the Home banner defaults on the Customize page. They now come from the English and Italian dictionaries.
- **App list sorting**: sorting apps by name in the admin list always used Italian collation; it now follows the interface language.
- **Plugin form showing "none"**: editing a stored plugin with no permissions or roles filled those fields with the word "none", which was then saved as a permission or role.
- **Backup page spacing**: the passphrase help text no longer touches the *Download backup* button when the export card is full; the download buttons keep a minimum gap while still sitting at the bottom of the card.

## [1.3.1] — 2026-10-07

Backup and restore overhaul (streamed `.tar.gz` format with schema and app metadata, check before restore, atomic and version-aware restore, optional encryption, raw database export and an upgrade rehearsal script), automatic deactivation of users removed from Microsoft Entra, search in the Visible apps list and a local Docker demo without Entra.

### Added
- **Richer backups**: backup archives now record the Frontdoor version, commit, Node.js and SQLite versions that produced them, and the database schema (`CREATE TABLE`/index SQL) alongside the rows, so an exact copy of the source database can be rebuilt to rehearse upgrades. Plugin package files (`PLUGIN_ASSET_DIR`) are now included and restored. Archives from earlier versions still restore; folders missing from an older archive are left untouched.
- **Safer restore**: restoring a backup created by a newer Frontdoor version now asks for confirmation (HTTP `409 backup_from_newer_version` unless `?allowNewer=true`). Files are written to staging folders before the database transaction and swapped in only after it commits, so a failure leaves both database and files unchanged. The result reports skipped columns, archive tables this version does not have, tables missing from the archive (left unchanged), an `integrity_check` / `foreign_key_check` of the restored database, and whether the signed-in owner still exists; the page reloads in place when the session survives and asks to sign in again otherwise.
- **Check a backup before restoring**: *Customize → Maintenance* has a **Check backup** button (`POST /api/backups/verify`) that reads the selected archive without changing anything and shows when and by which Frontdoor version and commit it was created, the installed version, tables and rows, files per folder, and any columns or tables that a restore would skip or leave unchanged.
- **Backup privacy**: exports can leave out access and audit logs (kept on the target when restored) and can be encrypted with a passphrase of at least 12 characters (AES-256-GCM, scrypt key derivation, `.tar.gz.enc` file). Encrypted archives need the passphrase to be checked or restored; it is sent in the `X-Backup-Passphrase` header, never in URLs or logs. The maintenance page warns that backups contain personal data.
- **Raw database export**: *Download database file (.db)* on the maintenance page (`GET /api/backups/database`, owner only) returns a consistent copy of the SQLite file made with `VACUUM INTO` while Frontdoor keeps running, optionally encrypted with the same passphrase scheme (`.db.enc`). New `npm run backup:decrypt -- <file.enc>` decrypts backups and database exports outside Frontdoor, reading the passphrase from `FRONTDOOR_BACKUP_PASSPHRASE`.
- **Upgrade rehearsal script**: `npm run backup:rehearse -- <file>` takes a backup (also encrypted) or a raw database export, rebuilds the source database from the schema stored in the archive, runs this version's startup migrations on a copy in a temporary folder and reports schema changes, row-count changes, integrity and foreign-key checks and the migration output (`--json` for machine-readable output). It exits non-zero if rows would be lost or the result is damaged. Archives without a stored schema fall back to rehearsing a restore.
- **Streamed backup format**: backups are now a gzipped tar file (`frontdoor-backup-<timestamp>.tar.gz`) with `manifest.json`, `schema.json`, one NDJSON file per table and the asset files, written and read as streams instead of being built in memory. Export writes to a temporary file that is removed after download (or when the background export job expires); *Check backup* and restore stream the upload to a temporary file (limit `BACKUP_MAX_UPLOAD_MB`, default 1024, `413 backup_too_large` above it) and restore rows inside a single transaction from disk. Encryption is streamed too (`FDBKENC2` header). Existing `.json.gz` and `.json.gz.enc` backups can still be checked, restored, decrypted and rehearsed; archive paths are validated so entries cannot escape their folder.
- **Search in the Visible apps list**: the *Visible apps* dialog in *Admin → Users* has a search field (name, slug or description) that filters the list as you type, shows filtered over total in the header, has its own empty state and is focused when the dialog opens. `Esc` clears the search first and closes the dialog on the second press.
- **Docker demo without Microsoft Entra**: `docker compose -f docker-compose.demo.yml up --build` starts a local demo with Dev Login, no `.env` file and no Azure app registration. It publishes the port on `127.0.0.1` only, disables Entra group sync and keeps its data in a separate `frontdoor-demo-data` volume. `docker-compose.yml` and `.env.example.docker` stay production-only, and CI smoke-tests the demo profile too.
- **Commit in Docker builds**: new optional `COMMIT_SHA` build argument (passed through by `docker-compose.yml` and set by CI) shows the commit in the footer and records it in backups. Without it, the footer keeps showing the build timestamp.

### Fixed
- **Backup page in dark mode**: the restore warning, the export icon and the *Download backup* button now use dark-mode colours instead of staying light or blending into the background.
- **Sign-in of deactivated users**: a deactivated user signing in with Microsoft no longer gets a server error (the login tried to create a second account with the same email and Microsoft ID); the login page now says the account is disabled.
- **Entra force sync and deleted users**: users removed from Microsoft Entra (Graph `404 Request_ResourceNotFound`) no longer count as sync errors. They are deactivated automatically, keeping their groups, preferences and access history, and marked with the date they went missing (new `users.entra_missing_since` column). *Admin → Users* shows a *Not in Entra* badge and has a *Not found in Entra* status filter, so they can be reviewed and deleted for good or reactivated (which clears the mark). Owners listed in `ADMIN_EMAILS` and the last active administrator are marked but never deactivated. *Admin → Groups* reports deactivated and kept users as a warning, and each deactivation is recorded in the audit log. The mark is cleared when the user is found again. Deactivated users are no longer synced. Permission (`401`/`403`), throttling, server and network errors are still reported as errors with the existing hints. Graph error messages shown in the UI and stored in the audit log no longer contain request URLs or Entra object IDs, only the status and Graph error code, and the error count text is now translated.
- **App version in Docker**: the production image now contains `package.json`, which the server reads to know its own version; CI checks the image for it and for the commit.

## [1.3.0] — 2026-10-07

Tech stack upgrade: Node.js 24, Express 5, MSAL Node 7, React 19, React Router 8 and Tailwind CSS 4, with no open Dependabot alerts and a clean `npm audit`. Adds CI build, lint, HTTP and Docker checks, and makes startup migrations safe for in-place upgrades of existing databases.

### Changed
- **Documentation**: the README lists the current stack and versions, the checks CI runs (`lint`, `test`, `check:i18n`, `build`, Docker smoke test), `PLUGIN_ASSET_DIR`, all 15 database tables, and a new *Upgrading an existing installation* guide (backup, rehearsal, upgrade, verification, rollback). Version numbers were removed from the plugin lock notice.
- **Built-in watch mode for the dev server**: `npm run dev` and `npm run dev:server` now use Node's built-in `node --watch` (watching `server/` and `shared/`) instead of `nodemon`. This removes `nodemon`, `chokidar` and the `braces` advisory chain (GHSA-vfj7-8cjw-p6xm) from the dependency tree, leaving `npm audit` clean, and the backend no longer restarts on frontend-only changes.
- **Tailwind CSS 4**: migrated from Tailwind CSS 3 with the official upgrade tool (`@tailwindcss/postcss` replaces the `tailwindcss` PostCSS plugin and `autoprefixer`; `tailwind.config.js` moved into an `@theme` block in `src/index.css`; v4 class renames such as `shadow-sm` → `shadow-xs`, `rounded` → `rounded-sm`, `outline-none` → `outline-hidden`). The UI was compared element by element against the v3 build on every main page in light and dark mode, and v3 behaviour was kept where v4 changed it: pointer cursor on buttons, v3 `rem` line-heights for the `text-*` scale (v4's unitless ratios shrank badges with arbitrary text sizes), the Home hero title line-height, the dimmed disabled selects in Customization and the Home save bar spacing. Remaining visible differences are the slightly more saturated v4 colour palette on a few accent icons. Also drops the dev-only `braces`/`micromatch` audit findings that came through Tailwind 3 and the now unneeded `postcss-selector-parser` override.
- **React 19 and React Router 8**: `react` / `react-dom` 18 → 19.3, `@types/react*` 19, and `react-router-dom` 6 → `react-router` 8.4 (imports now come from `react-router`; the `react-router-dom` override was dropped). Fixes the backslash open redirect in `<Link>`/`useNavigate` (GHSA-wrjc-x8rr-h8h6) and the SSR hydration constructor injection advisory (GHSA-337j-9hxr-rhxg), which have no v6 patch. No route or API changes were needed (declarative routing only); React Router now ships its production build in the bundle. `Tooltip` reads the child ref from `props.ref`, as `element.ref` is deprecated in React 19.
- **Library majors**: `zustand` 4 → 5, `lucide-react` 0.323 → 1.52, `jsdom` 24 → 30, `dotenv` 16 → 18, `concurrently` 8 → 10 and `@vitejs/plugin-react` 5 → 6. No code changes were needed: the single store already uses the named `create` export, every imported icon still exists in Lucide 1 (icons are now `aria-hidden` by default), jsdom only backs the server-side SVG sanitizer, `dotenv/config` is now quiet by default, and the React plugin no longer pulls in Babel (Vite 8 handles React Refresh through Oxc).
- **MSAL Node 7**: `@azure/msal-node` moves from 5 to 7. The v6/v7 breaking changes only affect `PublicClientApplication.acquireTokenInteractive` (browser loopback), which Frontdoor does not use; the confidential-client flows (`getAuthCodeUrl`, `acquireTokenByCode`, `acquireTokenByClientCredential`) are unchanged. The nested `uuid` override for MSAL was dropped because MSAL no longer depends on `uuid`.
- **HTTP-level tests**: Express app construction moved to `server/app.js` (`createApp()`), while `server/index.js` keeps startup validation, startup jobs and `listen()`. New `test/http.test.js` runs the real app on an ephemeral port and covers health and security headers, rate limit headers, malformed URIs, body parsing edge cases, the SPA fallback, token handling (header and cookie) and role guards for viewers, editors and owners. CI now builds the frontend before running the tests.
- **ESLint**: new `npm run lint` (ESLint 10 flat config with `eslint-plugin-react-hooks`) runs in CI. Undefined identifiers and Rules of Hooks violations fail the build; unused variables and hook dependency lists are reported as warnings for now.
- **CI coverage**: CI now also builds the frontend and builds and smoke-tests the Docker image (health endpoint and SPA shell) on every pull request, runs on pull requests and `main` only (no more duplicate runs per push) and cancels superseded runs. Actions moved to `actions/checkout@v7` and `actions/setup-node@v7`. A Dependabot configuration opens weekly grouped npm and GitHub Actions update PRs.
- **Express 5**: the server moves from `express` 4 to 5.2 (with `body-parser` 2) and `express-rate-limit` from 7 to 8. The SPA fallback route uses the Express 5 wildcard syntax (`/{*splat}`), `req.body` still defaults to `{}` when no body parser ran, rate limiters use the `limit` option name, and rejected promises in async handlers now reach the error middleware instead of becoming unhandled rejections. The `body-parser` 1.x override was dropped. Behaviour change: IPv6 clients are now rate-limited per /56 subnet (express-rate-limit 8 default).
- **Node.js 24 runtime**: the Docker image (`node:24-bookworm-slim`), CI and `package.json` `engines` now target Node.js 24 LTS. `better-sqlite3` moves from 9 to 13, which ships N-API prebuilt binaries inside the package (no more `prebuild-install`), so `npm ci` no longer needs a native toolchain on supported platforms and the SQLite-backed tests run on current Node versions.

### Fixed
- **Plugin routes and malformed ids**: `GET`/`DELETE /api/plugins/:id`, `/approve`, `/revoke` and `/test-event` returned `500` for an id with invalid characters, because the id normaliser threw a plain error before the lookup. Id lookups now treat a malformed id as not found and answer `404 Plugin not found`; creating or importing a plugin with an invalid id is still rejected with `400`.
- **Lint warnings cleared and enforced**: `no-unused-vars` and `react-hooks/exhaustive-deps` are now errors in CI. Fixes along the way: the plugin admin page now shows an error when the server plugin registry fails to load (the message was set but never rendered); the Home tour spotlight is recomputed when the viewport switches between mobile and desktop; the Home tour arrow-key handler and the Groups/Apps Escape-key handlers no longer re-subscribe on every render; route-driven actions (open a group from another page, open the Entra import) and mount-time loaders use React 19.2 `useEffectEvent` so they run once with the latest handlers. Removed dead code (unused imports, three never-rendered plugin previews, an unused access helper and its orphan translation key).
- **Home re-render loop**: `getUiStrings()` rebuilt the merged dictionary on every call, so the Home tour steps (memoized on `ui`) changed identity on every render and the spotlight effect reset its state each time, keeping the Home page re-rendering several times per second while idle. With React 19 this surfaced as `Maximum update depth exceeded` and leaving Home through the navigation menu got stuck. Dictionaries are now cached per language, so every caller gets a stable object.
- **Time zone preference crash**: changing or resetting the personal time zone from the user menu threw `ReferenceError: resetPreferredTimeZone is not defined` (and `updatePreferredTimeZone`) because `Layout` never read those actions from the auth store. Found by the new lint step.
- **Plugin files in Docker**: `PLUGIN_ASSET_DIR` was missing from `docker-compose.yml`, so plugin packages were written to `/app/data/plugins` inside the container (not on the `/data` volume, lost on every image upgrade, and not writable by the unprivileged `frontdoor` user). The compose file and `.env.example.docker` now set it to `/data/plugins`, and the image itself defaults every writable path (`DATABASE_PATH`, cache, branding and plugin directories) to `/data`.
- **Isolated test runs**: `npm test` now preloads `test/setup.js`, which gives every test process its own temporary SQLite database and data directories. Test files no longer race on the shared `frontdoor.db` (intermittent failures in the plugin tests), and a test run no longer writes `frontdoor.db` or `data/` into the working tree. `/data/` and SQLite `-wal`/`-shm` files are now git-ignored.
- **Safer startup migrations for existing databases**: the table-rebuild migrations in `server/db.js` (`users`, `branding_settings`, `rbac_audit_logs`, `apps`) now run inside a transaction, so a failure or crash mid-rebuild rolls back instead of leaving a `*_new` table behind (which blocked every later startup) or, between `DROP` and `RENAME`, a missing table. The legacy language migration no longer drops the `hero_*_i18n` branding columns, the legacy role migration no longer discards saved favorites, and all `ensureColumn` columns are re-checked after the rebuilds so a stale rebuild column list cannot remove them. A foreign key check runs on each rebuilt table and logs any violation.
- **Vendor chunk split**: React core (`react`, `react-dom`, `scheduler`) was being bundled into `vendor-dnd` because Vite 8's legacy `manualChunks` path lets a group absorb its dependencies recursively. The build now uses `rolldownOptions.output.codeSplitting` groups with explicit priorities, so `vendor-react` holds all of React and `vendor-dnd` (183 kB → 44 kB) only contains `@dnd-kit` and is no longer preloaded on every page.

### Security
- **Dev toolchain advisories**: `overrides` now force `postcss-selector-parser` ^7.1.6 under Tailwind CSS 3 (GHSA-rj75-hqrm-r3gf, quadratic selector parsing; the generated CSS is byte-identical) and `shell-quote` ^1.12.0 under `concurrently` 10, which pins the vulnerable 1.9.0 (GHSA-pqg4-j6r4-53mv, `quote()` command injection). Both are development-only dependencies.
- **Dependency security refresh**: bumped `axios` to 1.20.0, `dompurify` to 3.4.16, `react-router-dom` to 6.30.6, `qs` to 6.16.0, `body-parser` to 1.20.8 and `vite` to 8.1.6 (direct ranges and `overrides`), and refreshed the lockfile so transitive dev dependencies (`shell-quote`, `brace-expansion`, `nanoid`, `postcss`, `browserslist`, `@babel/core`, `baseline-browser-mapping`, `postcss-selector-parser`) resolve to patched versions. Closes the open Dependabot alerts that do not require a major upgrade.

## [1.2.8d] — 2026-07-16

Covers the changes shipped as 1.2.2 through 1.2.8d (tags `v1.2.8` and `v1.2.8c` included), which were not split into separate sections at the time.

### Added
- **Internal link mode**: admins can now create an `internal-link` app connection that accepts only private IP literals over `http` or `https`, so rare on-prem targets can still be exposed through Frontdoor without reopening hostname-based SSRF paths. `redirect-plain` keeps its private-network block.
- **Per-language Home hero text**: the Home hero title (both lines) and subtitle can now hold a distinct value per supported language. The Customization page shows a language selector above the hero fields so an admin can enter, for example, an English and an Italian version; the Home renders the variant matching the viewer's effective language and falls back to the default text when a language is left empty. Stored as JSON maps in new `hero_*_i18n` branding columns (additive, backward-compatible migration); the legacy scalar `hero_*` columns are kept in sync with the default-language value so existing API consumers keep working. Previously the hero was a single string shown to everyone regardless of language.
- **CORS startup confirmation**: when `CORS_ALLOWED_ORIGINS` is set, the server now prints the allowlist in the startup config so container logs immediately show which origins were loaded.
- **Pagination controls top and bottom**: the App, Users, Groups, Log and Audit lists now repeat the shared pager above the table or card list as well as below it, so moving between pages is quicker without scrolling all the way down.
- **Cross-origin session checks**: Frontdoor can now expose credentialed CORS for an allowlist of origins via `CORS_ALLOWED_ORIGINS`, making it possible for satellite pages on sibling or external domains to call session endpoints like `GET /api/auth/me` with the `frontdoor_token` cookie.
- **User last activity tracking**: the Users detail panel now separates `Last login` from `Last activity`, and the activity timestamp is refreshed only when the Home page is actually reached.
- **Dropdown keyboard navigation**: the shared dropdowns and the App tag filter menu now accept arrow keys for moving between options, with the search field able to jump focus down into the checkbox list so you can toggle items without touching the mouse.
- **Database space maintenance**: the Personalizza > Manutenzione panel now includes an owner-only SQLite compaction action that can reclaim free pages and truncate the WAL, with a live storage estimate and confirmation dialog.
- **Admin list pagination**: the App, Users and Groups admin lists now page their visible rows with a shared control, so large production datasets no longer flood the screen all at once.
- **User summary layout polish**: the Users detail card now keeps the favorites badge inline with the name and renders the personal settings as a compact label/value table, including the new parenthesized date format for saved favorites.
- **Admin users preference summary**: the Users detail card now shows database-backed personalization data for each user, including home view, language, theme, custom app order status and the saved favorites count.
- **Favorites persistence sync**: user favorites now live in the database alongside the other personal settings, existing browser bookmarks are migrated on the next Home load, and the account menu now shows a saved favorites badge with the persisted count and last save time.
- **Docker image optimization branch**: the production image now uses a cleaner multi-stage build on `node:22-bookworm-slim`, copies only the build artifacts and runtime dependencies into the final stage, and keeps the Docker build context small with a tighter `.dockerignore`.
- **Runtime dependency cleanup**: the production dependency tree has been refreshed so the runtime audit now passes cleanly with `npm audit --omit=dev`, while the remaining builder-only findings stay confined to the build stage.
- **Experimental plugin platform**: Frontdoor now has a real plugin host with runtime registration, shared APIs, extension surfaces, plugin routes, action injection, and a sample third-party-style plugin package. The host keeps the core app minimal while letting plugins extend navigation, account actions, admin surfaces and dedicated pages without touching core UI code.
- **Home refresh control**: the Home toolbar now has an in-page refresh button, so users can reload the app catalog without hitting `F5` and without losing their current filters.
- **App tag filter dropdown**: the Apps management page now uses a multi-select tag dropdown in place of the old unlabeled toggle. It supports picking multiple tags at once and also includes a `Without tags` option for unlabeled apps.
- **Tag filter ordering polish**: the `Without tags` option now sits at the top of the Apps tag dropdown, next to `All tags`, so it is quicker to reach when you are narrowing down the catalog.
- **Tag filter search**: the Apps tag dropdown now includes an inline tag search field, so admins can find the right label without scrolling through long tag lists.
- **User detail group shortcuts**: the groups already managed in Frontdoor from the user detail panel are now clickable and jump straight to the matching group detail view, so you can inspect the linked apps without leaving the user card flow.
- **Admin app quick duplicate action**: the Apps table now includes a one-click duplicate icon in the Actions column, reusing the existing clone flow from the app editor so admins can jump straight into editing the copied app.
- **Home page guide shortcut**: the personal menu now includes a direct shortcut to the last Home tour popup, so users can jump straight to the homepage setup documentation without replaying the full tour.
- **Home page guide shortcut**: the personal menu shortcut now opens the homepage docs in a tour-free view, hiding the step counter, back/next controls, and the reopen-tour hint so only the useful documentation remains.
- **Plugin packaging**: the admin UI can now import and export plugins as a single JSON package or as a ZIP archive containing `manifest.json` and `module.mjs`. Packages are validated before approval, and the review flow shows permissions, roles, backend exposure and a raw payload preview.
- **Plugin audit trail**: owner-only plugin approvals and revocations are now written to the RBAC audit log with `target_type = plugin`, and a dedicated `/admin/plugins/audit` page makes those events easy to review and filter.
- **Plugin bundle persistence**: when a plugin is imported with module source, Frontdoor stores a local bundle and serves it back through the runtime loader instead of requiring a manual database edit.
- **Search shortcut hint**: the shared search field now exposes a visible `CTRL+K / ⌘K` hint and supports a global `Ctrl/Cmd+K` shortcut that focuses the primary search input on pages that have one.

### Changed
- **Demo apps restore placement**: the demo-app reimport action now lives in `Personalizza > App` instead of the App list footer, so the App pagination footer can stay visually identical to Audit and Log.
- **Users personalization icon**: the Admin Users personalization filter now uses a wand-style icon, so the menu reads more like a customization control than a generic filter.
- **Admin filter icons**: the new row filter selects on Admin Apps, Admin Users and Admin Groups now use the same funnel icon as Audit and Log, and the App page connections menu now uses the gear icon for a consistent admin chrome.
- **Customization select alignment**: the preference dropdowns on Personalizza now share the same width, so language, time zone, home view, color scheme and plugin controls line up consistently across the page, and dark mode/theme is always available as a standard tenant row.
- **Localization labels**: the language and time zone rows in Personalizza now use shorter labels, dropping the redundant product name from the title.
- **Dropdown hotfix**: the keyboard navigation dropdown fix now keeps the render order safe, preventing the white-screen crash on pages that use the shared select component.
- **Timestamp timezone alignment**: the remaining browser-rendered timestamps in Admin Users, Admin Apps, Admin Icons, Admin Plugin Audit, Admin Audit and Admin Logs now honor the container timezone too, and backup archive names are generated server-side with the same timezone.
- **Favorites timezone fix**: saved favorites and custom-order timestamps now use the container timezone declared in `TZ`/`TIMEZONE`, so Europe/Rome is honored instead of the browser locale.
- **Maintenance button polish**: the new database compaction action now aligns vertically with the other maintenance rows, and the backup shortcut uses a download icon to avoid repeating the database glyph.
- **Maintenance icon polish**: the backup shortcut now uses a floppy-style save icon, which reads more naturally for backup/restore flows.
- **Docker runtime hardening**: the container entrypoint now only repairs writable runtime paths before dropping privileges, instead of recursively chowning the whole app tree on every start.
- **Security dependency refresh**: `@azure/msal-node`, `dompurify`, `express`, `react-router-dom`, and `uuid` were bumped, with transitive overrides for the vulnerable runtime chain where needed, and the lockfile was regenerated to match the new manifest.
- **Tooltip behavior**: icon hints and card descriptions now use the in-app tooltip flow instead of the browser `title` bubble, so hover help appears immediately and stays visually consistent across the UI.
- **Maintenance snapshot**: the Personalizza > Manutenzione box now starts with a compact storage overview that shows the database footprint plus the avatar and app icon cache sizes before the backup and restore row.
- **Maintenance snapshot polish**: the storage overview cards now use soft background watermark icons, while the main summary pill keeps only the compact total badge for a cleaner look.
- **Maintenance total badge polish**: the top-right total pill in the storage overview now keeps the small inline icon again, making the quick total read a little clearer.
- **Maintenance block polish**: the `Conservazione log` and `Pulizia log accessi` controls now live in a single neutral card, leaving the storage snapshot as the only highlighted block.
- **App slug validation**: slug length is now capped in the app editor input and the shared slug validation helper is reused on the server, so overlong slugs fail earlier and consistently.
- **Admin dropdown consistency**: the role, status and audit/log filter selects now use the same custom dropdown style as the App page filters, so the admin areas feel more visually aligned.
- **Admin filter behavior**: the Users role and status filters, plus the Log period and row selectors, now use single-choice option menus without checkboxes. The Audit page keeps single-choice menus for period and rows, while the admin filter can now select multiple owners/admins with checkboxes.
- **Dropdown selection marker**: the shared admin dropdowns now show the App-style selected checkmark in single-select menus, while multi-select menus keep checkbox markers, matching the App page dropdown feel more closely.
- **Dropdown width alignment**: the shared dropdown menu now expands to the same width as its trigger, so the open panel lines up cleanly with the button across admin pages.
- **Dropdown sizing polish**: single-select rows now use the same compact App-style spacing, so the menus look and feel closer to the connections filter in the App page.
- **Dropdown height polish**: the shared dropdown menu now caps its height and scrolls internally, so long option lists stay compact instead of turning into tall panels.
- **App menu cleanup**: the App page connection-type and tag menus no longer show the internal section headers, so they now visually match the other admin dropdowns more closely.
- **Audit admin default**: the Audit page admin filter now includes a top `All admins` option that clears the selection, matching the default-all behavior used by the App page filters.
- **Audit admin UX**: selecting `All admins` now closes the menu immediately after clearing the filter, keeping the multi-select flow snappy and predictable.
- **App filter prefixes**: the App page connection and tag menus now show a small prefix label before the selected value, matching the other admin screens' `Label: choice` style.
- **App filter wording**: the App page connection prefix now uses the shorter `Connections` / `Collegamenti` wording instead of the longer connection-type label.
- **Plugin kill switch**: the plugin system now has a tenant-level checkbox in Personalizza. In 1.2.5 it is visible but locked off, so plugin runtime loading, plugin routes, plugin surfaces and plugin admin pages all stay unavailable until a future release enables it.
- **Plugin administration flow**: the Plugins page now acts as an installation, review and approval console rather than a database-oriented maintenance screen. Owners can approve or revoke packages, export them again as JSON or ZIP, and jump straight to the plugin audit trail from the same view.
- **Runtime filtering**: audit queries and plugin loading paths now distinguish plugin records explicitly, so operational logs, plugin approvals and runtime bundles stay separated from the rest of the admin audit history.
- **Plugin safety**: plugin rendering, registration and review now fail closed. Invalid packages are rejected during validation, runtime errors are isolated to the plugin surface that triggered them, and approved bundles are the only ones mounted into the host runtime.
- **Admin navigation**: the plugin area now exposes a direct owner-only link to the dedicated plugin audit view for quicker review of third-party changes.
- **Personalizza layout**: the Plugins shortcuts now sit before Maintenance, the Backup and restore card is the first maintenance item, and the Home preview and Apps section icons no longer reuse the same violet accent. The plugin shortcuts also use dedicated plugin labels instead of maintenance copy.
- **Personalizza polish**: the plugin shortcuts now use the violet accent again, and the Home desktop view selector no longer shows its standalone icon wrapper.
- **Maintenance layout**: the Log retention control now lives in Maintenance above the access log cleanup card, and the section subtitles were updated to match the new organization.
- **Maintenance ordering**: the Maintenance cards are now alphabetized as Backup and restore, Avatar cache, App icon cache, Log retention and Access log cleanup.
- **Customization polish**: the mobile hero toggles now share the same card treatment, and the plugin shortcuts are rendered as stacked action rows closer to the maintenance cards.
- **Customization copy**: plugin shortcut rows now have more descriptive helper text, and the mobile hero toggles were aligned so their cards share the same visual treatment.
- **Customization surfaces**: the Home desktop view and mobile toggle cards were restored to the shared gray-50 card background used elsewhere in the page.
- **Customization backgrounds**: the Home hero toggle and the two Mobile toggle rows now use the shared gray-50 card background again, matching the rest of the page chrome.
- **Plugin shortcut labels**: the plugin rows now keep icons only in the action buttons, with shorter section titles and more explicit helper text in the left column.
- **Plugin docs layout**: the standalone plugin documentation page is now a single vertical flow, and the redundant intro note has been removed so the examples read like one coherent reference instead of a split layout.
- **Plugin admin crash**: restored the missing `FileJson` import on the plugin admin page so `/admin/plugins` no longer crashes on load with `ReferenceError: FileJson is not defined`.

### Fixed
- **App update on internal-link**: editing an `internal-link` app no longer throws `Cannot access 'nextMode' before initialization` when the target URL is revalidated during save.
- **Read-only admin user details**: the user detail card now hides the entire actions section for `admin_readonly` users instead of rendering blocked buttons and helper text.
- **Read-only admin group shortcut**: the Apps table "Groups" action is now available to `admin_readonly` users again, since it only opens the group search view and does not perform any mutation.
- **Internal link app creation**: the `apps.mode` SQLite constraint now includes `internal-link` on both fresh installs and existing databases, so saving a new internal-link app no longer fails with `CHECK constraint failed`.
- **Search shortcut hint**: the shared search field badge now adapts to the current platform, showing only `CTRL+K` on Windows and other non-macOS systems and only `⌘K` on macOS so the hint uses less space.
- **Accessibility — `<html lang>` now follows the active language**: the document language attribute was hardcoded to `en` in `index.html` and never updated when the user switched language or when the tenant default differed, so screen readers (JAWS, NVDA, VoiceOver) read localized content with the wrong speech-synthesis voice (WCAG 3.1.1 violation). A new `useDocumentLanguage` hook — mirroring `useColorScheme` — resolves the effective language from the user preference and branding default and keeps `document.documentElement.lang` in sync, including on the pre-auth login page and on live language/branding changes.
- **Unused localization cleanup**: removed the dead `layout.beta` translation key now that the theme beta badge is no longer rendered anywhere in the UI.
- **Users personalization filter**: hoisted the home view normalization helper so the new personalization filter no longer trips a render-time reference error when the filter branch is evaluated.
- **Users filter spacing**: the Role and Status dropdowns on the Users page are now slightly narrower, leaving a bit more room for the search field.
- **Users personalization filter**: the customization filter now compares each setting against the system default instead of counting any stored value, so accounts with default-equivalent settings are no longer misclassified.
- **Users personalization filter**: fixed a render crash in the new personalization menu by hoisting its helper logic, so selecting the filter no longer turns the page white.
- **Users personalization filter**: the new personalization menu now uses a dedicated default label and safely handles unexpected stored values, avoiding the blank-page crash when filtering.
- **Users personalization filter**: the Users page now has a third admin filter for accounts with at least one saved customization, so controls and audits are faster to triage.
- **Personal settings spacing**: an invisible spacer now creates a fixed gap between `App visibili` and `Impostazioni personali`, so the two groups stay clearly separated without adding visible chrome.
- **Personal settings spacing**: the `Impostazioni personali` block now starts even lower, with a larger gap above it so it reads as a clearly separated second paragraph.
- **Translation cleanup**: the login dev panel and the reusable tag input no longer rely on hardcoded English fallbacks for their visible labels, and the user-facing dead locale keys were removed from `en` and `it`.
- **Users translation cleanup**: removed dead admin-users locale keys and moved the compact action labels in the Users detail card into the language files so the visible UI copy is no longer hardcoded there.
- **Personal settings spacing**: the `Impostazioni personali` section now starts a little lower, with more top margin before the second block begins.
- **Personal settings spacing**: the `App visibili` row no longer draws a divider under the personal settings section, and the `Impostazioni personali` block now has extra breathing room above it.
- **User preference recovery**: the Users detail card now highlights personalization values that differ from the Frontdoor default and lets editors reset Home view, language, theme and custom order back to the system value with a confirmation popup, while favorites stay untouched.
- **Personal settings spacing**: the `Impostazioni personali` block now sits a little lower, with more breathing room above it.
- **Personal settings heading**: the `Impostazioni personali` block now uses the same heading treatment as `Informazioni`, with a clearer gap above it and no internal divider under `App visibili`.
- **Users detail height anchor**: the Information column no longer stretches with the grid, so the Frontdoor and Entra groups panels can reliably lock to its natural height and scroll internally.
- **Users tooltip polish**: the Users detail action buttons now use the shared in-app tooltip style instead of the native browser `title` bubble.
- **Detected Entra groups scroll**: the detected Entra groups column now stays clipped to the Information column height with internal scrolling on the full panel.
- **Detected Entra groups scroll**: the detected Entra groups column now scrolls as a single fixed-height panel instead of stretching the detail card vertically.
- **User actions compactness**: the Users detail action buttons now render as compact chips with short labels and tooltipped full text, so they no longer waste horizontal space.
- **User actions layout**: the Users detail actions now use a tighter two-column grid with compact labels and full-text tooltips, so the buttons stay elegant without wrapping.
- **User groups column height**: the Frontdoor and detected Entra groups columns now take the Information column height as their limit and scroll internally instead of stretching the page.
- **Favorites badge and user detail height**: the account menu favorites star now uses the bookmark yellow, and the Groups columns in the Users detail panel now cap to the height of the Information column with internal scroll.
- **User detail layout**: the three main user detail columns now stretch to the same height and the actions moved into a compact horizontal band with a separator, while the favorites badge in the account menu stays right-aligned beside the user block.
- **User detail spacing**: the account menu favorites badge now stays inline beside the display name, the accidental badge was removed from the Users row, and the Users detail columns now split into three even blocks with more breathing room.
- **Top toast stack spacing**: stacked notices now sit closer together, so multiple messages stay readable without leaving a huge vertical gap.
- **Top toast stacking**: when two top notices are visible at the same time, the newer one now appears above the older one and pushes it down instead of overlapping it.
- **Top toast alignment**: every page that uses `TopToastNotice` now mounts it at the exact same top offset, so the transient notices land in a consistent place across the UI.
- **Admin notice migration**: the main admin tabs now use the shared top toast for transient single-line notices, while the richer page warnings stay embedded in the page body, so message placement and behavior are consistent across App, Users, Groups, Backup, Group Transfer and Customization.
- **Admin groups notice placement**: the `Gruppi problematici rilevati` banner now sits above the search/filter box again, matching the Apps page layout and keeping the warning visually ahead of the list controls.
- **Group transfer notices**: the Group Transfer page now keeps its warning and helper notices inside the page body again instead of rendering them as top toasts.
- **Group transfer layout**: the Group Transfer page now gives the left and right panels equal width, adds more breathing room to the section notes, and removes the leftover hidden-admin badge from the header.
- **Group transfer card heights**: the Group Transfer page now uses a 2x2 grid so each right-side card matches the height of its left-side counterpart, keeping the summary and destination panels aligned with the selection and action panels.
- **Group transfer entry point**: the group transfer shortcut now lives in the Groups toolbar next to the creation and sync actions, and the duplicate maintenance shortcut was removed from Personalizza.
- **Maintenance buttons**: the maintenance action buttons now share the same fixed width treatment, and the cache/log actions are visually separated from the transfer shortcut with a dashed divider.
- **App save notice timing**: the top app save toast now stays on screen a little less before auto-closing, while keeping the same countdown bar and close button.
- **App save notice border**: the top app save toast now uses a stronger border and subtle outer ring, so it stays visually separated from overlapping modals like group assignment.
- **App tag filter spacing**: the App page tag menu now matches the connection filter width, keeps the label text from colliding with the selected-count badge, and shows a conditional `Clear` action above `All tags` whenever filters are active.
- **App save notice placement**: the app add/edit duplicate error and success notice now drops in from the top of the screen instead of sitting under the modal header, and it includes a closing `X` plus a countdown bar so the auto-dismiss timing is obvious.
- **Login logging**: successful Microsoft and dev logins now write an explicit line with the user email in the container log, making auth activity visible without hunting through the Entra sync noise.
- **Malformed path noise**: the server now catches malformed request paths that trigger Express `URIError` decode failures, returning a plain `400` instead of spamming stack traces for suspicious traversal probes or broken encoded paths.
- **Users refresh**: the Utenti page now includes an in-page refresh button, so the list can be reloaded without a full browser refresh.
- **Admin app group modal search**: the "Manage groups" dialog now opens with focus already in the search field and accepts `Ctrl/Cmd+K` while the modal is open, so you can jump back to filtering without leaving the assignment flow.
- **Group row expand state**: expanding a group in Gestione Gruppi no longer tints the title bar light gray in the light theme; the row now keeps the same neutral chrome and only the detail section changes.
- **Admin app group modal**: the "Manage groups" dialog now synchronizes the full selected set, so deselecting an already-assigned group removes the app from that group instead of only adding new memberships. The title, helper text and action copy were updated to reflect the toggle-style workflow.
- **Admin app group confirmation**: the group update button in the post-save flow now stays enabled even when the preselected groups are left unchanged, so duplicated apps can be confirmed without forcing a dummy selection change.
- **Admin member badges**: the Owner, Admin and read-only badges in the group member list now align vertically with the member name instead of sitting slightly low on the text baseline.
- **Admin group selector layout**: the app group assignment modal now gives the scrollable group grid a little less vertical room, keeping the footer buttons visible without a micro-scroll.
- **Tag entry keyboard navigation**: the admin tag field now supports ArrowUp/ArrowDown to move through suggestions, plus Enter or Tab to choose the highlighted tag without reaching for the mouse.
- **Plugin registration diagnostics**: startup now reports when plugin bundles are discovered, loaded, served or fail to register, making it easier to diagnose why an approved plugin is not visible in the UI.
- **Plugin approval auditability**: approval and revocation actions now capture the acting owner in the audit trail instead of relying on an implicit system entry.
- **Audit visibility**: plugin-related audit rows are now filtered into a dedicated owner-only page, so they no longer need to be inferred from the generic audit stream.
- **Plugin ZIP runtime import**: the shared ZIP helper now lives in the root `shared/` module set, so the server can load plugin archive support in container deployments without depending on a browser-only source path.
- **Plugin page crash**: restored the missing `Sparkles` icon import on the admin Plugins page so the dashboard no longer boots to a white screen with `ReferenceError: Sparkles is not defined`.

### Security
- **No user email in favorites-migration log**: the one-off `favoriteAppsMigrationFromLocalStorage` path no longer prints the user's email to the application log; it now logs only the user id and the migrated count, keeping PII out of stdout/infrastructure logs.
- **Plugin capability boundary**: plugin packages now move through a constrained manifest/module contract and an owner approval step before they are mounted, reducing the chance of accidentally treating a third-party integration like a core feature.

## [1.2.1] — 2026-05-21

### Added
- **Dark mode**: full theme support across every page. Tenant default is set from the Personalizza page (`light`, `dark`, or `auto` to follow the user's OS preference), and each user can override it from the personal account menu (☀ / 🌙 / 💻 toggle). The preference is stored per user (`users.preferred_color_scheme`) and per tenant (`branding_settings.default_color_scheme`), and the `dark` class is applied on `<html>` reactively, including a live `prefers-color-scheme` listener when the effective choice is `auto`. Works on Login too (pre-auth pages still respect the tenant default).
- **Home search shortcuts**: the search field is now auto-focused on Home open, and pressing Enter launches the first matching app. The Enter handler reuses the regular launch path so access logging behaves identically to a click.
- **Home tour**: first-time visitors now get a guided "Take a tour" flow on the Home page that highlights the hero, search/filter controls, and app catalog. The "seen" state is persisted per user in the database, the tour can be skipped, and it can be restarted anytime from the personal menu in the top-right account dropdown.

### Fixed
- **Search fields UX**: the main search inputs now no longer steal focus on page load, but they are first in the keyboard tab order on Home, App, Gruppi, Utenti, Audit, Log, Icone and Trasferisci gruppi so the first `Tab` lands in search. The shared search component still supports `Esc` to clear and restore the last cleared text plus an inline `X` button for mouse/touch clearing. The Personalizza page is unchanged because it has no search field.
- **Docker SQLite startup**: the production image now reclaims ownership of `/data` at container start before dropping privileges to the `frontdoor` user. This keeps the SQLite database and its WAL/shm sidecars writable on named volumes, preventing `SQLITE_READONLY` crashes on boot after upgrading to Frontdoor 1.2.0.
- **Hardcoded UI strings**: removed English success labels and shared control fallbacks from the admin flows and common components, so visible text now comes from the localization dictionaries instead of backend payloads or component defaults.
- **SSO deep-link redirect across the OAuth roundtrip**: `GET /api/auth/microsoft?redirect=<slug>` now persists the requested redirect target in a short-lived (10 min) `httpOnly`/`SameSite=lax` cookie scoped to `/api/auth`, recovered by `/api/auth/microsoft/callback` and propagated to `/login?sso=ok&redirect=<slug>` so the Login SPA can deep-link the user to the target app subdomain after Microsoft SSO. Previously the SPA already supported `?redirect=`, but the backend never propagated it through the OAuth roundtrip (Microsoft doesn't forward custom query params), so the parameter was only honored for already-authenticated users — breaking the single-click flow for satellite apps that bounce unauthenticated users here. Slug is validated against the same `^[a-z0-9][a-z0-9-]*[a-z0-9]$` regex used by the Login SPA, both on set (cookie not even written if invalid) and on read (defense-in-depth). The cookie value is bound to the CSRF `state` (`<slug>.<stateUuid>`) and only honored when the callback's `req.query.state` matches the embedded UUID, giving single-use semantics: leftover cookies from aborted OAuth flows cannot redirect an unrelated later login. `/api/auth/microsoft` also clears any stale cookie when called without a valid `?redirect=`, so a user who aborts a flow and starts a new one without the parameter does not silently land on the previous target.
- **Login deep-link routes through the app launcher**: after SSO (and for already-authenticated visits to `/login?redirect=<slug>`), the Login SPA now navigates to `/api/apps/<slug>/sso-redirect` instead of jumping straight to `https://<slug>.<base-domain>`. For `mode=redirect` apps this is required for correctness — the launcher emits the SSO POST to the app's `sso_endpoint`, which is what lets the satellite establish its local session; a direct subdomain jump skipped that step and bounced the user back into a login loop. To keep the launcher usable for every app, `/api/apps/:slug/sso-redirect` now returns a `302` to `target_url` for non-`redirect` apps (shared-cookie / redirect-plain) instead of `404`, after the usual RBAC check and access logging. The `?redirect=` slug is propagated to `/api/auth/microsoft` from the `hideLoginPage` auto-launch and the manual SSO button as well.

## [1.2.0] — 2026-05-13

### Added
- **Dev login mode** (`DEV_LOGIN=true`): local development no longer requires Azure AD credentials. When enabled (and `NODE_ENV` is not `production`), the login page shows a role picker (`owner` / `admin` / `admin_readonly` / `user`) that creates a local dev user and signs in immediately. Azure env vars and `JWT_SECRET` become optional with automatic fallbacks. Completely ignored when `NODE_ENV=production`.
  - New endpoints: `GET /api/auth/dev-status`, `POST /api/auth/dev-login`
  - `.env.example.node` now ships with `DEV_LOGIN=true` by default
  - `.env.example.docker` documents the variable (commented out, no effect in production)
- **`FEATURES.md`**: structured feature map of the project organized by capability area (auth, app catalog, connection modes, RBAC, personalization, branding, logs, audit, retention, media library, backup, bulk API, i18n, security, deployment). Linked from the README as the entry point for contributors and evaluators looking for a complete overview without scrolling the full changelog.
- **OSS-readiness documentation**: `CONTRIBUTING.md` (with DCO sign-off requirement), `GOVERNANCE.md`, `MAINTAINERS.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1), `TRADEMARK.md` (common-law trademark policy for Frontdoor™), GitHub pull-request and issue templates under `.github/`. `SECURITY.md` rewritten as a vulnerability-disclosure policy (the previous content, an audit report, has been removed and remains accessible via git history). `README.md` now links to Contributing, Security, Brand and trademark sections.

### Changed
- **Changelog**: rewrote and reorganized the file. Releases are now ordered newest-first per Keep a Changelog. Items that were previously parked under `[Unreleased]` have been redistributed into the release where they actually shipped (1.1.1 or 1.1.0) based on commit dates, so the historical record matches what was actually deployed.

### Fixed
- Asset cache directories: `BRANDING_ASSET_DIR`, `APP_ICON_CACHE_DIR` and `AVATAR_CACHE_DIR` are now passed through `path.resolve()` at module load. A relative env value like `./data/branding` (the default in `.env.example.node`) is normalized to an absolute path, so `res.sendFile()` no longer throws `TypeError: path must be absolute` when serving cached SVGs, app icons, branding logos or avatars in dev mode.

### Security
- **CSRF state SSO persisted in SQLite**: replaced the in-memory `pendingAuthStates` map used by the Microsoft SSO flow with a SQLite-backed `auth_pending_states` table. Validation and TTL (10 min) are enforced atomically with a single conditional `DELETE`, so the OAuth state now survives across replicas without a Redis dependency.
- **helmet 7 → 8**: bumped `helmet` to `^8.1.0`. CSP directives in `server/index.js` stay unchanged; option shape is unaffected.
- **Vite 5 → 8, plugin-react 4 → 5**: clears the two remaining moderate dev-dependency CVEs (`GHSA-67mh-4wv8-2f99` esbuild dev-server SSRF and `GHSA-4w7w-66w2-5vf9` vite `.map` path traversal). `npm audit` is now clean (0 vulnerabilities). Production build verified, all 57 tests pass, `vite.config.js` needed no changes.
- **Audit log triage**: open findings in `security/security-audit-20260513.md` split into Won't fix / Open / Done buckets. Four findings explicitly accepted (GET redirect with token in query, bulk API key constant-time, wildcard cookie domain, sameSite=lax) with documented rationale, so the next audit doesn't reopen risks already weighed.
- **Dependencies**: upgraded `axios` to `^1.16.0` (fixes SSRF GHSA-3p68-rc4w-qgx5 / GHSA-pmwg-cvhr-8vh7, prototype-pollution GHSA-w9j2-pvgh-6h63 / GHSA-pf86-5x62-jrwf, cloud metadata exfiltration GHSA-fvcv-3m26-pcqx, CRLF injection GHSA-445q-vr5w-6q77 and 7 more advisories). Ran `npm audit fix` to resolve transitive `lodash`, `postcss` and `follow-redirects` advisories.
- **SVG uploads**: app icons, branding logos and media-library assets uploaded as SVG are now sanitized server-side with DOMPurify before being persisted, stripping `<script>`, `on*` handlers, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>`, `<use>` and `javascript:` URLs. Sanitized SVGs are served with a defense-in-depth response CSP (`default-src 'none'; sandbox`) plus `X-Content-Type-Options: nosniff` so a payload that slipped past the sanitizer cannot execute scripts or reach cookies.
- **CSP hardening**: removed `'unsafe-inline'` from the global `script-src` directive in `helmet()`. Vite production bundles only emit `<script type="module" src="...">` external scripts; no inline script is required by the app. The SSO POST redirect (`/api/apps/:slug/sso-redirect`) keeps its own scoped CSP that still allows the one-line auto-submit script.
- **Docker hardening**: the container now runs as a dedicated non-root `frontdoor` user (uid/gid 1001) created in the runtime stage. Reduces blast radius of any future RCE / file traversal vulnerability.
- **JWT_SECRET hardening**: server startup now rejects known placeholder values (`change-this-in-production`, `your-jwt-secret`, `changeme`, the dev fallback) and short secrets (<32 chars) in production, instead of just emitting a warning. Dev mode (`DEV_LOGIN=true`) still permits the dev fallback for local work.
- **Error sanitization**: 500-level responses no longer leak raw `error.message` (which could expose DB/fs paths). A new `UserFacingError` class marks errors that are safe to forward verbatim; everything else is downgraded to a generic message and only logged server-side. Applied to `/api/branding` (PUT), `/api/groups/entra/import`, `/api/groups/entra/force-sync` and `/api/backups/restore`.
- **PII in logs**: replaced user email with user id in `console.error/log` statements (`server/routes/users.js`, `server/scripts/prewarmAvatars.js`), aligning with the project's no-PII-in-logs policy.
- **Admin UI**: the Admin app editor now displays a warning when an admin selects `sso_method=GET` for a Redirect SSO app, explaining that the token leaks via Referer, browser history and access logs and recommending POST when the target app supports it.
- Verified: `ADMIN_API_KEY` empty or unset correctly returns 503 on bulk endpoints (`GET /api/apps/bulk`, `POST /api/apps/bulk`). No bypass possible — the guard short-circuits before any key comparison.

## [1.1.1] — 2026-05-08

### Added
- **`POST /api/auth/verify-sso-token`** — server-to-server token introspection endpoint for satellite apps in `mode=redirect` that don't share `JWT_SECRET` with the frontdoor. Validates a short-lived token issued by `/api/apps/:slug/sso-redirect` against expected audience, issuer, signature, expiration and user/app activation. Body: `{ token, expected_aud }`. Returns `{ valid, user, aud, exp }` on 200, distinct error codes on 401/403/400/429. Rate limited to 120 req/min per IP. RFC 7662-inspired but scoped to the frontdoor SSO flow. Lets satellites stay loosely coupled: a compromised satellite can no longer be parlayed into forging tokens for sibling apps.
- Admin Groups: added a hidden admin-only utility page to copy or move all direct app permissions from one group to another in a single action, with copy/move confirmation.
- Admin app editor: apps without at least one label now surface only through a quick filter badge with a live count, keeping the warning discrete while still making unlabeled items easy to spot and filter.
- Admin Groups: clicking a problematic group from the warning banner now expands it and scrolls the row into view, making the missing-assignment fix faster to reach.
- Group-of-groups support: local groups can now link multiple child groups and inherit app visibility through that container, so one Frontdoor group can represent several Entra groups at once. The admin Groups page now exposes linked-group management, and RBAC/user detail lookups resolve the inherited access path.
- Admin Groups: local composite groups can now also reference discovered Entra groups directly without importing them into the main group list, keeping the list cleaner while preserving inherited app visibility.
- Admin Groups: the new "Collega gruppi" modal now exposes a filtered "select all" shortcut, matching the bulk-selection behavior already available in the other admin modals.
- Backup and restore: owner-only download/upload flow for portable Frontdoor snapshots, including the database plus persisted app icon, branding and avatar cache files, exposed through a new `/admin/backup` page and `/api/backups` endpoints.
- Personalizza: added an Owner-only action to clear the access log immediately from the retention section, leaving Audit untouched.
- Admin app editor: new apps now get an automatic slug suggestion from the app name until you edit the slug manually, and the Entra App field now explains that you can paste the full MyApps URL.
- Media library index: uploaded app icons and branding logos are now indexed directly from their existing caches, with admin-only browse and file endpoints under `/api/media-assets`. No separate media archive directory is required.
- Hidden admin media browser: a new on-demand `/admin/icons` page lets privileged users inspect the media index, preview files, copy asset links and filter by icon/logo kind without adding a visible navigation entry.
- Media library backfill: on startup, existing app icon and branding files already stored on disk are indexed so the hidden page starts with the historic assets too.
- Home now shows a live application counter next to the search field, so users can see how many apps are currently visible while browsing or filtering.
- Entra App creation now accepts the full Microsoft MyApps launcher URL and automatically stores only the Application ID.
- Media library deduplication: assets with the same content hash are now grouped into a single card in `/admin/icons`, while preserving the linked app references and merged occurrence count.
- Account menu: users can now save a personal UI language (`English` / `Italiano`) independently from the global branding default. The preference is persisted per user in both localStorage and the database, matching the existing personal Home-view and app-order behavior.
- Webapp localization foundation based on UTF-8 JSON dictionaries under `src/i18n/`, with English as the default language and Italian available as a persisted option from `Personalizza`.
- Admin App and Groups pages now surface info boxes for orphan apps and incomplete groups, making unassigned apps and groups missing apps/members easier to spot before they cause visibility gaps.

### Changed
- Version bumped to `1.0.1` after the latest UI and menu polish batch.
- Layout: the personal Home view and language selectors now use a stronger dropdown treatment, with the faint accent aura removed so they read more clearly as menus.
- Home: the `Raggruppa` and `Compatta` toggles now swap icons between selected and unselected states so their behavior is easier to distinguish at a glance.
- Layout: choosing the system Home view or language now silently clears the personal override instead of keeping a redundant "reset" state around.
- Home: `Raggruppa` now uses the four-square grid icon when off, a single-window icon when on, and `Compatta` uses the grid icon when off with a distinct icon when on.
- Layout: the personal view and language selects are now styled like the simpler filter dropdowns used elsewhere, instead of a framed menu block.
- Home: `Compatta` keeps the previous non-selected icon style, while only `Raggruppa` uses the new four-square behavior when off.
- Admin Groups: the group detail view now keeps `App visibili` fixed in its own column, while `Membri` and `Gruppi collegati` behave like a click-to-expand accordion on desktop so the active section can take the available height with a single tap on its title.
- Home: the active `Compatta` view toggle now uses a colored sky/cyan gradient instead of a flat black fill, matching the more vivid selected treatment used by the other controls.
- Home and personalization: the Home view labels now consistently use `Card` and `Compatta`, including the toolbar toggle, the personal view picker and the customization dropdown.
- Home: the app counter next to the search field now reads more like a passive label than an action button, reducing the visual suggestion that it is clickable.
- Home: the search field and app counter now sit inside the same white filter bar while the toolbar buttons stay on one line, and the counter is rendered as plain text instead of a pill.
- Theme cleanup: residual emerald-positive badges and status chips were normalized to the lime accent family across the app, including the media library, notices, layout chips and admin status pills.
- Theme: the shared `accent` palette is back to the original lime family, with a darker `accent-dark` so buttons and links stay readable.
- Theme cleanup: generic accent links/buttons now lean on `accent-dark` or dark text instead of pale lime text, while semantic success/status greens stay unchanged.
- UI polish: the app editor shortcut and the media-library link now use safer hover treatments so the lime palette stays readable on hover.
- Admin Groups: the group list rows now use a denser, Users-like layout with slimmer padding, smaller metadata text and tighter count/badge treatment while keeping the same content and actions.
- Admin: the "Aggiungi ai gruppi" modal on app creation/editing now includes a "seleziona tutti i filtrati" bulk action so every visible group can be selected in one shot, matching the Entra import flow.
- Admin and Admin Groups: the "select all filtered" action is now shown only after typing a search term, so it appears when bulk-selecting a filtered result set rather than on the full unfiltered list.
- Admin app editor: existing apps now have a "save and assign groups" shortcut inside the edit modal, so you can jump straight into group assignment without leaving the app flow.
- Admin app list payload: the editor now receives each app's current `groupIds`, so the "save and assign groups" shortcut can correctly detect when the default group is already attached.
- Removed the marketing/product claim from the shared footer and deleted the matching localized strings, leaving only the product name/version and license notice.
- Hidden admin media browser: SVG assets now expose a dedicated "Copy SVG" action so the raw markup can be pasted directly into the App icon editor.
- Media library search and cards now carry the source app name, slug, URL and mode for app icons, so the index can be searched and reopened by the app context rather than only by technical asset id.
- The SSO short-lived token issued by `/api/apps/:slug/sso-redirect` now uses jsonwebtoken's `issuer` option (honoring `JWT_ISSUER`, default `frontdoor`) instead of a hard-coded `iss: 'frontdoor'` literal claim, so cookie tokens and SSO tokens stay in sync if the issuer is overridden via env. No behavioral change at the default.
- Browser tab favicon now uses `public/frontdoor-favicon-appicon.svg`, while the in-page `BrandMark` now uses the recovered `public/frontdoor-icon.svg` asset.
- The in-page `BrandMark` icon now uses a static dark mark for stronger contrast in the app header, while the browser tab favicon keeps the adaptive dark/light artwork.
- Removed unused SVG icon assets from `public` so the folder now keeps only the icons still referenced by the app.
- Audit page: branding updates now log only the changed fields, and the details column renders them as compact plain JSON instead of a full branding snapshot or heavier visual emphasis.
- Admin role actions: the role-assignment buttons now mirror the new badge language too, using a shield for `Admin` and an eye for `Admin (sola lettura)` / `Admin (read only)` instead of relying on the previous generic icon.
- Admin role badges: `Admin` and `Admin (sola lettura)` / `Admin (read only)` now use distinct icons in the admin UI, so the difference is visible beyond color alone.
- Localization/RBAC copy: admin-role actions now say simply `Admin` vs `Admin (sola lettura)` / `Admin (read only)`, removing the redundant `completo` / `full access` wording from role-assignment labels.
- Account menu: the personal Home view switch now uses the same select pattern as the personal language selector, for a more consistent menu interaction.
- Personalizza: the "Criteri e preferenze" card now uses a cleaner single-row layout for language/date/time controls, moves avatar cache into its own maintenance row with action button, and shows log retention as a full-width row with the existing slider logic.
- Personalizza: the avatar and app-icon cache cleanup buttons now share the same size and icon, and the avatar action was relabeled to "Pulisci cache avatar" for consistency.
- Personalizza: removed the extra avatar-cache helper hint from the "Criteri e preferenze" section and cleaned the unused i18n entries.
- Media Library: delete actions now use the shared confirmation dialog instead of a native browser popup, matching the rest of Frontdoor.
- Localization: language pickers now render from a shared supported-language catalog instead of hardcoded `en/it` buttons, and DB language columns no longer enforce a two-language SQLite check constraint.
- Roles/RBAC: the highest privileged backend role is now `owner` instead of `superadmin`, with startup migration converting existing databases automatically, verbose container-start logging for legacy-role rewrites, and `ADMIN_EMAILS` promoting compose-defined owners at container boot.
- Startup logs: owner-role migration now emits a single concise line when no role migration is needed, while keeping the detailed multi-line output only when an actual legacy rewrite runs.
- Admin Users UI: renamed the visible `superadmin` role label to `Owner` across badges, filters and helper text, and aligned the role filter labels to `Owner`, `Admin`, `Admin (sola lettura)` and `Utenti` with matching English strings.
- i18n: renamed the legacy role badge keys to `ownerBadge` and introduced a dedicated `userBadge` string so the user badge is capitalized without affecting lowercase narrative text.
- Frontend build: admin and auth routes now load lazily, and Vite splits the main vendor libraries into separate chunks to keep the initial bundle smaller and reduce the `500 kB` warning.
- Gestione Gruppi: the "Aggiungi membri" modal now only shows the existing-user picker; the legacy email invitation path and its backend support have been removed.
- Localizations: removed the obsolete email-invite strings from the Admin Groups language files after the modal cleanup.
- Admin route: the personalization page moved from `/admin/personalizza` to `/admin/customization` to match the new English page name and menu links.
- Personalizza Home: the desktop default view is now a true global branding setting, separate from the mobile compact forcing.
- Account menu and Home: resetting the per-user Home view now returns to the global default from Personalizza, not always to the card view.
- Account menu: the Home switch uses a subtler recessed selection state again, with readable text.
- Account menu: the Home reset row now says when the default view is in use and switches to a restore label when overridden.
- Account menu: the app-order reset row now says when the default order is in use and switches to a restore label when overridden.
- Account menu: the per-user preference sections now use compact inline restore/default pills, the Home title is shorter, and the `Ordine app` block stays hidden until the user actually has a custom app order saved.
- Account menu: the selected Home switch now keeps readable contrast between background and text.
- Account menu: the Home selector now uses a higher-contrast accent state so the selected view is easier to read.
- Account menu: the saved app-order timestamp can now be shown with a more European date format, controlled by a global Personalizza toggle.
- Personalizza Home: the 24h and European date toggles now explicitly say they only affect menu rendering, not the stored data.
- Account menu: the "Ordine app" section now shows the last saved custom order timestamp, formatted with the global 12h/24h preference.
- Back-to-top button: the floating label now reads `Torna su`.
- Account menu: the Home view segmented switch now highlights the effective current view immediately, including the global default when the user has no personal override yet.
- Account menu: the Home view choice now uses a single-line segmented switch for `Card` / `Compatta` instead of two separate stacked buttons.
- Personalizza save area: the "Stato modifiche" bar is now integrated inside each section card instead of appearing as a detached block below it.
- User detail modal: "App visibili" now closes with `Esc`, uses App-page-style mode badges, and clicking an app opens its edit modal in `Gestione App` instead of launching it.
- User detail modal: the visible-app count now shows an info icon to hint that it is clickable.
- Personalizza save area: the floating "Stato modifiche" bar has been moved into each section card, keeping the save action inside the page body without a detached duplicate block.
- Home personalization: the desktop Home view preference now lives in the database per user, and the user menu can reset it back to the global default.
- Home ordering: the custom drag-and-drop app order is now stored per user in the database instead of localStorage, with a user-menu reset back to the global order.
- Home mobile toolbar: the search field stays on its own row on small screens, while on desktop it shares the same line with the action buttons again.
- Footer: the MIT license reference in the shared footer now links to the official Open Source Initiative license page.
- Mobile toolbar layout: Home now keeps the search field on its own row on mobile, with action buttons moved below into a single comfortable row; the same mobile-only treatment now applies to the Gestione App and Gestione Gruppi primary actions, while desktop layouts stay unchanged.
- Personalizza responsive: the quick navigation panel now uses a compact grid on mobile instead of horizontal scrolling, reducing overflow and making section jumping easier on small screens.
- Footer: moved the build sigla into a shared footer shown on the login page and all authenticated pages, with the official webapp version pinned to `v1.0.0`, an open-source note, and MIT reference without a repo link.
- Admin UX: the search/filter bars on Gestione App, Gestione Gruppi, Gestione Utenti and Log now use a shared Audit-style surface with a bordered white container and consistent filter controls.
- App table: the connection filter is now a dropdown with checkbox-style options whose trigger matches the search field look and feel, and the table headers keep the original uppercase treatment while staying clickable for sorting on every field except actions.
- App table: the sortable header labels now apply uppercase directly on the clickable buttons, so the look stays consistent even though the cells are interactive; the sort marker uses chevron up/down icons again.
- App table: `AZIONI` is centered again so it visually matches the rest of the header row.
- Entra group discovery now performs a tenant-wide refresh of the group catalog via `/groups` (app-only) at the start of every login and every Force Sync, so the admin import modal reflects the current state of the tenant without waiting for a specific user to log in. Force Sync has been rewritten to iterate users (one `/users/{id}/transitiveMemberOf` call per user, app-only) instead of iterating imported groups, so it now populates both the discovery cache and per-user memberships in a single pass — and it no longer refuses to run when no Entra groups have been imported yet. Required Graph application permissions: `User.Read.All`, `GroupMember.Read.All` (and optionally `Group.Read.All`), all with admin consent — see README.
- Personalizza page no longer crashes on load because the missing `SlidersHorizontal` import has been restored, and the browser favicon now switches between the new light/dark SVGs via `prefers-color-scheme`.
- App cards no longer show the redundant external-link glyph beside the app name, long descriptions now preserve safe `target="_blank"` links, and the app editor can duplicate an existing app from the modal while preserving its icon asset.
- Entra group sync now stores the source group description in the discovery cache and uses it when importing groups, falling back to `No description available on Entra` instead of the generic placeholder.
- Gestione Gruppi and Gestione Utenti now support a faster Entra flow: detected Entra groups can jump directly into the group import modal, and user details expose a modal with the list of visible apps.
- The app info modal no longer crashes when opened, the browser tab favicon now always uses the dark artwork, the app list includes a direct jump to Gestione Gruppi with a prefilled search, and the tag field shows available labels as soon as it receives focus.

### Fixed
- Footer: the displayed app version now matches the project bump in `src/config/appInfo.js`, so it no longer stays stuck on `1.0.0` after a release update.
- Layout: the personal menu now hides the restore buttons whenever the selected home view or language already matches the current system default, even if a stale personal override was saved earlier.
- Admin Groups: the Entra import toast now uses the correct singular/plural wording from the active locale, so importing one group no longer shows a plural message.
- Admin Groups: the create-local-group modal now reads the cancel label from the shared common namespace, so the button no longer renders empty when a locale is selected.
- Account menu: changing the personal Home view no longer closes the menu, matching the language selector behavior.
- CI: group app transfer tests now work with both `better-sqlite3` and `node:sqlite` database handles, so the GitHub Actions suite no longer fails on `dbHandle.transaction is not a function`.
- Home: `Compatta` and `Raggruppa` are now mutually exclusive, with the inactive compact state using a different icon so the toggle state is easier to read.
- User avatars: users without a Microsoft or Gravatar photo now receive a generated initials placeholder image instead of a 404, so Chrome no longer logs missing-avatar requests in the console.
- Layout: the top navigation now hides the redundant Home link for plain users, the personal logout action disappears when direct SSO login is enabled, and the "default view/language" badges are no longer shown once the system defaults are already active.
- Admin Users: deleting a user now clears imported Entra membership rows as well, so the delete flow no longer fails with a foreign key constraint after restoring a populated database from another environment.
- RBAC test schema: the in-memory RBAC suite now creates `entra_user_group_memberships`, matching production and unblocking the CI visibility tests.
- Admin app clone flow: when the default group is disabled in the clone modal, the new app is no longer created with the original app's group memberships first. The follow-up group picker now controls the real final memberships, so unchecking a group removes it from the cloned app.
- Admin app table: the "Modo" badge now stays on a single line instead of wrapping when the adjacent columns need more room.
- Backup page: the download flow now reflects the real export stages with live SSE progress, green checkmarks for each included snapshot block and aligned action buttons.
- Backup page: the export and restore cards now keep their primary actions aligned at the bottom, and the export flow shows a progress bar plus checkmarked snapshot contents.
- Backup CTA in Personalizza now uses a database icon, and the page sections support hash links like `#maintenance` for direct jumps.
- Backup CTA in Personalizza now shows an icon again, matching the other actions in the Maintenance block.
- Maintenance backup CTA in Personalizza now uses a proper router link button, so the text renders correctly and opens the backup page cleanly.
- Admin media library: delete is now blocked for assets still referenced by an app or branding setting, while orphaned/old assets remain removable.
- Maintenance in Personalizza now shows a clearer backup/restore CTA button with localized label, so the owner can jump to the backup page directly.
- Backup is owner-only again: the route now matches the original permission model, and the Maintenance block in Personalizza links directly to the backup page.
- Personalizza now shows "Manutenzione" in Italian for the Maintenance section, with a clearer CTA to open Backup and restore.
- The media library is no longer presented as an on-demand-only page. The `/admin/icons` entry is now linked from the app icon cache maintenance box in Personalizza, making it easier for admins to reach.
- Media library: grouped assets now paginate 25 per page by default, with 50/75/100 options and an `Orphans` type filter. Live assets remain the default representative, orphaned members are flagged inside the expandable duplicate list, and groups made only of missing files stay hidden from the main grid unless explicitly filtered.
- Admin Groups: the expanded member/app lists now reserve scrollbar space so long lists do not overlap the right-edge action icons or other nearby elements.
- Media library asset indexing now respects the provided database handle when app icons and branding logos are archived, so isolated test databases and cache stats stay in sync.
- Admin media library previews now render the actual image/SVG first and fall back to the missing-file placeholder only if the browser cannot load the asset URL.
- Admin Users: the imported and detected Entra group badges now read the correct user-section labels and keep the compact pill style in the right-hand Entra groups panel.
- Admin Groups: Entra badges were restored to the original `main` treatment, with bold group names and the small rounded badge style from the pre-regression page.
- Media library assets now fall back to another duplicate with the same content hash when the representative file is missing, so `/admin/icons` and the download link stay usable after partial file loss.
- Media library assets now resolve from the existing app icon and branding caches, and startup refreshes the index instead of copying files into a separate media-library directory.
- Startup migration: existing databases without the new `media_assets.app_slug` column no longer crash on boot; the column is ensured before the related index is created.
- POST SSO redirect: the auto-submitted form was being blocked by helmet's default `form-action 'self'` CSP directive when the target app lived on a different origin (e.g. `autoprompter.coolify.logotel.cloud/api/.../sso-callback`). The `/sso-redirect` handler now sets a per-response CSP that allows `form-action` only towards the configured target app origin, leaving the global CSP untouched.
- Docker image: production runtime now copies the shared language catalog into `/app/shared`, fixing the startup crash introduced by the new language-preference imports.
- App editor: the duplicate action, icon mode buttons, icon helper text and SSO labels are now fully localized; the Customize logo picker text is easier to read, and changing the default language no longer re-translates the page before saving.
- Apps: the connection filter now shows the Entra App option correctly, the group/user confirm dialogs use the localized cancel label, the superadmin deactivate action shows the proper blocked message, and the Customize logo picker now uses translated file controls instead of the browser default text.
- Admin App and Groups: the quick filters now automatically reset back to the full page once there are no more unassigned apps or problematic groups left to show.
- Admin App: the orphan-app info box now reads from the correct `admin.apps` translation namespace, preventing the page from crashing on render.
- Admin App: the orphan-app box now lists the actual unassigned apps and lets you open each app's editor directly from the warning.
- Admin Groups: the incomplete-groups warning now lists the actual problematic group names and lets you jump straight into each group's details.
- Admin App and Groups: the orphan/incomplete alerts now use a shared amber warning banner style so they look more standard and consistent.
- Admin App and Groups: both warning areas now sit apart from the table and expose a compact text link inside the warning box to show only unassigned/problematic items.
- `AdminGroups`: the "Nuovo gruppo da Entra" button no longer crashes the page with `selectedEntraGroups.includes is not a function`. The click handler was passing the React `SyntheticEvent` as the first argument to `openEntraImport`, which since the default-args refactor uses it as the `prefillGroupIds` array — the event object would land in state and break the next render. Wrapped the handler in an arrow function so `openEntraImport()` is called with its defaults.

## [1.1.0] — 2026-04-21

### Added
- **`GET /api/apps/bulk`** (X-API-Key auth): exports full metadata of all apps (active + inactive) for server-to-server sync. Returns id, name, slug, description, long_description, icon, target_url, is_active, sort_order, mode, sso_endpoint, sso_method, tags (parsed JSON), created_at, updated_at. Counterpart of the existing `POST /api/apps/bulk` — together they allow round-trip read/write of the app catalog.
- Personalizza Home: added a global toggle to show menu dates in a more European day/month/year format.
- Personalizza Home: added a global toggle to show menu timestamps in 24-hour format.
- Personalizza page: added a per-user Home desktop view dropdown under the Home section, moved the Mobile section after Criteri, and refreshed the Mobile block icon.
- Layout nav: the account dropdown next to the avatar/name now exposes the per-user Home view preference and writes it to the database.
- Personalizza: added a dedicated Mobile section with a mobile-compact Home default toggle and a mobile-only hero hide toggle.
- Roles: introduced `superadmin`, `admin`, and `admin_readonly`, with compose-defined superadmins kept out of the UI for demotion/deletion.
- Admin UX: added a dedicated `Audit` page for privileged actions, visible only to superadmins, with search, retention filters, and pagination.
- Log pages: added search, period filters, and page-size selection up to 250 rows.
- Audit page: added a superadmin-only admin filter so privileged actions can be narrowed to a single actor.
- Retention: logs and audit rows older than 90 days are purged automatically at startup and then once per day.
- Admin UX: `admin_readonly` users can view admin pages but cannot modify apps, groups, or users.
- Personalizza page: sticky save bar, quick navigation sidebar, and grouped sections for Login, Home, Gestione App and Criteri di conservazione.
- Personalizza page: log retention selector from 0 to 90 days with deferred purge warning, plus avatar cache refresh in the conservation section.
- Personalizza page: save success/error feedback now appears in the sticky bottom bar, and the section navigation no longer breaks the mobile layout.
- Personalizza page: fixed the top spacing of the first visible section by replacing `space-y` with a flex gap so hidden mobile navigation does not add extra margin.
- Personalizza page: added a maintenance action to refresh the cached user avatars for Microsoft/Gravatar updates.
- Personalizza page: aligned the `Home` and `App` section icons with the global top navigation for a consistent look and feel.
- BrandMark: removed the decorative shadow/background treatment so the new transparent favicon artwork renders cleanly.
- Layout nav: renamed the top-level Home entry to `Home` and the admin catalog entry to `App`.
- Admin Users: clarified the role action labels to distinguish `admin completo` from `admin sola lettura`.
- Modal UX: `Esc` closes admin modals, with a discard confirmation when there are unsaved changes.
- Admin branding: new toggle to hide the Home hero banner and a tenant-wide option to skip the login page and go straight to Microsoft SSO.
- Admin UX: replaced browser `confirm()`/`alert()` dialogs with inline page notices and custom confirmation modals in Gestione App, Gestione Gruppi and Gestione Utenti.
- Admin UX: search field in Gestione App and cross-search in Gestione Gruppi for group names plus associated app names/slugs.
- New app mode `entra-app`: launches Microsoft Entra SSO via MyApps launcher (`launcher.myapps.microsoft.com/api/signin/<APPLICATION_ID>?tenantId=<TENANT_ID>`), reusing the `sso_endpoint` field for the Application ID.
- DB migration on startup: expands `apps.mode` CHECK constraint to include `entra-app` for existing databases (table reconstruction pattern).
- `AppCard`: violet `entra` badge for `entra-app` mode apps, consistent with admin panel.
- `AppIcon`: emoji/text icons now rendered inside a fixed-size flex container matching image dimensions, ensuring visual consistency between emoji and SVG/image icons at every size.
- `Home`: compact list view — toggle "Compatta" in toolbar, now backed by the authenticated user's database preference and resettable to the global default; apps rendered as dense horizontal rows with icon, name, description, tags and badges in a single line.
- `AppCard`: extracted shared `InfoModal` component to avoid duplication between card and compact layouts.
- `AppCard`: app icons on the Home card are now clickable and open the app link like the name and description.
- Admin UX: search fields in Gestione App, Gestione Gruppi and Gestione Utenti now include a clear button and support `Esc` to clear the current query.
- Admin UX: the Entra app creation field no longer pre-fills `/sso`; it now starts empty and prompts for the Microsoft Entra Application ID.
- Home page: favorites are now pinned at the top of the grid (above non-favorites).
- Home page: drag-and-drop reordering of app tiles with `@dnd-kit/sortable`; personal order is now persisted per user in the database. Drag handle appears on card hover (top-left grip). Drag is disabled in group-by-tag view and while search/tag filters are active to avoid surprising jumps. Cross-section drags (fav ↔ non-fav) are blocked so the "favorites first" invariant always holds.
- Home page footer shows the build's short commit SHA (e.g. `vd83c54e`). Injected at build time by Vite via a `__COMMIT_SHA__` global, resolved from `git rev-parse --short HEAD` with a fallback to the `VITE_COMMIT_SHA` env var. When neither is available (e.g. Docker builds without `.git` in the context), falls back to a compact UTC build timestamp (e.g. `v20260415-1147`) so the footer always shows a meaningful version string.
- New `POST /api/apps/:slug/track-access` endpoint records an access_logs row for a given app. Authenticated + RBAC-gated. Frontend calls it fire-and-forget from `AppCard.handleClick` before opening the target URL in a new tab. Previously only apps with `mode='redirect'` produced access logs (via the `/sso-redirect` server round-trip); apps with `redirect-plain` or `shared-cookie` modes bypass the server on click and were invisible in the access log. This endpoint closes that gap.
- App icon uploads now support pasted images, pasted SVG, and file upload, with cached assets stored on the data volume and icon rendering falling back to emoji when assets are missing.
- New app creation now only asks whether to include the default group; the follow-up group assignment modal opens only when default is not selected, with search and scroll support for existing Frontdoor groups.
- `Personalizza` now exposes global controls for home branding, badge visibility, and app mode visibility.
- App tags are normalized case-insensitively so tag grouping and filters do not duplicate `AI`/`ai` variants.
- GET `/:slug/entra-redirect` endpoint with RBAC check and access logging, redirecting to the Entra MyApps launcher URL.
- Admin UI: violet "Entra App" mode button, Application ID input field, and `entra` badge in the app table.

### Changed
- **`POST /api/apps/bulk`**: API-key validation extracted into a shared `requireBulkApiKey` helper also used by the new GET endpoint. Now returns **503** when `ADMIN_API_KEY` is not configured on the server (previously surfaced as a misleading generic 401).
- `AppCard` is now a `forwardRef` component and accepts optional `dragHandleProps`, `dragging` and `style` props for sortable integration.
- Dockerfile builder stage now installs `git` so the commit SHA can be resolved inside the Docker build context.
- `.dockerignore` no longer excludes `.git` (required for the commit SHA lookup; trivial build-context size impact).
- Rate limits on `/api/auth/microsoft`, `/api/*` and RBAC mutation endpoints are now tunable via env vars (`AUTH_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_WINDOW_MS`, `API_RATE_LIMIT_MAX`, `API_RATE_LIMIT_WINDOW_MS`, `RBAC_RATE_LIMIT_MAX`, `RBAC_RATE_LIMIT_WINDOW_MS`). Defaults have been significantly raised (auth 10→5000/15min, api 100→6000/min, rbac 120→500/min) to support shared-NAT corporate deployments where hundreds of users share a single public IP.

### Fixed
- Entra App clicks now write only one access log row: the frontend no longer sends the extra `track-access` request for `entra-app`, avoiding the duplicate audit/access entry caused by the server-side redirect already recording the action.
- Account menu and Home reload: `/api/auth/me` now returns the full user preference payload again, so a hard refresh no longer drops the saved app order and its timestamp back to the global default.
- Account menu: custom app order and its saved timestamp are now kept in the local user cache too, so a hard refresh no longer falls back to the global order while the profile rehydrates.
- Account menu: the Home view switch no longer mixes the mobile compact default with the desktop preference, so the highlighted state now matches the actual desktop view.
- Gestione App: the deep-link handler for `?edit=` no longer trips a render-time reference error, so the page loads correctly again.
- `server/db.js`: expands user roles and RBAC audit target types on startup for existing databases, mapping legacy admins to `superadmin`.
- `server/routes/auth.js`: compose-defined admin emails are auto-promoted to `superadmin`, and privileged logins are recorded in the audit trail.
- `server/routes/apps.js`, `server/routes/groups.js`, `server/routes/users.js`, and `server/routes/branding.js` now enforce viewer/editor/superadmin role splits instead of a single `admin` gate.
- `src/components/Layout.jsx` and `src/App.jsx`: admin navigation and routes now hide Log/Personalizza from `admin` and `admin_readonly`.
- `src/pages/AdminLogs.jsx`: log loading now refreshes correctly when search, retention, or page size changes.
- `src/pages/Personalizza.jsx` and `src/components/UserAvatar.jsx`: avatar cache refresh now busts both the server cache and the browser cache-buster so updated Microsoft profile photos appear immediately.
- `server/services/avatars.js`: avatar refresh now prefers Microsoft Graph app-only photos when available, so Gravatar does not win after a cache reset.
- `server/routes/logs.js`: audit log rows now include `actor_id`, so the Audit page can render the actor avatar again.
- `server/routes/logs.js`: Log and Audit timestamps now parse SQLite UTC values correctly before formatting them in the configured `TZ`.
- `server/routes/logs.js`: log retention purge now honours the configured retention setting, including `0` for logless mode.
- `server/db.js` and `server/services/branding.js`: persisted `log_retention_days` in branding settings with a 0-90 day range.
- `src/components/BrandMark.jsx`: updated the app mark to reuse the new `public/favicon.svg` artwork everywhere it is rendered.
- Entra group discovery at login now uses an app-only Microsoft Graph token (`/users/{id}/transitiveMemberOf`) instead of a delegated `/me/transitiveMemberOf` call. On tenants with nested group structures, the delegated path with the minimal `User.Read` scope returns `displayName: null` for transitive memberships, so Frontdoor's cache ended up with IDs instead of names for most groups. The app-only path reliably returns `displayName` for both direct and transitive memberships, using the `GroupMember.Read.All` application permission already required by Force Sync — no additional Azure consent needed.
- `Ripristina applicazioni dimostrative` now reinserts missing demo apps without reusing conflicting IDs, so it appends the demo catalog instead of failing on `apps.id`.
- `Sincronizza gruppi` now resyncs imported Entra groups through app-only Graph group membership reads and surfaces sync errors in the page banner under the Gestione Gruppi header.
- `SortableAppCard` now forwards `showModeBadges` and `compact` props to the underlying `AppCard`. Previously these were silently dropped by the wrapper, so in the drag-enabled home view (default view without filters/grouping/compact) the mode badges (ext / SSO / entra) stayed always visible regardless of the `Mostra badge ext / SSO sulle app` toggle in Personalizza.

### Security
- `server/routes/logs.js`: `JSON.parse` on `rbac_audit_logs.details` wrapped in try/catch — prevents 500 crash on malformed entries.
- `server/routes/auth.js`: removed PII (email) from all `console.log/warn` calls; replaced with opaque IDs (`microsoftId` pre-login, `user.id` post-login).
- `server/routes/auth.js`: user profile data (email, role) no longer passed as URL query param in post-SSO redirect — frontend now calls `/api/auth/me` to retrieve profile via httpOnly cookie, preventing leakage in browser history, server logs and Referer headers.
- `server/routes/auth.js`: replaced SQL string interpolation in role-promotion UPDATE with two separate parameterized statements.
- `server/routes/auth.js`: added comment on single-instance limitation of in-memory CSRF state store.

## [1.0.0] — 2026-04-11

### Added
- Authentication gateway with Microsoft SSO (@azure/msal-node)
- App catalog with search, tags, favorites, group-by-tag view
- RBAC system: user groups with per-group app visibility
- Three app modes: redirect (SSO JWT), shared-cookie (wildcard domain), redirect-plain (external link)
- Admin panel: manage apps, users, groups
- User pre-registration by email (before first SSO login)
- Access logs with pagination and analytics (top apps, unique users)
- RBAC audit trail logging
- Bulk app upsert API (for CI/automation, API key auth)
- Auto-seed example apps on first startup
- Docker multi-stage build
- Rate limiting on auth and API endpoints
- Security hardening: helmet, CSP, httpOnly cookies, SSRF protection, parameterized SQL
- RBAC unit tests (node:test + node:sqlite)

---

## Roadmap

- [ ] Support for additional SSO providers (Google, SAML)
- [ ] App health check monitoring
- [ ] User self-service profile page
- [x] Dark mode (light, dark and auto per user)
- [x] i18n support (English and Italian)
- [ ] Enable the plugin platform (currently locked off)
- [x] Backup and restore improvements (#44)
