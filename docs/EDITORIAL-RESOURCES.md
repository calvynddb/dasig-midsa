# News and document handoff

## Account and URL integration

The dashboard and /admin.html use individual Django sessions. Both desks enforce portal.accounts.has_capability. Run migrate to apply both portal 0004 branches and their 0005 merge. The public feed stays at /api/news. See the [API contract](../README.md#api-and-data) for compatibility and revision handling.

## Editorial desk

With news.edit, add categories, save a draft, inspect the saved preview, then send it for review. With news.publish, review the saved text, return it to draft, approve or archive. A different publisher must approve each submission, even for administrators. Dates are Asia/Manila calendar dates. Save future dates for midnight publication after approval. For a live story, keep future corrections in draft until the intended day. Submission and approval require a date no later than today. A draft correction leaves the existing approval intact. Restore creates another private draft. Use archive to withdraw. Reload and compare on a version conflict.

Article remains the projection for the existing public feed and cover route. The latest ArticleRevision is the officer working copy. Preexisting records acquire an unattributed original snapshot on first change. There is no inference of account identity from public bylines. Legacy HTTPS covers are retained, with external requests suppressed in the officer preview. New images use private validated uploads. Revision covers remain protected from cleanup.

## Document library

Two managers with documents.manage are needed. Submit issuer, official HTTPS source, dates, audience and an optional PDF up to 4,000,000 bytes or UTF-8 TXT up to 1,000,000 bytes. Use official links for other file formats. A different manager reviews and approves. Draft replacements leave the previous version available. Review deadlines and expiration dates are exclusive. Archive, replacement and restricted approval revoke public access to superseded files. Private bytes live in SQLite and are included in offline database snapshots. Capacity planning must account for retained versions. Downloads use generated filenames, attachment disposition and no-sniff headers. The portal provides no inline viewer.

Apply resources.0002_attachment_format before accepting PDFs. It labels existing attachments as TXT and leaves link-only records blank. Rollback is blocked while PDF records exist. Keep a pre-migration backup.

Only trusted officers should upload documents. Verify the issuer, source and intended audience independently before approval. The server checks extension, MIME type, size, PDF header, end marker and basic cross-reference structure. These checks can reject some valid PDFs and accept malicious ones. They do not parse the full document, sanitize active content or provide antivirus protection. Use a maintained, isolated viewer for review. Before launch, consider adding approved private malware scanning and withholding unscanned uploads from reviewers and readers until they pass. No scanner is configured.

For curated knowledge, query resources.public.public_versions().filter(id=version_id).first() on each request. Cite the returned url only while the version remains eligible. Discard cached answers if their version is absent. Never index private records or fall back to another version automatically.
