# Running MIDSA on Vercel

Use the repository root containing manage.py and pyproject.toml. Select Django and the Python runtime. Keep the framework defaults for build and output, clearing any old npm build, static output or catch-all rewrite overrides. The Node scripts are local QA tools. The tracked requirements.txt includes the PostgreSQL driver. The WSGI callable is `server:application` in pyproject.toml and `server.application` in Django. Running server.py directly starts only the local development server.

Check the official [Vercel Django guide](https://vercel.com/docs/frameworks/full-stack/django) and [Python runtime guide](https://vercel.com/docs/functions/runtimes/python) before release. These instructions have not been verified on Vercel.

## Read-only proof of concept

For a separate demo project, use the root and Django preset above. Leave Build Command and Output Directory at their framework defaults. Keep Vercel system environment variables exposed. Set just **MIDSA_DEMO=1** for each demo deployment environment. The app accepts the exact hostnames supplied by VERCEL_URL, VERCEL_BRANCH_URL and VERCEL_PROJECT_PRODUCTION_URL. For additional domains or if these variables are unavailable, set MIDSA_ALLOWED_HOSTS to the exact comma-separated hostnames.

Leave DATABASE_URL and MIDSA_PRODUCTION unset. Either a database URL or MIDSA_PRODUCTION=1 with demo mode stops startup. No signing secret, accounts, database service, seed job, migration, writable storage or media credentials are needed. The same server:application callable serves both modes.

The demo reads portal/bulletin.json and four joined WebP spreads in assets. The eight source JPEGs remain available alongside them. The four reports are ordered and filtered by event date. Each article credits the supplied byline and links to the original Facebook source. Deploying the same files repeats the same catalog without inserts or updates. These images are public assets. Never bundle private uploads this way.

The demo has no persistence. Officer login, editing, uploads, sessions and both news APIs are absent. Help Desk and Resources provide information and links only. No questions, tickets or personal data can be submitted. Use the production instructions below only for a separate, authorized persistent installation.

To preview locally in a clean PowerShell session with dependencies installed, run

~~~powershell
$env:MIDSA_DEMO = "1"
$env:PYTHON = (Resolve-Path .venv\Scripts\python.exe).Path
& $env:PYTHON server.py
~~~

Open the printed loopback URL. In a separate terminal with PYTHON set, run `node tools/routes.cjs --demo` for offline simulated Vercel checks using the real WSGI responses, delayed assets, desktop, touch and reduced motion. This mode uses the dummy database backend and skips migrations.

## Persistent deployment environment

Configure each environment separately. Use an isolated test database and independent signing key for previews. Keep credentials in the deployment secret store and supply them securely to the release job. Never commit them.

| Variable | Required value |
| --- | --- |
| MIDSA_PRODUCTION | Set to 1 explicitly. VERCEL=1, a populated VERCEL_ENV or a nonempty DATABASE_URL also enables production mode. Leave all four unset for local SQLite. |
| MIDSA_SECRET_KEY | Stable random Django signing key unique to this environment. Generate privately with Python secrets.token_urlsafe(64). Minimum 50 characters. |
| MIDSA_ALLOWED_HOSTS | Exact comma-separated custom domains without schemes, paths, ports or wildcards. On Vercel the app also accepts VERCEL_URL, VERCEL_BRANCH_URL and VERCEL_PROJECT_PRODUCTION_URL. At least one valid host is required. |
| DATABASE_URL | Existing durable PostgreSQL connection in the form `postgresql://USER:PASSWORD@HOST:5432/DBNAME?sslmode=require`. Percent-encode credentials. Use provider-supplied TLS settings. On Vercel only, an absent or empty DATABASE_URL falls back to the server-side POSTGRES_URL. An invalid explicit URL fails closed. Only TLS sslmode values, channel_binding=prefer or require, and the pgbouncer=true pool hint are accepted. The pool hint is stripped before connecting. TLS defaults to require. Use verify-full with a trusted CA where available. |

Use a runtime database role with access to the application schema, table reads and writes, and sequence usage. Use a separate schema owner for migrations. A pooled runtime endpoint can limit concurrent connections. Check provider limits and storage capacity before enabling uploads.

Only expose the app through a trusted proxy that overwrites X-Forwarded-Proto with the original scheme. Django forces HTTPS redirects and secure session and CSRF cookies. Trusted CSRF origins are the HTTPS versions of the exact allowed hosts. Leave MIDSA_DATA_DIR unset on Vercel.

## Supabase release on a new database

Set MIDSA_PRODUCTION=1 and MIDSA_SECRET_KEY in the Vercel production environment. Remove MIDSA_DEMO or set it to 0. Enable Vercel system variables, add custom domains with MIDSA_ALLOWED_HOSTS and leave DATABASE_URL unset to use the integration POSTGRES_URL. Never expose the URL to the client. POSTGRES_PRISMA_URL, individual password variables and Supabase Auth are not used. Django maintains its own users and sessions. Keep previews isolated.

Use only the intended new database. This release targets the private schema midsa_private, with no public search path fallback. Do not expose that schema through Supabase Data API settings. The schema command refuses another owner or existing Django tables in public. It does not move existing deployments. For a database with existing records, back up and plan a separate migration first.

In a trusted release environment, install the locked dependencies. Inject MIDSA_SECRET_KEY, MIDSA_ALLOWED_HOSTS and DATABASE_URL securely. Use the database owner's POSTGRES_URL_NON_POOLING as DATABASE_URL if reachable. If direct IPv6 is unavailable use the provider's **session** pooler URL on 5432 including its designated username. Do not substitute the transaction pool URL for migrations. Keep the same owner for preparation, migration and audit.

~~~powershell
$env:MIDSA_PRODUCTION = "1"
$env:MIDSA_DEMO = "0"
uv sync --locked
uv run --locked python manage.py prepare_private_schema
uv run --locked python manage.py migrate --noinput
uv run --locked python manage.py prepare_private_schema --check-only
uv run --locked python manage.py seed_public
uv run --locked python manage.py check --deploy
~~~

Stop on any failure. Before routing traffic, confirm the audit reports all Django tables in midsa_private and no anon or authenticated access. Preparation revokes schema and object permissions from PUBLIC and the two REST roles when present. Run the audit after every schema change. For a separate runtime role grant only schema usage, application table DML and sequence usage in midsa_private. Runtime port 6543 uses a transaction-local schema for each database request. Direct and session connections select it at connection creation. Neither mode creates schemas or migrates on requests.

The seed inserts only missing bundled articles and program highlights, including public landscape files and the shared placeholder. It never copies users, sessions, tickets or local data. Existing slugs and previously used program targets are preserved even after withdrawal. No Django officer is provisioned.

The two directory entries in portal/management/commands/seed_public.py point to existing DOST-SEI and MSU-IIT public pages. The default command skips publishing these FAQs and link resources. Only after two existing authorized Django officers have independently checked the links and wording, supply their distinct numeric IDs and the actual review date (YYYY-MM-DD). Both must hold documents.manage and knowledge.manage or be active superusers. This records their approval for 180 days and adds no documents or accounts. Never supply invented reviewer identities.

~~~powershell
uv run --locked python manage.py seed_public --steward-id $StewardId --reviewer-id $ReviewerId --reviewed-on $ReviewDate
~~~

## Storage and release

1. Back up the target database privately and verify restore access. In an authorized release job using this revision, install requirements.txt and set the variables above with the direct migration connection. Run `python manage.py check --deploy`, review warnings and follow the schema preparation, migration and audit sequence above before routing traffic. Neither WSGI imports nor requests run migrations.
2. Migration 0009 adds an optional second image to articles and revisions. Editors can upload, describe, replace or remove that panel alongside the primary cover. The same credit and publication rules apply to both. Migration 0008 adds private cover bytes keyed by the existing covers/ filename. Resource attachments already use database storage. Back up the entire database including both sets of bytes. No bucket credentials are needed. Existing local SQLite records and cover files are **not copied**. An existing installation needs a separate authorized transfer preserving each file key and verifying checksums before cutover. The local backup, restore, cleanup and import commands are disabled in production.
3. Keep bundled assets and root CSS and JS files in the function. Django serves its existing allowlist and Help Desk assets. No collectstatic step is used. Never expose var, uploads or private files as static output. The /uploads/ view checks publication and officer access. Check the current function request and response size limits against intended uploads, including multipart overhead.
4. In a disposable preview verify HTTPS, host rejection, login and CSRF, and check /site.css, /site.js, /assets/logo.png, /resources/ and /help/. Test private upload denial as a visitor, officer access, publication and persistence across cold starts before approving release.

For offline navigation QA run `node tools/routes.cjs` with PYTHON pointing to the project interpreter, Playwright, Sharp and Chrome installed. It migrates a temporary SQLite database and replays actual Django WSGI responses with delayed assets inside Chrome. It samples frames in memory. It does not exercise the network or a hosted deployment.

Django check --deploy may report security.W004. Confirm the production domain is permanently HTTPS-only and review the edge HSTS policy before enabling HSTS in Django.
