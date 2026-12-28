# Issue 13 · Local release verification

28 December 2026 · Windows · integration based on d874ff3, with inputs 8dbed8b, e2b2cd6, 37ebd2e, 0718ec3 and 60c4941.

**Engineering result** — The integrated build, recovery exercise, Chromium and WebKit flows passed. Firefox remains unverified after the earlier startup failure. Release approval remains open. These results cover the local [design checklist](MIDSA-DESIGN-REVIEW.md#design-and-delivery-checklist) and synthetic data. The live issue tracker, official sources and deployed environments were outside this offline review.

## Evidence

The reproducible commands are in the [README](../README.md#browser-checks). The workspace retains local logs in .qa and the selected Chromium captures below. Previous screenshots elsewhere in this repository describe older builds.

| Check | Observed result | Local receipt under .qa |
| --- | --- | --- |
| Django check, makemigrations --check --dry-run, migrate --noinput, migrate --check | No drift. Fresh SQLite applied both portal 0004 branches, the 0005 merge, resources through 0002 and support through 0003 | polish-fresh.log |
| Upgrade from portal 0003 | Historical model seeded before migration. One portal leaf, no conflicts, original public slug and body retained | polish-upgrade.log |
| python manage.py test -v 2 | 79 passed in 57.902 s including the attachment data migration and all four recovery tests | polish-suite.log |
| npm.cmd run build | JS syntax, Django checks and 79 tests passed. Test phase took 64.783 s | polish-build.log |
| npm.cmd test -- --screenshots | Chromium 159.0.8154.113 passed, 45 PNGs | polish-chromium-final.log and polish-screenshots/ |
| npm.cmd test -- --webkit | WebKit 27.2 passed with CSP assertions and without capture | polish-webkit-final.log |
| Firefox | No new run. The prior integration failed twice at page creation with nsIWindowsRegKey.create. Coverage remains open | browser-log.txt and browser-firefox.txt |
| Final redirect and route check | 4 tests passed in 0.273 s after retiring the unused static client. Django still handles /admin.html | polish-redirect.log |
| Earlier WebKit screenshot attempts | Playwright capture injected an inline style that failed CSP checks. Keep automatic captures Chromium-only | extended-webkit.txt and webkit-final.log |

The first targeted run hit a Windows sharing violation during cover cleanup. The next run exposed unsupported FileResponse context management, a malformed FAQ word boundary and a suggestion assertion that also matched the echoed form value. Closing streaming responses explicitly, correcting the regex and checking suggestion data resolved these failures. The focused rerun passed 27 tests in 3.466 s. See .qa/polish-first.log, polish-second.log, polish-third.log and the local progress log (.qa/final-polish-progress.md).

## Peer review decisions

- The integrated generic dispatcher still allowed direct publication, although it protected some stories already in the revision editor. Its write routes are gone. Public GET /api/news and existing article links remain stable. The editor feed is read-only. Obsolete writes with valid CSRF return 404, including for publishers. Tests compare the projection, counts and original file bytes.
- The submitter cannot approve the same revision, including through a publisher or superuser account. A second publisher approves the saved text. Review blocks editing and restoration. Stale posts return 409. A live correction with a future date may be saved privately, but submission and approval return 400 with instructions. Keep it in draft until the intended Manila date. New scheduled stories still become visible at midnight. Tests cover the old detail, archive, home, feed and old and replacement cover access.
- The merged migrations, role-specific knowledge link, review restore lock and per-model backup counts already existed. Active grouped accounts without terms retain bootstrap compatibility. Inventory these exceptions separately. Tests exercise expiry with an existing session and both single-role and combined navigation.
- The document tests combine real document-manager groups and term expiry with PDF validation, restricted download, history, replacement and revocation. Both browsers used separate sessions for news and document approval, verified the PDF bytes and checked withdrawal. See [document policy](EDITORIAL-RESOURCES.md) for limits and the rollback restriction. Structural checks cannot certify safe content. No malware scanner is installed.
- Unavailable owners are excluded from the authorized assignment set. Open cases can then be claimed directly. The database update checks recipient eligibility, prior assignment, revision and expiration and records the new actor in the same transaction. Claiming grants access to the history. The inbox omits contact and conversation content. A current owner remains protected. Both browsers exercised intake, follow-up, officer claim and a reply retrieved by private reference.
- Automatic FAQ answers compare ordered wording. Unordered matches only suggest related titles. Tests cover reversed propositions, negation, dates, conflicting answers, hostile prompts, withdrawal and the 500/501 cutoff. Wording checks cannot identify all conflicts across paraphrases. Keep source review in human hands. No paid provider is enabled.
- Public summary queries select only card fields. With five synthetic 100,000-character stories the home list used one query without body or media checksum columns. The full JSON feed still includes complete bodies. Editor CSS fell from 6,722 to 1,361 bytes. Captures exposed a low-contrast resource footer and a detached queue arrow. Both were corrected and the browser suite checks footer text color. No production throughput, concurrency or accessibility certification is implied.

## Issue matrix

Each row distinguishes exercised behavior from decisions still requiring people, live infrastructure or further testing. The numbers follow the local review groups. No remote issue status was changed.

| Issue | Verified locally | Outstanding |
| --- | --- | --- |
| 1 · Architecture | Shared Django project, private storage, apps migrate together, session identity, allowlisted static files | Hosting, supported runtime and capacity review |
| 2 · Navigation | Menu keyboard open and Escape, direct anchors, visible resource search focus, reflow and script-free links | Assistive technology, touch devices and contrast review |
| 3 · Storage | Synthetic JSON import, duplicate and malformed data, rollback, schedule and media checks, all-app recovery | Custodian rehearsal against a protected staging copy |
| 4 · Officer access | Invite, claim, login, reset, expiry, reassignment, generation revocation, deactivation, logout, CSRF, role denials | Roster, term dates and secure handoff channel |
| 5 · Public identity | Blue fallback mosaic, eligible cover checksums, empty state, shortcuts, featured ordering | Mark, photo rights, credits, program descriptions and contact verification |
| 6 · News reading | Search and filters, pagination, related stories, saved links, 404 versus 503, escaped body, archive withdrawal | Editorial review of actual content and image performance |
| 7 · Work queue | Role-specific links, separate ticket and knowledge queues, draft and review counts, scheduled counts, loading and failure recovery | Incoming officer usability and task timing |
| 8 · Editorial | Invited writer through review by publisher, version conflict, prevention of restore during review, Manila midnight, withdrawal, draft restoration and access-controlled covers | Name independent reviewers and plan coverage for urgent corrections |
| 9 · Resources | PDF and TXT checks, second reviewer, replacement, expiry, private downloads, stale edits, restricted access and attachment recovery | Named issuers, review dates, link checks and approved file policy |
| 10 · Knowledge | Independent approval, current citations and withdrawal. Resource records are separate from reviewed FAQ passages | Stewards must verify each passage against its source and maintain replacements. No automatic document ingestion |
| 11 · Human support | Consent, private receipt, claim and reply, protected assignments, audited handoff on deactivation, term expiry or group removal | Staffing, escalation, monitoring, response expectations and signed retention policy |
| 12 · Assisted help | Ordered local matching, abstention, conflict and injection cases, 500/501 boundary, [optional OpenAI screen](HELP-DESK.md#issue-12--optional-openai-relevance-check), mocked HTTP and call limits | Steward-approved live evaluation, privacy and consent review, external monetary limits and owner approval. Provider remains disabled |
| 13 · Integrated release | Fresh start, complete automated tests, cross-module workflows, captures, local recovery and written handoff | Firefox, real-device and accessibility validation, live handover, hosting and owner signoff |

## Visual comparison

| Synthetic scenario | 320 CSS px | 1440 CSS px |
| --- | --- | --- |
| home stories | [Phone](screenshots/release-13/home-stories-320.png) | [Desktop](screenshots/release-13/home-stories-1440.png) |
| archive stories | [Phone](screenshots/release-13/archive-stories-320.png) | [Desktop](screenshots/release-13/archive-stories-1440.png) |
| published | [Phone](screenshots/release-13/published-320.png) | [Desktop](screenshots/release-13/published-1440.png) |
| saved preview | [Phone](screenshots/release-13/saved-preview-320.png) | [Desktop](screenshots/release-13/saved-preview-1440.png) |
| resources | [Phone](screenshots/release-13/resources-320.png) | [Desktop](screenshots/release-13/resources-1440.png) |
| officer queue | [Phone](screenshots/release-13/officer-queue-320.png) | [Desktop](screenshots/release-13/officer-queue-1440.png) |
| help | [Phone](screenshots/release-13/help-320.png) | [Desktop](screenshots/release-13/help-1440.png) |
| officers help knowledge | [Phone](screenshots/release-13/officers-help-knowledge-320.png) | [Desktop](screenshots/release-13/officers-help-knowledge-1440.png) |

The [approved PDF capture](screenshots/release-13/approved-pdf.png) shows the synthetic public resource after independent review. At 320px the mark and Menu fit on one line. News stacks below the three shortcuts. The officer navigation wraps above the form or queue. Script-free Help Desk navigation expands instead of hiding its links. The test story uses the supplied logo as a synthetic image fixture. Its crop is unsuitable as an editorial photograph. The rendered preview and public article preserve the same escaped prose.

The public geometry suite used 320×640, 360×800, 390×844, 768×1024, 1024×768, 1366×768, 1440×900 and 667×375. Additional checks resized a scrolled page around 700, 800, 896, 900 and 1100px, with heights of 759 or 761px. Checks included 200% root text, blocked fonts, reduced motion, long strings, empty and populated states, form errors and navigation without JavaScript. Physical rotation, throttled connections, full keyboard and screen-reader coverage, responsive image derivatives and WCAG conformance remain unverified.

## Operational handover

1. Name a custodian and deputy. Record approved roles, end dates and escalation contacts privately. Keep [account administration](OFFICER-ACCESS.md) distinct from ordinary work. Review superusers and accounts without terms.
2. Have the outgoing officer identify drafts, schedules, document deadlines and sources due for replacement. Release open tickets to the queue for a fresh claim. Check the unclaimed queue after unexpected departures and record who took over each case in the protected system. Keep cases, codes and credentials out of the handover record.
3. Verify the incoming officer independently, issue a short-lived code through an approved private channel and confirm intended queues and denied actions. Deactivate departing accounts and verify their existing sessions lose access. Record the responsible reviewer and time.
4. Have the new custodian rehearse recovery separately. Assign monitoring for disk space, failed jobs, access changes, upcoming reviews and unanswered requests. Help Desk has no automatic email alerts. Approve retention before intake, including open cases, prior directories and backups. The suggested 30 days and daily purge_help are provisional. No job was installed.

## Staging and deployment plan

Keep public traffic closed until signoff. Choose an approved production WSGI service for server.application, persistent private storage and a tested TLS configuration. Keep server.py on loopback for development. Install pinned dependencies, set a stable protected MIDSA_SECRET_KEY, exact MIDSA_ALLOWED_HOSTS, MIDSA_DATA_DIR and MIDSA_HTTPS=1. Verify the application sees HTTPS correctly, rejects unexpected hosts and receives normalized client addresses. Use shared rate limiting where needed. Disable request body logging and private response caching. Never expose the repository, SQLite, backups or cover directories as static roots.

Stop writers. Take and verify a snapshot with the outgoing release. Migrate a separate staging copy first. Run check, check --deploy against the target settings, migration validation and the release suite. Review every deployment warning. Verify login, sign-out, CSRF, private files, public pages, support isolation and the approved monitoring plan. Obtain written approval and a rollback owner before any production cutover. No DNS, hosting or production changes were made.

## Recovery and rollback

Use the [backup commands](../README.md#backup-and-restore) with the server stopped and a trusted private destination outside the code and data trees. Record the code revision and migration set with each snapshot. Protect copies with restricted access, encryption and an approved expiry. Verify checksums and inventory before restoring. Restore into an empty data directory for rehearsal. Use --replace only for an authorized replacement, retaining the printed previous directory.

Verification compares migration history, database integrity, foreign keys, per-model counts, file sizes and hashes. It checks attachment format metadata and digests, current resource ownership and approval, and revision slugs and local cover references. A trusted manifest is essential. These checks cannot detect every logically wrong edit, establish who authorized it, recover later changes or authenticate a deliberately replaced snapshot.

**Every restore stages RECOVERY-HOLD.txt in MIDSA_DATA_DIR before switching directories.** The Django web application returns 503 with no-store while it exists, including login, cover and bearer-reference requests. Verification alone does not place a hold. Keep writers stopped and ingress closed. This safeguard does not control other processes, static mirrors or direct database access.

1. Preserve a separate trusted record of post-snapshot changes. Compare users, groups, superusers, termless accounts, terms and revocations. Sessions and enrollment codes are cleared. Password hashes and roles are preserved. Disable uncertain accounts and rotate affected credentials offline before admitting users.
2. Check public stories, schedules, withdrawn documents and guidance, attachments, access logs, deleted cases and retention deadlines. Apply approved deletions again and run purge_help under the agreed policy. Reconcile assignment changes. A restored unexpired reference can work again. The hold preserves the digest for explicit recovery. There is no automated reference reissue. If validity cannot be established, keep intake and status access closed until affected records are safely reconciled or expire.
3. Keep MIDSA_HELP_PROVIDER and MIDSA_HELP_MONTHLY_CALLS unset. Restoring a usage counter can roll back reservations. Compare against an independent ledger before any future paid operation. Shared rate limits, adapter deadlines, provider-side spending controls and privacy approval remain prerequisites.
4. Record custodian approval. With external traffic still blocked, remove only RECOVERY-HOLD.txt from the verified restored directory. Rehearse login and role denials, private case isolation, expired references, public URLs and cover and document downloads in isolation. Reapply the hold or stop service if checks fail. Reopen only after signoff.

If migration, privacy checks or health checks fail, stop writers, preserve failed state privately and revert the code together with its matching verified pre-upgrade snapshot. Never run an older release against a newer schema. Reconcile intervening writes and repeat the isolation checks before restoring traffic. Record recovery time, data loss and the approving custodian. No production recovery objective has been agreed.
