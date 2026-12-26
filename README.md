# MIDSA

The MSU-IIT DOST Scholars’ Association website serves news, scholar resources, contact information and a password-protected news editor. It uses HTML, CSS, JavaScript and a Django server. See the [architecture decision and module contracts](docs/ARCHITECTURE.md).

[Desktop home](docs/screenshots/home-1440.png) | [Mobile home](docs/screenshots/home-390.png) | [Sample news archive](docs/screenshots/news-390.png) | [Officer sign-in](docs/screenshots/editor-login.png) | [Article editor](docs/screenshots/editor-form.png) | [News hover](docs/screenshots/news-popout.png)

## Run locally

Use Python 3.12 from the repository root. On Windows with PowerShell, run

~~~powershell
python -m venv .venv
$env:PYTHON = (Resolve-Path .venv\Scripts\python.exe).Path
& $env:PYTHON -m pip install -r requirements.txt
& $env:PYTHON manage.py migrate
& $env:PYTHON -B server.py
~~~

On macOS or Linux, run

~~~sh
python3 -m venv .venv
export PYTHON="$PWD/.venv/bin/python"
"$PYTHON" -m pip install -r requirements.txt
"$PYTHON" manage.py migrate
"$PYTHON" -B server.py
~~~

If using uv, use `uv venv --python 3.12 .venv` and `uv pip install -r requirements.txt` instead of the venv and pip commands. Set PYTHON as above.

Open [the site](http://127.0.0.1:8000/) or [the editor](http://127.0.0.1:8000/admin.html). The terminal prints a temporary editor password unless you provide one. Stop with Ctrl+C.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `MIDSA_SECRET_KEY` | Random per process | Django signing secret. Supply through the environment for persistent sessions. |
| `MIDSA_DATA_DIR` | `var/` | Private SQLite and cover directory. Keep outside asset directories. |
| `HOST` | `127.0.0.1` | Listen on this computer only |
| `PORT` | `8000` | HTTP port |
| `MIDSA_ADMIN_PASSWORD` | Random on each start | Shared editor password. Supply through the process environment if needed. |

The server does not load a `.env` file. Keep credentials out of Git. Install the pinned Python packages in [requirements.txt](requirements.txt). Serving the included assets needs no npm build. A fresh server has no saved stories. The public pages show a [labeled local preview](#preview-the-sample-articles) until a story goes live. Editing requires the server.

## Issue 0 design implementation

This pass applies the [enhancement plan](docs/MIDSA-DESIGN-REVIEW.md) to the existing pages. [Issue 0 (GitHub #14)](https://github.com/calvynddb/dasig-midsa/issues/14) is complete. Work through [issues #1–13](https://github.com/calvynddb/dasig-midsa/issues) in order, verifying each before closure. [Issue #13](https://github.com/calvynddb/dasig-midsa/issues/13) tracks release approval.

| Area | What changed |
| --- | --- |
| [Home](midsa.html) and [home.js](home.js) | The supplied logo sits above the MIDSA name in a full-width mosaic of animated blue shapes. The opening adapts to desktop, tablet, phone and short landscape screens. Service links appear immediately. One large lead tile and up to two supporting tiles show featured stories first, then the newest stories. About MIDSA and its expandable programs follow News. Partnerships, a full-width Help Desk and Resources complete the page in that order. |
| Navigation and layout | [site.css](site.css) and [site.js](site.js) provide local type, a keyboard menu, skip links and focus indicators. The public pages share a header and footer. Navigation remains available without scripts. Programs and partnerships have a distinct boundary. Placeholder social links and sample footer text are gone. |
| Resources and Help Desk | Home sections link to [MSU-IIT](https://msuiit.edu.ph/offices/admissions/index.php), [DOST-SEI FAQs](https://helpdesk.sei.dost.gov.ph/faqs?category=resources), [DOST-SEI Helpdesk](https://helpdesk.sei.dost.gov.ph/) and MIDSA email. No messages or personal records are collected on the site. |
| [News](news.html) and [archive.js](archive.js) | The first result leads a responsive grid. Search titles and summaries, filter by category, clear filters and share the result URL, e.g. `news.html?category=events&q=assembly`. Invalid categories, no results, an empty archive and connection errors have distinct messages. |
| [Articles](article.html) and [story.js](story.js) | `article.html?slug=your-story` retains the story address. Readers can return to filtered results, see bylines, dates, captions and credits, and find related articles. Missing stories and temporary failures have different actions. [midsa-news.js](midsa-news.js) shares formatting and loading logic. |
| [Editor](admin.html) and [editor.css](editor.css) | Responsive list and form, visibility labels, article and listing previews, cover crop and accessibility fields, inline validation, unsaved-change prompts, session recovery and deletion confirmation. |
| [Server](server.py) | Preserves saved slugs, validates calendar dates, uses Philippine time, stores cover metadata and limits static GET and HEAD requests to public files. The existing JSON API and shared editor login remain in place. |

The current Help Desk offers contact links. Resources points to external sources. Individual officer accounts, a role-based workspace, versioned documents, tickets and AI assistance remain backlog items. The separate `publishing/` and `support/` drafts are outside the running site and its dependency list.

## Project-local dependencies

[package.json](package.json) declares the tools. [package-lock.json](package-lock.json) pins the complete npm dependency tree. Use Node.js 24 and npm 11 to reproduce the development setup. Run these commands in the repository root.

~~~sh
npm ci --ignore-scripts
npm ls --depth=0
~~~

| Development dependency | Version | Use |
| --- | --- | --- |
| `@fontsource-variable/manrope` | 5.3.2 | Body type and license |
| `@fontsource-variable/montserrat` | 5.3.1 | Headings, wordmark and license |
| `sharp` | 0.35.6 | Resize the supplied logo |
| `playwright` | 1.66.1 | Browser regression checks and optional screenshots |

No global npm tools are required. Keep npm optional dependencies enabled for Sharp's platform binaries. Reinstall the local browser engines after a clean `npm ci`, which replaces `node_modules`.

### Brand assets and motion

The only image used from the supplied branding archive is `MIDSA Logo.png`. Keep the original outside the public tree. To rebuild the included files, extract the logo into a directory and run the following commands from the project root.

~~~sh
npm run fonts
node tools/branding.cjs "path/to/00 Branding"
~~~

- [tools/branding.cjs](tools/branding.cjs) resizes the logo proportionally to 480px wide and saves [assets/logo.png](assets/logo.png). The mark retains its original colors.
- [tools/fonts.cjs](tools/fonts.cjs) copies Latin variable WOFF2 files and the SIL Open Font License for [Manrope](assets/manrope-LICENSE.txt) and [Montserrat](assets/montserrat-LICENSE.txt). Both fonts load locally.
- The logo and MIDSA name stay still above the same five-column, four-row grid on desktop and phones. Seven of the 20 panels flip at staggered intervals. Each starts blank and reveals `[placeholder]` on the reverse. Both faces and the surface beneath them use the logo’s blue (`#0065C7`). The grid is borderless. A soft shadow appears only during the flip, and a half-turn takes about one second. The pause control sits at the lower right. Motion stops offscreen and stays off without JavaScript.
- The News grid continues into the margins. On desktop, the lead spans two rows beside two shorter headlines. The images fill the remaining space above compact captions. On a fine pointer, the story face moves forward 5.75rem in perspective and tilts up to 4.5 degrees on each axis. The link stays in place. The 180ms ease-in-out transition also gives keyboard focus a visible lift. The three main stories open with one tap. The archive reflows after filtering.
- About MIDSA uses the association’s supplied statement on scholar welfare, DOST-SEI, #PatriotScholar and MSU-IIT values. A review using Damir Sokolovsky’s [Unslop](https://heydamir.design/unslop) skill (CC BY 4.0) informed the single-blue palette, simple cover blocks and removal of decorative separators.
- Phones keep the white header, a scaled hero and the three links to News, Resources and Help Desk. In portrait, the lead story spans both columns above two supporting stories. Wider landscape phones place the lead beside two stacked stories. **See more** opens the full archive. Enlarged text can reflow into a single column. The archive uses a searchable list.
- Same-page links scroll smoothly. Supported browsers crossfade and move the page content slightly on same-origin navigation, keeping the shared header steady. When the article cover is ready at first render, supported browsers animate the selected news image into its new position. A late cover falls back to the page transition without blocking navigation. Other browsers use standard links. Reduced motion disables the flips, lifts, smooth scrolling and page transitions.
- Design references include [Wide’s editorial grid](https://tympanus.net/codrops/2026/09/28/wide-template/), [Aceternity’s cell timing](https://ui.aceternity.com/components/background-ripple-effect), [Rest of World’s use of cobalt](https://restofworld.org/inside/design-color-refresh/) and [Studio & Marie](https://www.studioandmarie.com/). The review led to a clearer type hierarchy, higher contrast for story dates and the removal of decorative archive numbers.
- The implementation uses [CSS 3D transforms](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/transform-style) and [native cross-document transitions](https://developer.chrome.com/docs/web-platform/view-transitions/cross-document). No frontend framework or animation package is required.
- The approved contacts are `midsa@g.msuiit.edu.ph` for general inquiries and `midsapartnerships@gmail.com` for partnerships. Confirm program descriptions and logo usage with MIDSA before release.

### Preview the sample articles

[news-data.js](news-data.js) provides nine fictional stories across Announcements, Events and Community. Each sample has a date, byline, summary and article body. The **Sample articles** label identifies the preview. Each sample reserves its image area with a plain block labeled `[placeholder]` on Home, News, article pages and related stories. The lead starts at 16:9 and supporting images at 2.25:1 on desktop. Both grow to fill their grid cells. In phone portrait view, the supporting covers start at 16:9 and share a row. Sample article covers use 16:9. Published stories show their own covers or omit the image if none was provided. On tablets and desktops the home page shows three main headlines and up to six more stories with covers. On wide screens, four image panels flank the headlines and two span the bottom row. When fewer than six covers are available, the panels sit below the headlines. Hover or focus a panel to reveal its category, date, headline and summary. Press Escape to dismiss the preview. On touch tablets, tap a panel to preview it and tap again to read. Phones omit these panels. Tap any of the three main stories to read or choose **See more** to open the archive. Open [News](http://127.0.0.1:8000/news.html) for all nine, search for “calculus” and open the result to check the reading layout.

- Direct file previews use the samples. On `localhost`, `127.0.0.1` and IPv6 loopback, samples appear only when the public API returns an empty list. Open [the empty archive](http://127.0.0.1:8000/news.html?empty) to bypass them for that page.
- Once a story is public, reload to see only published content. If the last story leaves the feed, samples return locally. Other hosts show the real empty state. A failed request shows a retry action.
- Samples never enter SQLite, the editor, uploads or the public API. Editing the samples in the JavaScript file changes the preview only.

## Publish a story

1. Open **Officer login**, sign in and choose **New article**.
2. Enter a title, summary, article text and byline. Review both the article and news listing previews. Use a blank line between paragraphs, `## Subheading` in its own block and `**bold**` for emphasis. HTML appears as text.
3. Optionally paste an HTTPS cover URL or upload JPG, PNG, GIF or WebP up to 5,000,000 bytes. Check the crop. Describe informative images and supply a caption and credit. Leave alternative text empty for purely decorative images.
4. Choose a category or use **Add category**. Check the unique slug before the first save. Use lowercase letters, numbers and single hyphens. Existing addresses stay fixed.
5. Select **Draft** to keep the story off the public feed. Choose **Publish** and a future date to schedule it. Visibility changes at midnight Philippine time (UTC+8) when the feed is next requested. **Feature on the home page** gives a public story priority.
6. Choose **Save article**. To withdraw a story, save it as a draft. Deletion is permanent. Sign out when finished.

## Browser checks

Run `npm run build` for JavaScript syntax, Django system checks and isolated route tests. The default browser suite uses installed Google Chrome. Set `PYTHON` to a Python executable if `python` is unavailable. On PowerShell, install the extra Playwright engines inside this project for the full run.

~~~powershell
$env:PLAYWRIGHT_BROWSERS_PATH = '0'
& .\node_modules\.bin\playwright.cmd install firefox webkit
npm test
npm test -- --all
~~~

On macOS or Linux use `PLAYWRIGHT_BROWSERS_PATH=0 ./node_modules/.bin/playwright install firefox webkit` and `PYTHON=python3 npm test -- --all`. Add `--screenshots` after `--all` to refresh [docs/screenshots/](docs/screenshots/) in Chrome.

[tools/check.cjs](tools/check.cjs) copies the website to a temporary directory and starts a loopback server with a random password. It creates and removes synthetic news there. It never writes to your working news database or uploads. Checks include eight viewport sizes from 320 to 1440px, keyboard navigation, missing fonts, all 20 hero tiles in five columns and four rows, matching front and back colors, reverse-side labels, pause and resume, story lift and return, panel placement, mouse and keyboard previews, tablet touch previews, phone shortcuts, the three-story phone layout and its archive link, reduced motion, sample cover dimensions and labels, the empty archive, 200% root text, disabled scripts, API outages, upload, scheduling, publication, search, stable URLs, long articles and access checks. Release approval remains open.

## API and data

| Method and path | Access | Result |
| --- | --- | --- |
| `GET /api/news` | Public | Published articles dated today or earlier and category list |
| `POST /api/login` | Public | Exchange the password for a token |
| `GET /api/admin/news` | Editor | All stories, categories and the server's local date |
| `POST /api/admin/articles` | Editor | Create a story |
| `PUT /api/admin/articles/<slug>` | Editor | Update the story at its existing address |
| `DELETE /api/admin/articles/<slug>` | Editor | Permanently remove a story |
| `POST /api/admin/categories` | Editor | Add a category |
| `POST /api/admin/upload` | Editor | Store an image and return its access-controlled URL |

The editor sends `X-Admin-Token` after login. Every password holder has full editor access. Tokens live in server memory for eight hours. Signing out clears the browser token. Restarting the server invalidates all sessions. There is no revision history or individual access control. The archive loads all public stories at once, without pagination.

### Storage and cover access

Run `python manage.py migrate` before first use and after schema changes. Use the project virtual environment for all commands below. In PowerShell, substitute `& $env:PYTHON` for `python` if the environment is inactive.

Django stores articles and categories in `var/portal.sqlite3` and uploads in `var/media/covers/`. Keep the whole data directory private. Only Django should serve `/uploads/`. A visitor can fetch a cover when at least one published story using it has reached its publication date in Manila. Editors can preview private uploads with their token. External HTTPS images remain under the host's access rules. Signed URLs can exceed 2,048 characters. The editor preserves the encoded path and query. The full JSON request must fit within 1,000,000 bytes.

Uploads accept JPEG, PNG, GIF and WebP files up to 5,000,000 bytes, 25 million pixels per frame and 100 million pixels in total. Deleting an article preserves its image for other stories. With the server stopped, review unattached files older than 24 hours using `python manage.py cleanup_media --dry-run`. Run `python manage.py cleanup_media --apply` to remove them. This includes unsaved uploads. Retry failed deletions after correcting file permissions.

### Import existing stories

Stop the server and keep a private copy of the original `news.json` and `uploads/`. After running migrations, run these commands in the project root. Skip this step on a new installation.

~~~sh
python manage.py import_news --dry-run
python manage.py import_news
~~~

Use `--source DIRECTORY` when the two inputs live elsewhere. Both commands check the records and stage new images in temporary storage. The dry run lists new and unchanged records, publication counts, unattached images and skipped files. It leaves the database and permanent covers unchanged.

The importer skips only regular files named `desktop.ini`, `Thumbs.db` or `.DS_Store`, regardless of case, and only if no article references them. Review any other unexpected files, links, junctions or directories. Resolve missing covers, corrupt files and conflicting records in a working copy of the source before retrying. The import writes only after validation succeeds. Identical records are skipped. If a write fails, the command rolls back database changes and reports any new files it could not remove.

Check a published story, a draft and a scheduled cover. Retain the originals until you have tested recovery.

### Backup and restore

Stop the server and other writers. Use a private backup location outside the project and data directory.

~~~powershell
python manage.py backup_portal --output ../midsa-backups
$backup = (Get-ChildItem ../midsa-backups -Directory -Filter midsa-backup-* | Sort-Object Name -Descending | Select-Object -First 1).FullName
python manage.py restore_portal $backup --verify-only
~~~

Confirm that `$backup` is the intended snapshot. Use only trusted backups from the same migration version. Verification checks database integrity, file sizes and checksums. Store backups with restricted access because they include drafts.

Run `python manage.py restore_portal $backup` for an empty installation. Add `--replace` to replace existing data. The command verifies a staged copy and prints the previous directory location for rollback. Restart the server and verify a known published story, a draft and an image. To roll back, stop the server, move the restored directory aside and rename the previous directory to the original data directory name.

### Recover a backup from before migration 0003

For backups from the earlier version of issue #3, use a separate checkout of the matching revision (such as `d488520` for migration 0002). Set `MIDSA_DATA_DIR` to a new, empty private directory outside both checkouts. Verify and restore the trusted backup there with the matching revision. Keep the original snapshot intact.

With the server stopped, switch to the updated checkout while keeping the same data directory. Run `python manage.py migrate`, confirm the stories and covers, then create and verify a new backup. The updated verifier requires the current migration history.

## Troubleshooting

- If news fails to load, open the server address and check `/api/news`. An empty feed is normal before the first publication.
- If login expires, sign in again. Check the server terminal for the current password if none was configured.
- If a story is missing, check visibility and the Philippine publication date. Search the archive for older stories or stories without covers.
- If tests cannot launch a browser, check Chrome, the local engine install and the Python executable.
