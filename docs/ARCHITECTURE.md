# Portal architecture

Accepted for local development in [#1](https://github.com/calvynddb/dasig-midsa/issues/1). The [baseline](https://github.com/calvynddb/dasig-midsa/tree/7d88951) used a single Python request handler, a JSON file and an in-memory token table. The [design review](MIDSA-DESIGN-REVIEW.md#issue-0-regression-baseline-for-news) records earlier behavior.

## Decision

Use one Django 5.2 project on Python 3.12. Keep the browser's existing HTML, CSS and plain JavaScript, with Django templates for data-driven pages. This preserves published links and avoids a second frontend runtime. Use Django migrations, SQLite on persistent local disk, session authentication, groups and server-enforced permissions. Keep private files outside public routes. This adds a Python installation step but gives future officers a maintained account and migration system. Multiple app instances or frequent write contention would justify moving to PostgreSQL.

## Interfaces

| Owner in portal/ | Routes and behavior |
| --- | --- |
| public.py and urls.py | Check cover eligibility on GET and HEAD. Serve the exact public asset list and HTML shells. Preserve /, /midsa.html, /news.html, /article.html?slug=… and /admin.html. /about/ routes to the home section. |
| news.py | Validate category, stable slug and calendar date. Public eligibility requires published status and a reached Asia/Manila date. Home, archive and story use the same feed and midsa-news.js renderer. |
| resources.py and helpdesk.py | /resources/ and /help/ route to the corresponding sections until dedicated pages are ready. Expose only current public versions and approved questions through search. |
| accounts.py and officers.py | /officers/ leads to the editor. Keep the legacy token adapter until individual accounts replace it. See the [method table](../README.md#api-and-data). No restricted data in page shells. |

GET /api/news returns categories (slug, name) and public articles (slug, title, category, publishedAt, featured, author, excerpt, body, cover, alt, caption, credit). Writes use JSON except raw image uploads. The editor list adds status and today. Errors use an error string, 400 for invalid input, 401 for missing login, 403 for insufficient permission, 404 for absent or hidden records, 413 for oversized files and 503 for unavailable storage. Return validation errors without discarding form input. Never treat an outage as an empty feed.

Share site.css tokens for brand blue, text, spacing, fonts, focus and responsive gutters. Keep the 56rem menu breakpoint consistent with site.js. Use currentColor line icons with visible labels. Officer controls use editor.css and separate navigation.

## Data and access contracts

These are delivery targets. Issue #3 stores current articles, categories and media in SQLite and private cover storage. The shared editor has no individual identity, so owner fields remain empty until #4. Revision history belongs to #8.

| Records and relationships | Access |
| --- | --- |
| User, group membership, active term, session and audit event (actor, action, target ID, UTC timestamp) | Account administrators manage access and revoke sessions. Record privileged changes without storing credentials or private text in logs. |
| Category slug, article slug, revision (article, editor, version, state, content, publication date), cover (owner, path, MIME type, size, credit, alt) | Editors prepare drafts. Publishers approve and withdraw. Preserve stable slugs. Expose media only through an eligible parent or authorized officer. |
| Document, immutable version (issuer, date, audience, link or file), current version, approval | Document managers version and archive. Anonymous downloads recheck public eligibility. |
| Knowledge entry (source version, question, passage, reviewer, review date, expiry) | Designated reviewers approve entries. Search and answers use the same eligibility query. Exclude restricted and superseded sources. |
| Ticket (private reference, status, contact, assignee, retention deadline), reply (ticket, author, time) | Support officers triage and handle assigned cases. A requester may only see their own conversation. Never index these records for public search or AI. |

Deny unassigned operations. Enforce permissions on the server even when a control is hidden. Keep JSON and uploads intact until a tested import and restore are available. Use synthetic fixtures in isolated directories. Run the [build and browser checks](../README.md#browser-checks) before changing contracts.
