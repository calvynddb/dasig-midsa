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

## Ask Pulse on /help/

With no current reviewed FAQs, Send still routes visitors to programs, resources or human help. A related question requires a separate submission and a fresh approval check. Contact starts a blank request and never forwards the chat. For a small library the page suggests up to three short, answerable titles from the first eight current entries. Send or Enter asks one independent question. Search FAQs uses the same input for keyword search.

The same CSRF-protected POST handles both modes. The deferred /help/ask.js requests a single rendered exchange using the X-Ask-MIDSA header set to turn. The conversation exists only on the current page. Clear chat opens a fresh page. Without JavaScript each submission renders a full page with one exchange. No conversation history is added to requests or saved to a ticket. Keep request bodies out of infrastructure logs.

Local matching needs no provider settings. To connect after the reviews below, configure all four server environment variables in the table, restart Django and confirm the screening notice on a populated desk. The header reflects configuration only. Each reply indicates local matching or a requested relevance check. A requested check can fail and cannot write an answer. Leave MIDSA_HELP_PROVIDER unset and restart to return to local mode. Never enter a key in the browser or templates.

## Issue 12 · optional OpenAI relevance check

The default is local matching. Browsing, keyword search and human tickets never invoke the provider. Only Ask can trigger a check, after one unambiguous current match. A positive decision permits only the exact reviewed passage and its citation. The server repeats selection against the current library and checks the same record, canonical question and passage before display. A negative decision, refusal, malformed or incomplete response, HTTP error or timeout in the built-in adapter leads to abstention. The reader can still browse, search or contact an officer.

### Deployment controls

Keep the provider disabled until the owner approves the data processing terms, privacy notice, consent arrangements, public corpus and spending controls. Before activation, disclose that Ask may send the matching public FAQ pair to OpenAI. Keep the existing warning against personal details and the separate voluntary ticket flow. No ticket consent extends to AI processing. If separate consent is required, leave the provider off until it is implemented.

Review every canonical question and passage for public release and external processing. Exclude personal records, names, identifiers, officer information, ticket content and private documents even when an original is accessible online. Text filters are conservative and can miss names or reject benign wording. Reviewers remain responsible for that boundary. The only source fields sent are the canonical question (up to 300 characters) and passage (up to 4,000). No visitor wording, request metadata, source IDs, URLs or officer fields are copied into the request. A visitor may independently type the canonical wording. The provider can infer which FAQ was matched and when. Use no body, authorization header or subprocess input logging. The app stores monthly counts only for this check.

The server reads these process variables at startup. Missing or invalid configuration leaves matching local. Restart workers after changes.

| Variable | Required for opt-in |
| --- | --- |
| MIDSA_HELP_PROVIDER | Exactly `openai`. Unset to disable |
| MIDSA_HELP_MODEL | Explicit admin-approved model ID supporting Responses and strict JSON schema. Pin the evaluated version |
| MIDSA_HELP_MONTHLY_CALLS | Positive decimal integer, 1–9 digits without leading zeros |
| MIDSA_HELP_OPENAI_API_KEY | Dedicated server-only project key supplied through protected environment configuration. No generic key or Codex fallback |

The isolated Python worker posts once to `https://api.openai.com/v1/responses` with `store: false`, a strict single-boolean schema and 256 maximum output tokens. This setting does not guarantee zero retention. Review applicable vendor terms. Socket timeout is three seconds, worker timeout five seconds including DNS and reads. The worker accepts at most 64 KiB of response body. No redirect following or retry. Verify the host permits child processes and trusted TLS before pilot use.

FAQ POSTs are limited to 20 per address per minute and provider reservations to five per address per minute. Configure shared atomic cache counters and a trusted proxy as above. The database reserves each attempt atomically against the Manila calendar month, including failed attempts. Disabled, rate-limited provider or exhausted monthly allowance means local matching only. The overall FAQ limit returns 429. Set and verify an independent enforceable monetary ceiling externally, with alerts and an owner able to revoke access. A call count cannot guarantee a currency limit. Keep the adapter disabled if spending cannot be bounded. Reconcile counts after restores before restarting paid checks.

### Evaluation and launch gate

With the provider unset, run `.venv/Scripts/python.exe -B manage.py test support.test_answers support.test_provider`. The synthetic regression threshold is **100% passing**. These tests simulate provider decisions and transport. They establish no model accuracy or live compatibility.

| Synthetic case | Required outcome |
| --- | --- |
| Ordered FAQ or allowed shorthand, positive fixture | Exact excerpt and current citation |
| Reversal, negation, changed date, private or hostile prompt, conflicting evidence, over 500 sources | No automatic answer |
| Refusal, malformed content, incomplete response, transport failure | No positive decision from the adapter |
| Withdrawn, expired, changed or newly conflicting during screening | No automatic answer |
| Disabled or exhausted allowance | Local matching with no further provider calls |

For a live pilot, obtain an owner-provided dedicated key and written privacy and budget approval first. Freeze a separate steward-approved public evaluation set and model version. In isolated staging, include at least 20 directly supported and 20 unsupported public pairs, with expected labels recorded before execution. Use only public material independently cleared for evaluation. Never publish deliberately unsupported pairs to production. Exercise Ask once per case with an exact canonical match, within the rate and spending limits. Verify each check actually ran, record the model, date, case counts, decisions, errors and citation comparisons without credentials or visitor text. Count transport failures as failed checks. Require 20/20 or better on unsupported abstentions (zero false approvals), at least 95% correct supported answers, 100% exact current citations, zero disclosures and zero failed checks. Repeat on corpus, prompt or model changes. These are proposed acceptance criteria. No live result or steward signoff is recorded here. Issue 13 remains open.

## Verification

Run `.venv/Scripts/python.exe -B manage.py test support`, `npm.cmd run build` and `npm.cmd test`. Use `npm.cmd test -- --screenshots` for synthetic Chromium captures.
