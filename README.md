# MIDSA

This Django portal brings together news, a document library, reviewed answers, private support requests and officer accounts. See the [engineering verification matrix](docs/RELEASE-13.md), [architecture](docs/ARCHITECTURE.md), [current MIDSA design language](docs/MIDSA-BRAND-GUIDE.md) and [historical design review](docs/MIDSA-DESIGN-REVIEW.md). Publication requires separate approval.

For a disposable seeded SQLite preview see [local preview](docs/VERCEL.md#local-preview). For hosted environments see [Vercel configuration and private storage](docs/VERCEL.md). The SQLite and filesystem instructions below apply to local installations.

## Run locally

Use Python 3.13 from the repository root. On Windows with PowerShell, run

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

If using uv, use `uv venv --python 3.13 .venv` and `uv pip install -r requirements.txt` instead of the venv and pip commands. Set PYTHON as above.

Open [the site](http://127.0.0.1:8000/) or [the officer workspace](http://127.0.0.1:8000/officers/). Follow [account bootstrap and turnover](docs/OFFICER-ACCESS.md) to create the first custodian before signing in. Stop with Ctrl+C.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `MIDSA_SECRET_KEY` | Random per process | Django signing secret. Supply through the environment for persistent sessions. |
| `MIDSA_DATA_DIR` | `var/` | Private SQLite and cover directory. Keep outside asset directories. |
| `HOST` | `127.0.0.1` | Listen on this computer only |
| `PORT` | `8000` | HTTP port |
| `MIDSA_HTTPS` | Off | Set to 1 only behind correctly configured HTTPS for secure cookies and redirects. |
| `MIDSA_ALLOWED_HOSTS` | Loopback only | Comma-separated exact hostnames. Set explicitly for staging. |

Supply settings through the process environment. Django reads no .env file. The checked-in assets work without a frontend build. Fresh installations show a genuine empty state.

## Issue 0 design implementation

[Home](portal/templates/reading/home.html) links directly to news, resources and help. Navigation, search, forms and article pages work without scripting. The static homepage and sample feed have been retired. The archive preserves category, year, search and page in the address and shows nine results per page. Existing links to /midsa.html, /news.html, /article.html?slug=your-story and /admin.html still work. Missing stories return 404. Storage failures return 503 with a retry path.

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
- The mark sits above the wordmark in a solid blue center. The surrounding rectangles use tonal blues when no photographs are cleared. Only the outer tiles flip. Use the lower-right button to pause or play. Scrolling the hero out of view or hiding the tab suspends playback without changing the button setting. With reduced motion or without JavaScript the mosaic stays still.
- News links keep a fixed hit area while the inner sheet tilts for fine pointers. Supporting browsers animate same-origin page changes and match covers by article slug. Reduced motion disables these effects.
- Home pairs a lead story with up to two smaller items. Phones stack them in reading order. Missing covers leave the headline, category and date visible.
- About MIDSA uses the association’s supplied statement on scholar welfare, DOST-SEI, #PatriotScholar and MSU-IIT values. A review using Damir Sokolovsky’s [Unslop](https://heydamir.design/unslop) skill (CC BY 4.0) informed the single-blue palette, simple cover blocks and removal of decorative separators.
- Phones keep the white header and the three links to News, Resources and Help Desk.
- The supplied contacts are `midsa@g.msuiit.edu.ph` for general inquiries and `midsapartnerships@gmail.com` for partnerships. Confirm program descriptions and logo usage with MIDSA before release.

#### Self-hosted motion assets

The reading template loads GreenSock GSAP 3.15.1 core and ScrollTrigger under the [Standard No Charge license](https://gsap.com/standard-license/). The original copyright and license banners remain in both files. See the [GSAP documentation](https://gsap.com/docs/v3/) and [technical references at the supplied revision](https://github.com/greensock/gsap-skills/tree/aed9cfd3277740755f6bfc1155c7aa645403b760).

To reproduce the pin, copy the following files byte for byte from the verified gsap 3.15.1 npm archive. Check each destination with PowerShell Get-FileHash (SHA-256). The reading template also pins SHA-384 subresource integrity. Git preserves exact line endings. Only these two script paths are added to portal/urls.py.

| Archive path | Destination | SHA-256 |
| --- | --- | --- |
| package/dist/gsap.min.js | assets/gsap-3.15.1.min.js | 3D1BEA374AB1B703CC5C4105358EEC63C4465EFDC573931DC116E34A0A190C1B |
| package/dist/ScrollTrigger.min.js | assets/ScrollTrigger-3.15.1.min.js | B5BB360661F478F0FF6FFA11500D8CE5E2B6AAF6F7288237CDCA3AAC9548035A |

A single 14-second timeline drives four compact or eight desktop tiles. ScrollTrigger batches one-time entrances below the fold. Cards tilt inside fixed links. Page and cover transitions use native browser support. If the core fails to load, CSS supplies the flips and card motion. If only ScrollTrigger fails, content stays visible without entrances. No CDN or runtime package installation is needed.

### Public reading and image clearance

[Public views](portal/reading.py) use `Article.objects.live()` for home, archive, detail, related links and mosaic selection. No sample content is substituted on loopback. Use Django tests for synthetic examples.

To enable photos, set `MIDSA_MOSAIC_COVERS` in Django settings to an ordered mapping of cleared article slugs to their exact local `MediaAsset.checksum` values. Leave it empty until communications approves reuse, credit terms and center crops on desktop and phone. Only choose photos cleared for decorative use without an adjacent credit. The first four distinct matching local files appear. Replacing a cover with different bytes or withdrawing the story removes that selection on the next request.


## Officer work

Use [individual accounts](docs/OFFICER-ACCESS.md). The work queue separates assignments and displays counts based on current access. Sign out when finished. The [news and documents guide](docs/EDITORIAL-RESOURCES.md) covers approval, correction, versioning, scheduling and withdrawal. See [Help Desk operations](docs/HELP-DESK.md) for the two-person knowledge review, privacy, staffing, retention and provider controls. Human replies require officers to poll the inbox. No messages are emailed automatically.

## Browser checks

With the environment active and local browser engines available, run

~~~powershell
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test
npm.cmd run build
npm.cmd test -- --screenshots
npm.cmd test -- --webkit
npm.cmd test -- --firefox
~~~

Build checks JavaScript syntax, Django configuration and all three applications. Browser tests use loopback, disposable copies and synthetic users. Chromium captures go to .qa/polish-screenshots. Run engines separately to preserve results if one cannot start.

## API and data

| Method and path | Access | Result |
| --- | --- | --- |
| `GET /api/news` | Public | Published articles dated today or earlier and category list |
| `POST /officers/login/` | CSRF form | Start an individual Django session |
| `GET /api/admin/news` | Editor | All stories, categories and the server's local date |
| `POST /officers/news/new/` | Editor | Save or submit a story with an optional cover |
| `POST /officers/news/<id>/` | Editor or publisher | Versioned editorial actions, including approval by another publisher |
| `POST /officers/news/categories/` | Editor | Create a category |

Use the signed-in, CSRF-protected forms at /officers/news/. The JSON feeds are read-only. The generic article, upload and category mutation routes have been removed. A publisher cannot approve their own submission. Keep future corrections to live stories in draft until the effective day.

### Storage and cover access

Run `python manage.py migrate` before first use and after schema changes. Use the project virtual environment for all commands below. In PowerShell, substitute `& $env:PYTHON` for `python` if the environment is inactive.

Django stores articles and categories in `var/portal.sqlite3` and uploads in `var/media/covers/`. Keep the whole data directory private. Only Django should serve `/uploads/`. A visitor can fetch a cover when at least one published story using it has reached its publication date in Manila. Officers with news editing access can preview private uploads in their session. External HTTPS images remain under the host's access rules. Signed URLs can exceed 2,048 characters. The editor preserves the encoded path and query.

Uploads accept JPEG, PNG, GIF and WebP files up to 5,000,000 bytes, 25 million pixels per frame and 100 million pixels in total. Archiving preserves revision history and its images. With the server stopped, review unattached files older than 24 hours using `python manage.py cleanup_media --dry-run`. Run `python manage.py cleanup_media --apply` to remove them. This includes unsaved uploads. Retry failed deletions after correcting file permissions.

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

Confirm that `$backup` is the intended snapshot. Use only trusted backups from the same migration version. Verification checks database integrity, file sizes and checksums. Store backups with restricted access because they include user records, support conversations, drafts and private document versions.

Run `python manage.py restore_portal $backup` for an empty installation. Add `--replace` to replace existing data. The command verifies a staged copy and prints the previous directory location for rollback. Restoring creates RECOVERY-HOLD.txt in the restored data directory. The web app returns 503 until the custodian removes the hold. Before opening access, follow the [recovery checklist](docs/RELEASE-13.md#recovery-and-rollback). To roll back, stop the server, move the restored directory aside and rename the previous directory to the original data directory name.

### Recover a backup from before migration 0003

For backups from the earlier version of issue #3, use a separate checkout of the matching revision (such as `d488520` for migration 0002). Set `MIDSA_DATA_DIR` to a new, empty private directory outside both checkouts. Verify and restore the trusted backup there with the matching revision. Keep the original snapshot intact.

With the server stopped, switch to the updated checkout while keeping the same data directory. Run `python manage.py migrate`, confirm the stories and covers, then create and verify a new backup. The updated verifier requires the current migration history.

## Troubleshooting

- If news fails to load, open the server address and check `/api/news`. An empty feed is normal before the first publication.
- If login expires, sign in again. Ask an account administrator for a reset code if needed.
- If a story is missing, check visibility and the Philippine publication date. Search the archive for older stories or stories without covers.
- If tests cannot launch a browser, check Chrome, the local engine install and the Python executable.
