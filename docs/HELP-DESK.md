# Help Desk integration and operations

Apply the support migrations with `manage.py migrate`. There are no seeded FAQs or tickets. The Help Desk link in the existing home section opens `/help/`. Keep the support app in INSTALLED_APPS and the include in portal/urls.py.

## Before opening intake

- The dashboard checks portal.accounts.has_capability separately for helpdesk.manage and knowledge.manage. Confirm each assignment with the incoming officer.
- Agree on staffing, escalation ownership, monitored hours, privacy notice, optional email handling and retention with MIDSA. No alerts or email are sent. Officers must poll the inbox. A requester who loses the private code has no automatic recovery. A code grants read and reply access to one thread. Keep codes out of logs, analytics and screenshots.
- Use a stable private Django signing key shared across processes, HTTPS, secure session and CSRF cookies, protected storage and backups, no request-body logging, conservative request limits and shared cache with atomic counters. Normalize REMOTE_ADDR at a trusted proxy. Default cache limits are per process. Never cache support responses at a reverse proxy.
- The proposed SUPPORT_RETENTION_DAYS defaults to 30 from submission, including open requests. Approve this before launch. Expired records immediately leave normal access. Schedule `manage.py purge_help` daily under the approved policy, monitor deletion counts, set backup expiry and repeat cleanup before serving a restored database. No job is installed here.

## Officer workflows

- `/officers/help/knowledge/` requires knowledge.manage. Record the authoritative public HTTPS source, current version, section and exact passage. Inspect the original and remove personal details. A different officer must approve. Prepare a replacement and approve it when effective, or withdraw an entry immediately. Expiry is exclusive in Manila time. Automated text checks cannot establish factual accuracy, detect every identifier or verify a remote URL. Stewards must monitor changes to external originals. The app does not fetch them or mirror the separate document library. Integrate live version eligibility before importing managed documents.
- `/officers/help/` requires helpdesk.manage. Unclaimed rows show operational metadata only. Claim one to read its details. A reply moves it to Waiting and a requester reply returns it to Assigned. Mark urgent work High. Return open cases to the queue before an officer leaves, then have the next officer claim them. When the owner is inactive, out of term or no longer authorized, the open case becomes claimable without disclosing the conversation. A successful claim records Reassigned and advances the revision. Renewing access before the claim protects the original assignment again. Account administration alone grants no case access. Resolved conversations remain read-only until expiry.

## Answer boundary

Both FAQ search and the assistant use Source.objects.current(). Search uses up to 16 keywords. Automatic answers require ordered wording with the same qualifiers, dates and negation. Matching folds case, normalizes spacing and accepts a trailing question mark, the “what is the” prefix and a final deadline/deadlines variant. Broader overlap can suggest FAQ titles without quoting a passage. It quotes the reviewed passage with its citation, or abstains on ambiguity, personal prompts or missing support. The assistant abstains above 500 current entries until indexed conflict detection is available. It cannot reconcile differently worded claims reliably. Do not approve conflicting versions. Raw questions are submitted by POST and are neither stored as records nor forwarded to officers.

No provider is configured. An optional server-side HELP_PROVIDER callable may check relevance using only the approved FAQ question and passage as keyword arguments. It can return True to keep the excerpt or False to abstain. Generated prose is discarded. The HELP_PROVIDER_MONTHLY_CALLS default is zero. Each attempt reserves one unit in the database, including failures. Timeout exceptions, unexpected output and exhausted budgets preserve local matching. Before enabling any adapter, approve data terms, exact call and monetary ceilings, hard timeouts and vendor-side spend controls. No vendor client or monetary billing integration is included.

## Verification

Run `.venv/Scripts/python.exe -B manage.py test support`, `npm.cmd run build` and `npm.cmd test`. Use npm.cmd test -- --screenshots for synthetic Chromium captures. The synthetic evaluation in support/test_answers.py includes unavailable, stale, conflicting, private and malicious inputs. Repeat with steward-approved questions and check each citation before pilot use.
