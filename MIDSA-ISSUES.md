# MIDSA development issues

**Repository:** [Daverie/dasig-midsa](https://github.com/Daverie/dasig-midsa)

**Purpose:** Build MIDSA's central website for news, organizational documentation, scholar assistance, and officer operations.

**Status** · Local backlog. Issue 0 remains open until every required check has evidence. No GitHub issues have been posted.

## Issue 0

**23 December 2026 · Design pass implemented locally.** The [implementation notes](README.md#issue-0-design-implementation) cover the existing public pages and editor. See the [browser results](docs/MIDSA-DESIGN-REVIEW.md#local-design-verification). No child issue was closed. The full release checklist remains open.

**Deliver the [website review and enhancement plan](docs/MIDSA-DESIGN-REVIEW.md) across Issues 01–13.** This is the parent issue. The review's [Issue 0 checklist](docs/MIDSA-DESIGN-REVIEW.md#issue-0) connects design findings to delivery. The full review, including its visual brief, access rules, verification matrix and operational decisions, is part of this issue.

**Priority** · P0 across the release. **Owner** · Assign a MIDSA release lead before publication. **Baseline** · [f62c2af](https://github.com/Daverie/dasig-midsa/tree/f62c2af).

### Outcome

A scholar can find a published story, check the source and date of a guide, and ask for help without an officer login. An officer can sign in under an individual account, see assigned work, publish within their authority and transfer responsibilities safely. The opening identifies MIDSA immediately. Nothing depends on completing an animation.

### Required scope and evidence

| Child | Required result | Evidence to attach before closing |
| --- | --- | --- |
| 01 | One maintainable portal with explicit public and officer boundaries | Architecture record, clean setup log and route smoke tests |
| 02 | Shared, accessible navigation, layouts, states and footer | Keyboard, font failure, no-script, mobile and reflow results |
| 03 | Durable, recoverable records and controlled media | Import reconciliation and independent database plus media restore |
| 04 | Named accounts with least privilege and term turnover | Allow/deny matrix, recovery, MFA and active session revocation tests |
| 05 | Official logo above MIDSA, animated blue tiles and usable service paths | Phone and desktop captures, pause and reduced-motion checks |
| 06 | Searchable news, durable links and legible stories | Filter, pagination, metadata, long content and unavailable story checks |
| 07 | Role-specific officer home and working queues | Captures by role, direct route denial and queue navigation results |
| 08 | Draft, review, schedule, publish, withdraw and restore | Revision history with actor, time, visibility and preview checks |
| 09 | Versioned, searchable resources with clear authority | Replacement, archive and private download tests |
| 10 | Current approved FAQ and source library | Review dates, stale source exclusion and ordinary search without AI |
| 11 | Private human support with follow-up | Intake, assignment, reply, closure, retention and cross-case denial |
| 12 | Grounded answers with citations and human escalation | Evaluation report for current, conflicting, missing and restricted sources plus outage |
| 13 | Integrated, maintainable release candidate | Browser evidence, accessibility and security checks, restore log, rollback and handover |

### Completion checklist

- [x] Cross-link both documents and map each child to the design review.
- [ ] Resolve the review's identity, content rights, contact, staffing and hosting decisions with named approvers.
- [ ] Complete **every** acceptance criterion in 01–13. Record the tested revision, fixture, environment, result and evidence for each child. Keep failures, unavailable checks and approval dependencies open.
- [ ] Repeat the review's [verification matrix](docs/MIDSA-DESIGN-REVIEW.md#verification-matrix-for-implementation) on the integrated site. Compare against the measured baseline and record regressions and retests.
- [ ] Verify the officer handover on a restored copy. Confirm AI can be disabled without breaking FAQ search or human help.
- [ ] Obtain release sign-off. Publishing, DNS changes and sending real invitations require separate authorization.

Milestones control order only. A public MVP does not close Issue 0. A fallback can keep a page usable while the corresponding approval or feature remains open. Optional technology suggestions are choices, not a requirement to install every tool.

## Implementation structure

The first issue establishes the common technical and design foundation. Subsequent work branches from that foundation instead of independently building disconnected pages. The public site and officer workspace share the same brand, database, content model and services, while maintaining separate access boundaries.

```mermaid
flowchart TD
    Z["0 · Design review and enhancement plan"] --> A
    A["01 · Application foundation"]
    A --> B["02 · Shared UI and navigation"]
    A --> C["03 · Persistent data and media storage"]
    A --> D["04 · Officer identity and permissions"]
    C --> D
    B --> E["05 · Public homepage and branding"]
    B --> F["06 · News and article experience"]
    C --> F
    C --> G["08 · Editorial management"]
    D --> H["07 · Officer dashboard"]
    B --> H
    H --> G
    F --> G
    D --> G
    C --> I["09 · Document and resource management"]
    H --> I
    D --> I
    B --> I
    C --> J["10 · Help desk knowledge base"]
    I --> J
    D --> J
    H --> J
    H --> K["11 · Human support and ticket workflow"]
    C --> K
    D --> K
    J --> L["12 · AI help desk"]
    K --> L
    E --> M["13 · Integration and launch readiness"]
    F --> M
    G --> M
    I --> M
    L --> M
```

Priority: **P0** = prerequisite or launch blocker; **P1** = core product; **P2** = enhancement. A dependency means the necessary interface must exist before downstream integration, not that all dependent design work must wait.

---

## Issue 01: Establish the application foundation and shared architecture

**Priority:** P0 | **Depends on:** None | **Suggested labels:** architecture, foundational, epic

### Problem
The existing repository is a small HTML/CSS/JavaScript prototype with a Python JSON-backed news server. It is a useful starting point, but the future site needs a shared architecture that supports both the public portal and secure officer operations without each feature introducing its own stack, navigation or data conventions.

### Scope
- Audit the current routes, existing news API and content renderer; retain working behavior and capture a baseline.
- Choose and document the frontend, backend, database, authentication and file-storage architecture. Prefer maintainable, low-cost tools with a clear migration path from the prototype; do not select frameworks just for novelty.
- Establish modules for public pages, news, documentation, support, officer accounts and administration; define routing, reusable components, API contracts and error conventions.
- Create a shared design-token foundation (MIDSA colors, typography, spacing, responsive layout, focus states, iconography), with separate public and officer layouts.
- Define data entities and relationships for users, roles, articles, document versions, media, knowledge sources, tickets and audit events; separate public from restricted records.
- Establish environment-variable configuration, local development instructions, linting/build checks, test structure and a safe development dataset. Ensure secrets are never committed.

### Acceptance criteria
- [ ] A clean checkout starts reliably using documented commands.
- [ ] Public and officer route shells work and share reusable styling and services.
- [ ] A short architecture decision record describes selected technologies and trade-offs.
- [ ] Feature boundaries, interfaces, schemas and permission rules are documented sufficiently for other contributors to implement their branches independently.
- [ ] Existing news/article behavior remains available or has a documented migration plan.
- [ ] Basic build and smoke tests pass with no real credentials or student records.

---

## Issue 02: Create a coherent design system and site-wide navigation

**Priority:** P0 | **Depends on:** 01 | **Suggested labels:** frontend, design-system, accessibility

### Problem
Typography, spacing, rounded cards and navigation are inconsistent. The generic landing-page treatment does not communicate a reliable institutional portal.

### Scope
- Define shared components: header, mobile menu, footer, buttons, links, forms, cards, section layouts, empty/error/loading states and accessible dialogs.
- Set public navigation to Home, News, Resources, Help Desk and About MIDSA, with a clearly differentiated Officer Login.
- Implement separate officer navigation and page hierarchy; do not show inaccessible features as working.
- Remove sample/test copy, meaningless slogans, broken placeholder social links and other UI that appears finished but is not functional.

### Acceptance criteria
- [ ] No text clipping, layout overlap or unintended horizontal overflow at 320, 390, 768, 1024 and 1440 px.
- [ ] Navigation and forms work using keyboard, touch and mouse, with visible focus and adequate contrast.
- [ ] All routes share consistent hierarchy and styling without excessive rounded cards or decorative effects.
- [ ] Real organization identity, contact details and links are verified before publication.

---

## Issue 03: Introduce reliable persistent data and media storage

**Priority:** P0 | **Depends on:** 01 | **Suggested labels:** backend, database, infrastructure

### Problem
The prototype stores news in a local JSON file and images in a local upload directory. A multi-officer production system needs durable structured data, safe file access and a recovery process.

### Scope
- Implement the chosen database schema, migrations, data validation and public/private storage boundaries.
- Migrate existing articles, categories and valid media without exposing drafts.
- Enforce file type, size and access policies; store metadata, author/owner attribution and alt text.
- Provide repeatable database backups, media backups and a documented restore procedure.

### Acceptance criteria
- [ ] Data and media survive process/application restarts.
- [ ] Database migrations and restore are reproducible against a test dataset.
- [ ] Only published public content is accessible anonymously; private files remain protected server-side.
- [ ] Upload and deletion failures do not create broken content references.

---

## Issue 04: Implement secure individual officer accounts and permissions

**Priority:** P0 | **Depends on:** 01, 03 | **Suggested labels:** authentication, security, backend

### Problem
The current editor uses a shared password. Officers cannot be individually identified, assigned limited permissions, or reliably removed when their term ends.

### Scope
- Replace shared access with individual officer accounts, invitation/onboarding, password recovery and secure sessions.
- Define roles and capability matrix, initially administrator, editor/publisher, document manager and help desk officer. Allow roles to be combined where appropriate.
- Enforce authorization at the server and data layer, not only by hiding controls.
- Support session revocation, account deactivation and term turnover.

### Acceptance criteria
- [ ] Only authorized, active officers can access protected routes and operations.
- [ ] Users cannot read or change records outside their assigned permissions, including by direct API calls.
- [ ] Deactivated officers lose access and active sessions are revoked.
- [ ] Authentication, recovery, expiry, logout and permission-denial scenarios are tested.
- [ ] Administrative actions are attributable to individual accounts.

---

## Issue 05: Redesign the public homepage and MIDSA visual identity

**Priority:** P1 | **Depends on:** 01, 02 | **Suggested labels:** frontend, art-direction, homepage

### Problem
The hero emphasizes placeholder imagery and generic marketing copy; layout overlaps and the footer lacks a polished institutional identity.

### Scope
- Use a prominent official MIDSA logo above the organization name/wordmark, anchored in the established blue identity.
- Explore an editorial mosaic with irregular rectangular tiles; selectively populate tiles with authentic published article and event photos, using dark blue overlays. Keep the central identity area calm and legible.
- Create a deliberate all-blue or graphic fallback when no photos exist. Never fabricate organizational events or use a placeholder logo.
- Give latest news, documentation, and scholar help desk clear paths from the homepage; organize remaining content without unnecessary marketing blocks.
- Rebuild the footer using verified institutional details and official links.

### Acceptance criteria
- [ ] Logo/name are the first visual focus, with no overlapping or cropped text.
- [ ] The mosaic works whether many, few or no photos are available.
- [ ] Homepage navigation helps visitors reach news, resources and support immediately.
- [ ] Desktop and mobile captures demonstrate consistent, intentional layout and brand identity.

---

## Issue 06: Build the public news and article archive

**Priority:** P1 | **Depends on:** 02, 03 | **Suggested labels:** news, frontend, content

### Problem
News exists, but the current listing and article views are basic. A credible publication needs a durable, discoverable archive and a richer reading experience.

### Scope
- Build latest/featured stories, category and year filters, search, pagination and useful empty states.
- Present article titles, actual cover imagery where available, dates, bylines, captions and related stories in an editorial layout.
- Add stable article URLs, descriptive metadata, share previews and accessible article-body formatting.
- Handle missing content, drafts and unpublished URLs without exposing restricted data.

### Acceptance criteria
- [ ] Published articles can be located by search/category and opened by stable URL.
- [ ] Reading layouts work with long titles, long stories, photos or no photos.
- [ ] Only published and eligible content appears in public listings.
- [ ] Missing or unpublished URLs display an appropriate not-found state.

---

## Issue 07: Build the protected officer workspace

**Priority:** P1 | **Depends on:** 02, 04 | **Suggested labels:** officers, dashboard, frontend

### Problem
The existing admin page is an article editor rather than an officer-facing operations workspace.

### Scope
- Build protected dashboard navigation for News, Documents, Help Desk and account management as permitted.
- Show task-oriented summaries (drafts awaiting review, documents needing updates, unresolved tickets).
- Provide responsive tables, filters, clear actions and reliable loading/empty/error states.
- Use permissions from Issue 04 to determine available modules rather than exposing every feature.

### Acceptance criteria
- [ ] Officers land in a functional workspace after authentication.
- [ ] Different roles see the correct allowed information and actions.
- [ ] Dashboard links reach their corresponding workflows.
- [ ] Anonymous access cannot expose officer data.

---

## Issue 08: Upgrade editorial management and approval workflows

**Priority:** P1 | **Depends on:** 03, 04, 06, 07 | **Suggested labels:** CMS, editorial, officers

### Problem
The prototype can create, edit, publish and delete articles, but lacks clear editorial accountability and review.

### Scope
- Provide article editor, preview, cover/media management, categories and search.
- Support draft, review, published, scheduled and archived states, with a simple approval workflow.
- Record authors/editors, revision history and timestamps; restore or archive content instead of accidental irreversible deletion.
- Make publish/unpublish operations update public news consistently.

### Acceptance criteria
- [ ] Editors can create a draft, preview it, submit for review and publish only when authorized.
- [ ] Scheduling, unpublishing, restoration and public visibility are verified.
- [ ] Article revisions and publishing actions identify the responsible officer.
- [ ] Text and media remain accessible and render safely.

---

## Issue 09: Create the public documentation and resource library

**Priority:** P1 | **Depends on:** 02, 03, 04, 07 | **Suggested labels:** documentation, resources, officers

### Problem
Important scholarship guides, official memoranda, event records and organizational documentation lack a dedicated, searchable home.

### Scope
- Build a public resources page with categories, keyword search, publication/update dates, source attribution and downloadable files or links.
- Provide an officer management workflow for upload, metadata, document replacement, visibility, versioning and archiving.
- Separate approved public documents from officer-only material; use safe file handling and explicit visibility controls.
- Allow approved resources to become knowledge-base sources for the help desk.

### Acceptance criteria
- [ ] Visitors can search, browse and open approved resources.
- [ ] Officers can update document versions without silently losing historical records.
- [ ] Private documents cannot be downloaded or indexed publicly.
- [ ] Each resource identifies its source, date and current version.

---

## Issue 10: Establish the approved help desk knowledge base

**Priority:** P1 | **Depends on:** 03, 04, 07, 09 | **Suggested labels:** help-desk, knowledge-base, data

### Problem
An AI assistant cannot answer reliably without a curated, current knowledge base of official sources.

### Scope
- Define FAQ and knowledge-source records for DOST-SEI scholarship processes, MIDSA announcements, relevant contacts and verified resources.
- Let designated officers add, review, update and retire sources; record links, source authority and last-reviewed dates.
- Provide a searchable non-AI FAQ as a useful fallback and build a retrieval interface for the AI assistant.
- Never include restricted officer material or individual scholar records in the public knowledge corpus.

### Acceptance criteria
- [ ] Officers can maintain approved sources and mark outdated information.
- [ ] FAQs remain useful without an AI service.
- [ ] Retrieval returns relevant approved passages with source references.
- [ ] Unpublished or restricted content is excluded.

---

## Issue 11: Implement human help desk and officer ticket management

**Priority:** P1 | **Depends on:** 03, 04, 07 | **Suggested labels:** support, officers, backend

### Problem
Questions that require individual consideration, officer judgment or current verification need a reliable path to a human.

### Scope
- Provide a support request form with minimal necessary contact information, clear consent and expected next steps.
- Add officer ticket inbox with assignment, status, conversation history, priority and closing workflow.
- Define retention, access boundaries and sanitation of sensitive inquiries; avoid requesting personal scholarship records unnecessarily.
- Provide a straightforward status or reply mechanism for the person who submitted a request.

### Acceptance criteria
- [ ] A visitor can submit a valid inquiry and receive a confirmation/reference.
- [ ] Authorized officers can assign, respond to and resolve tickets.
- [ ] Restricted ticket details are never public or shared with the AI unnecessarily.
- [ ] Invalid or duplicate submissions and unavailable support states are handled.

---

## Issue 12: Build the source-grounded AI help desk

**Priority:** P1 | **Depends on:** 10, 11 | **Suggested labels:** AI, help-desk, privacy

### Problem
Students need useful answers to routine questions, but a generic chatbot risks making up deadlines, eligibility and official requirements.

### Scope
- Build a dedicated assistant that searches the approved knowledge base before answering.
- Require citations linking to original sources; distinguish MIDSA guidance from official DOST or university policy.
- Clearly acknowledge uncertainty and escalate questions requiring human verification or individual decisions to Issue 11.
- Keep API credentials server-side; set rate limits, usage budgets, failure handling and privacy-preserving logs.
- Evaluate using realistic questions, outdated/missing sources, contradictory sources and attempted leakage of restricted records.

### Acceptance criteria
- [ ] Answers are supported by retrieved, traceable sources; unsupported facts are not asserted.
- [ ] Unanswerable or personal questions offer a human support route.
- [ ] The assistant cannot expose private documents, officer data or other users' inquiries.
- [ ] The FAQ and contact options remain usable if AI is unavailable.
- [ ] A repeatable evaluation set and launch quality threshold are documented.

---

## Issue 13: Conduct integration, accessibility, security and launch verification

**Priority:** P0 launch gate | **Depends on:** 02–12 | **Suggested labels:** QA, security, release

### Problem
A visually polished homepage is not sufficient. The public portal, publishing workflow, resources, officer access and help desk must operate together safely and reliably.

### Scope
- Run end-to-end checks for public navigation, news publication, documents, role boundaries, ticket intake and AI escalation.
- Verify desktop/tablet/mobile layouts, keyboard navigation, focus, contrast, meaningful image alternatives and reduced motion.
- Check loading performance, error states, source citations, search discoverability, data backups, secrets and access rules.
- Document deployment options, domain/DNS, HTTPS, monitoring, rollback and officer handover; actual publishing requires separate approval.

### Acceptance criteria
- [ ] Tests and production build pass; no known critical accessibility or authorization defects.
- [ ] Screenshots and test records cover public and officer journeys.
- [ ] Recovery/restore and role-change checks are successful.
- [ ] No sample content or placeholder assets are presented as official organization material.
- [ ] Documentation enables the next batch of officers to maintain the site.

---

## Recommended development order

1. **Issue 01 first:** establish a single base, contracts, design tokens and conventions.
2. **Parallel foundation branches:** Issues 02, 03 and 04, once their interfaces are agreed.
3. **Public experience and officer operations:** Issues 05, 06 and 07; then 08 and 09. Basic news/document publishing should work before AI depends on it.
4. **Scholar support:** Issues 10 and 11, then 12.
5. **Launch gate:** Issue 13.

## Recommended Codex tools for implementation

| Tool or skill | Primary use |
|---|---|
| [Taste Skill](https://github.com/Leonxlnx/taste-skill) | Identity, homepage editorial composition and visual polish (02, 05, 06). |
| [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | Design tokens, responsive UX and functional public/officer UI (01, 02, 07, 09, 11). |
| [Impeccable](https://github.com/pbakaus/impeccable) | Deliberate visual and accessibility critique; use review commands without automatic edit hooks (02, 05, 13). |
| [Vercel Web Design Guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines) | Accessibility, interaction and frontend quality gate (02–13 as applicable). |
| [Product Design](https://chatgpt.com/plugins/product-design) / [Figma](https://chatgpt.com/plugins/figma) | Explore and approve design directions before implementing high-impact screens (02, 05, 07). |
| [Playwright](https://github.com/microsoft/playwright) | Browser screenshots, responsive and end-to-end regression tests (all public/officer journeys). |

Use shadcn/ui or its MCP only if the architecture decision chooses a compatible component stack. Avoid multiple overlapping UI libraries and installing tools solely because they are popular.
