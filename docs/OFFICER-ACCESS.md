# Officer access and term turnover

## First local start

Use the pinned virtual environment and a new private data directory. Stop the server before migrations. For an existing installation, take and verify a backup with the matching old release first. The recovery command checks for an exact migration history. Restore an older snapshot with its matching release before upgrading.

```powershell
$env:PYTHON = (Resolve-Path .venv\Scripts\python.exe).Path
& $env:PYTHON manage.py migrate
& $env:PYTHON manage.py createsuperuser
& $env:PYTHON -B server.py
```

Create a named custodian interactively at a trusted terminal. Do not put a password in shell history. The superuser has all capabilities and no term by default. Reserve it for bootstrap and recovery. Use a second named custodian for continuity. For custodian recovery, verify identity offline and use Django's interactive `changepassword` command. Protect and separately review any direct database, shell, staff, superuser or Group changes. They bypass the officer UI and its audit trail. Native active users with a recognized Group and no OfficerTerm can access their assigned areas indefinitely. Review any such accounts before enabling the service. Enroll ordinary officers through Administration.

## Enrollment and recovery

1. Sign in at `/officers/`. In Administration, enter a unique username, select the minimum roles and specify the last authorized day in Manila. Changes are recorded by immutable numeric user IDs. Never recycle an account for a successor.
2. Verify the recipient separately. Convey the one-time code privately and direct them to `/officers/activate/`. Keep the code out of logs, URLs, screenshots and tickets. There is no mail delivery. The server retains a digest. The code expires in 30 minutes or at the end of the term, whichever comes first.
3. The officer sets a password and signs in. Password validation includes a 12-character minimum. The officer should confirm allowed tasks and try a disallowed direct link.
4. For a forgotten password or lost code, verify identity again and choose **Issue a new code**. This immediately enables the account, invalidates the password and all previous codes and sessions, and requires a new password. Renew an expired term first.

### Authority

The Django Group name is the exact capability. Inviting or editing creates the selected groups. A publisher inherits news editing. An administrator can grant roles, including account administration, and reset other managed officers, so treat this role as highly privileged. Staff, superusers and the acting account are excluded from the roster.

| Capability | Scope |
| --- | --- |
| `accounts.manage` | Manage term-bound officers and inspect recent access events |
| `news.edit` | Shared editorial queue, draft covers, draft writing, uploads and categories |
| `news.publish` | Edit and submit, approve submissions from other officers, schedule new stories, withdraw and archive |
| `documents.manage` | Document workspace |
| `helpdesk.manage` | Help workspace, subject to case assignment |
| `knowledge.manage` | Answer review, without case access |

## Turnover

- Before handoff, create successor accounts, test their assigned tasks and transfer outstanding work. Have a different administrator verify the roster. Record the outgoing term's last day. Access expires at the following Manila midnight.
- Save a new assignment to replace roles and invalidate sessions and unused codes. For immediate removal use **Deactivate account**. It also disables the password. **Revoke sessions and codes** alone allows a fresh password login. For suspected disclosure deactivate or reset instead.
- Review the latest changes in Administration. The complete AccessEvent history includes actor and target IDs, time, action and before/after role, active and term values. Verify denial from a previously signed-in browser. Remove expired session rows periodically with `manage.py clearsessions`.
- Trusted backups contain account data and password hashes. The staged backup and restore remove Django sessions and enrollment codes. Restoring still rolls back passwords, permissions and audit history. Reconcile all changes since the snapshot offline before reopening access, including password resets and departures. Secure retained rollback directories as sensitive originals with potentially valid sessions and codes.

## Session and integration contract

Use loopback HTTP for development only. The development process generates a signing key unless explicitly configured. For a separate HTTPS installation use a persistent private MIDSA_SECRET_KEY, set MIDSA_HTTPS=1, configure trusted host and TLS handling, and use a production WSGI service. The default host list is loopback only. Configure MIDSA_ALLOWED_HOSTS for staging. Never expose the development server or serve private storage directly.

Django database sessions expire after eight hours or browser close. Session cookies are HttpOnly and SameSite Strict. HTTPS mode sets Secure on both cookies and redirects HTTP. Login and activation each allow eight submissions per normalized username and forty per direct client address in ten minutes. The database stores keyed identifiers. Check proxy address handling and shared campus traffic before deployment.

Use `portal.accounts.has_capability(request, capability)` on every private endpoint or `@officer_required("news.edit")` on a page. The guard checks the current account, term and session generation. Scope individual records separately. The dashboard links to `/officers/news/`, `/officers/documents/` and `/officers/help/`. Knowledge reviewers use /officers/help/knowledge/ independently of ticket access.

The editor uses the same session. Send the csrftoken cookie value as X-CSRFToken on same-origin writes, including uploads. Keep CSRF middleware enabled. Sign out with a CSRF-protected POST to `/officers/logout/`. The API returns 401 for a missing or expired session and 403 for insufficient privileges or failed CSRF. CSRF rejection can precede authentication. News writes require versioned editorial forms. The editor feed is read-only. See [API boundaries](../README.md#api-and-data).
