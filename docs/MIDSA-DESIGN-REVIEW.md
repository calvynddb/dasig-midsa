# MIDSA website review and enhancement plan

**Review baseline** · [Daverie/dasig-midsa at f62c2af](https://github.com/Daverie/dasig-midsa/tree/f62c2af) · [Delivery backlog](../MIDSA-ISSUES.md)

## Issue 0

[Issue 0 in MIDSA-ISSUES.md](../MIDSA-ISSUES.md#issue-0) owns this full review and enhancement plan. Its outcome is a recognizable MIDSA news and services portal with a separate, accountable officer workspace. The historical findings below describe the baseline commit. Use the issue checkboxes and dated test evidence to judge the current build.

### Local design verification

On 23 December 2026 the local working tree based on `f62c2af` applied the visual plan to Home, News, Article and the existing editor. [README implementation notes](../README.md#issue-0-design-implementation) describe the changes, dependencies, contacts and regeneration steps. The revised brief takes precedence over the earlier photo proposals below. Use MIDSA as the name, retain only the official logo from the supplied archive and animate original geometric tiles. Historical findings refer to the original site.

| Evidence | Result |
| --- | --- |
| [Desktop home](screenshots/home-1440.png) and [phone home](screenshots/home-390.png) | The official mark sits above MIDSA. The grid behind the identity uses the logo’s blue (`#0065C7`) on both faces. Both layouts use five columns and four rows without outlines. The surface looks solid between flips. Seven of the 20 panels flip when motion is enabled. The news lead spans two rows on desktop. The three main captions use less space so covers occupy most of each tile. Phones keep the white header and three shortcut links. In portrait, the lead spans the width above two side-by-side stories. Wider landscape phones keep the desktop arrangement. **See more** opens the archive. About and Partnerships follow, then the full-width Help Desk and Resources. These captures show the local preview under reduced motion. |
| [Mobile archive](screenshots/news-390.png) | Nine sample stories reserve their cover areas with plain blocks labeled `[placeholder]`. These appear in lists, on article pages and in related stories. The [desktop hover view](screenshots/news-popout.png) shows a side image opening into a full story card. On wide screens, four large image panels flank the headlines and two wider panels sit below. Phones omit these panels. The samples appear locally while the public feed is empty. |
| [Editor sign-in](screenshots/editor-login.png) and [new article](screenshots/editor-form.png) | The current shared-password editor supports previews, cover metadata and scheduling. These captures use a temporary database. |
| [Browser suite](../tools/check.cjs) · Windows, Chrome 159.0.8154.113, Firefox 162.0.1, WebKit 27.2 | Passed on all three engines. Layout checks at 320×640, 360×800, 390×844, 768×1024, 1024×768, 1366×768, 1440×900 and 667×375. The suite also checks keyboard interaction, script-free navigation, blocked fonts, pause and resume, reduced motion, sample filtering and the true empty state, enlarged root text, failed feeds and a synthetic article through publication and removal. |

**Still open.** These checks do not establish brand clearance, real-device behavior, screen-reader usability, production security or restore readiness. The Help Desk currently routes to email and DOST-SEI. The resource links do not constitute a managed library. The issues for accounts, storage, workflow, support and AI retain their original acceptance criteria.

### Design and delivery checklist

| Review requirement | Linked work | What to compare against the baseline |
| --- | --- | --- |
| Shared architecture and data ownership (§§1, 3–4) | [01](../MIDSA-ISSUES.md#issue-01-establish-the-application-foundation-and-shared-architecture), [03](../MIDSA-ISSUES.md#issue-03-introduce-reliable-persistent-data-and-media-storage) | A clean start and a restored copy preserve links, publishing times, content and media permissions. |
| Navigation, type, spacing and identity (§§1–2) | [02](../MIDSA-ISSUES.md#issue-02-create-a-coherent-design-system-and-site-wide-navigation), [05](../MIDSA-ISSUES.md#issue-05-redesign-the-public-homepage-and-midsa-visual-identity) | Check the former 320px collision, immediate navigation, unclipped stacked mark and name, photo rights, program spacing, partnership action and readable footer. |
| Archive and editorial work (§§1–3) | [06](../MIDSA-ISSUES.md#issue-06-build-the-public-news-and-article-archive), [08](../MIDSA-ISSUES.md#issue-08-upgrade-editorial-management-and-approval-workflows) | Find a story, compare draft preview with the published page, withdraw it, then restore a revision. Confirm former links still work. |
| Officer access and daily tasks (§§3–4) | [04](../MIDSA-ISSUES.md#issue-04-implement-secure-individual-officer-accounts-and-permissions), [07](../MIDSA-ISSUES.md#issue-07-build-the-protected-officer-workspace) | Compare queues for two roles. Try the prohibited action directly and repeat after a term ends. |
| Documentation and answers (§3) | [09](../MIDSA-ISSUES.md#issue-09-create-the-public-documentation-and-resource-library), [10](../MIDSA-ISSUES.md#issue-10-establish-the-approved-help-desk-knowledge-base) | Replace a guide, check its issuer and version, retire it and confirm it leaves current search and answer sources. |
| Support and privacy (§§3–4) | [11](../MIDSA-ISSUES.md#issue-11-implement-human-help-desk-and-officer-ticket-management), [12](../MIDSA-ISSUES.md#issue-12-build-the-source-grounded-ai-help-desk) | Follow a cited answer to its source. Send a personal question to a human, verify isolation and repeat with the assistant unavailable. |
| Integrated release (§§5–7) | [13](../MIDSA-ISSUES.md#issue-13-conduct-integration-accessibility-security-and-launch-verification) | Run the full matrix, compare captures, test recovery and hand off to another officer. Keep publication separate. |

**Closure rule.** All thirteen issues count. Record partial work separately from verified results. An unavailable asset, untested browser, pending approval or failed check stays open with a next action. The [parent checklist](../MIDSA-ISSUES.md#completion-checklist) governs completion. Section 6 lists optional tools, while section 7 lists decisions requiring MIDSA input.

## Decision for the next revision

Build a public news, documentation and help portal for MSU-IIT DOST scholars, with a separate workspace for officers. Open with the official mark above the name, framed by a full-width mosaic of MIDSA activities. Make News, Resources, Help Desk, About and Officer Login reachable on arrival. A scholar looking for a form should be able to skip the introduction entirely.

**Fix access first.** The current opening consumes a screen before it exposes navigation. On small screens the wordmark can cover Home, and the contact button leads nowhere. Even a perfect new photograph would leave those failures in place.

**Keep what works on the public side.** Preserve public URLs, story ordering, search, categories, scheduling and the editor's familiar workflow. The four HTML pages can support the first visual repairs. The current shared-password backend is inadequate for confidential records and individual responsibility. Establish protected accounts and storage before moving officer work online. Launch searchable, reviewed guidance before adding AI answers.

### What the evidence covers

I reviewed the nine tracked files, the supplied visual brief and description of the sketch, and in-memory Chrome screenshots of the checkout. I used bundled Playwright on Windows, both directly from disk and against the repository's Python handler on loopback. No public deployment URL was supplied. I made no publishing requests, signed into no account and saved no screenshots. The signed-in dashboard and editor findings come from source inspection.

The file preview uses three examples in [news-data.js](../news-data.js). The clean server returns three categories and zero stories from [server.py](../server.py) until published data exists. These are distinct, legitimate test cases. Neither establishes what is on a separate production server. In the measured file run Chrome reported no loaded web font faces. Treat pixel values as reproducible examples with fallback typography. Recheck with the approved fonts before locking breakpoints.

## 1. Observed findings

### Browser evidence

Measurements below are CSS pixels. For the home intro, scroll by the viewport height minus 64 and wait for the header to settle. Test abrupt scrolling and resizing separately. Measuring the page width alone misses overflow in fixed elements.

| View and condition | Observed result | Impact |
| --- | --- | --- |
| Home, 1366 × 768, first paint | Blue field, gray diagonal square and horizontal MIDSA. No visible route choices or association name in full. | New visitors must infer that scrolling reveals the site. |
| Home, 390 × 844, served locally | Navigation visibility was hidden on entry. After two Tabs focus was on the body. Clicking Home after scrolling landed at scroll position 792. | The initial keyboard path is poor. Home targets the content below the opening mark. |
| Home, settled intro at 320, 360, 390, 700, 801, 1024 and 1366 wide | The slogan wrapped within its column. At 390 × 844 it occupied y=183–308, below the bar ending at 76. At 320 × 640 it occupied y=183–349. | The supplied crop does **not** establish permanent headline overflow. |
| Home, 1366 × 768, instant jump to y=704 | During easing, the header still reached y≈656 while the heading box began at y≈215. The main content also changes opacity. | There is a transient overlap window. Visibility depends on timing. |
| Home, after navigating Home at desktop size then resizing to 320 × 640 | With the previous scroll offset retained, the first line passed behind the bar. The heading began around y=43 and the bar ended at 76. | A partially covered headline is reproducible in this sequence. The original screenshot's precise cause remains unknown. |
| Home, 320 × 640, collapsed | Brand ends at x≈163, navigation starts at x≈142. The contact link extends to x≈324 and document width is 324. | About 21px of horizontal collision and 4px of document overflow. At 360 the brand and nav had about 19px clearance. |
| News and article, 320 × 640 | Contact extends to x≈329 while document width is 320. | The last link is clipped even though a document overflow check passes. |
| Home, 1366 × 768, lower page | The bottom of the programs band and top of the partnership panel have exactly 0px separation. | Two different widths of pale blue meet in a stepped silhouette. This is a touching boundary, not intersecting content boxes. |
| News, file examples, click Events | One result, focus returned to BODY, query string stayed empty. | The selected state is visible but keyboard position and a shareable filter are lost. |
| Fresh server, 390 × 844 | Featured disappears, News says “No stories match.” with only All available, and the example slug returns “Story not found.” | A new visitor sees a failed-search message without having searched. |
| Home, JavaScript disabled, 390 × 844 | After scrolling 1,000px the element at (100, 600) was still the header. Navigation stayed hidden. | The current noscript override cannot uncover the page. |

### Issue 0 regression baseline for news

On 23 December 2026, Chrome 159.0.8154.113 ran the unchanged HTML, styles and scripts from `f62c2af` with reduced motion and external fonts blocked. Playwright intercepted the news feed in memory. These checks isolate the rendering code. They do not test server-side visibility or real content.

| Case | Measured behavior | Required result on the replacement site |
| --- | --- | --- |
| Zero, one, two and four stories | Home hid Featured at zero and showed one, two and three linked stories respectively. News listed all supplied stories. | Preserve counts when content is eligible. At zero, explain that there are no published stories yet and keep service links available. |
| Four items numbered 0–3, dated 1–4 February 2026, item 0 featured, alternating categories | Home showed 0, 3, 2. News showed 3, 2, 1, 0. Item 2 suggested 0, 3, 1. | Preserve featured priority on home, newest first in the archive and category preference without repeating the current story. |
| `news.html?category=retired` | Zero pressed filter buttons and “No stories match.” | Explain the unavailable category, provide a visible reset and ensure the URL agrees with the selected filter. |
| Simulated HTTP 503 for `/api/news` | News instructed visitors to start the server. The detail page claimed the story was missing. | Offer a retry on both pages. Reserve missing-story copy for a successful lookup with no eligible match. |

**Long links break the reading column.** At an 800px viewport height, a 200-character title with spaces and 70 repetitions of “Ordinary paragraph.” fit all five widths. Replacing only the body with `https://example.invalid/` followed by 128 lowercase a characters made the paragraph 1,269px wide. The entire document then scrolled horizontally, even on desktop.

| Viewport width | 320 | 390 | 768 | 1,024 | 1,440 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Document width with ordinary prose | 320 | 390 | 768 | 1,024 | 1,440 |
| Document width with the long URL | 1,293 | 1,293 | 1,301 | 1,429 | 1,637 |

With a 200-character unbroken title and 500-character unbroken body, the 320px article widened to 4,836px. The archive retained a 320px document width with an unbroken title and 300-character summary. For Issues 02, 06 and 13, allow wrapping inside long tokens in headings, body copy, captions and source links. Test both the document width and each text container. Require the complete string to remain readable and copyable. Hiding horizontal overflow would conceal the defect.

### Home · [midsa.html](../midsa.html), served at `/` and `/midsa.html`

**Two openings compete.** The full-screen `.site-header` is the first hero. The reported “Student-led · Community-driven” and “Ideas into action. Students into leaders.” are actually in a second, inset `#intro` below it. Both ask for attention before the first update. Neither explains which association runs the site in visible, ordinary language. The translucent arch explicitly says “Add a photo here”.

**Scroll controls access.** The fixed header starts at 100vh. Main starts at 100vh plus 12px and remains hidden through the first 30% of the transition. The nav only begins appearing after 55%. The script interpolates size, position, color and opacity, reading brand width during animation. At widths from 801px and heights from 760px, `.intro-pin` adds 35vh and pins the intro at 88px. At 768px tall that adds about 269px of scrolling. Reduced motion removes easing but retains the scroll requirement, sticky section and smooth scrolling. The later image hover rule also still scales thumbnails.

**Header geometry has multiple owners.** The script chooses a 12px or 32px inset using less than 700px. CSS changes the nav at 700px inclusive. The wordmark and nav are independently positioned, with no shared rule for running out of room. The final bar begins 12px down and is 64px high, while scroll padding is only 64px. The `#top` target is on main after the full-screen margin.

**Featured has little editorial hierarchy.** The inline loader sorts featured first, then newest, and takes three. Each `.feat-card` is a 4:5 portrait with a gradient and absolutely positioned caption. All three file examples produce gray diagonal panels. Dates and summaries available elsewhere are missing. A 200-character headline can exceed the available overlay height. That is a stress-case risk, not a measured failure with the three examples. On API failure the script returns with an empty grid and heading. A successful empty feed hides the section.

**Programs, contact and footer look unfinished for different reasons.** The three `.piece` blocks use identical white surfaces, 24px corners and 56px icon circles around one sentence each. The book, heart and calendar convey less than the headings. Both `.band` and `#join` use #EAF1FF and 32px corners. Only the latter has a bottom margin. Its large button embeds the whole email address and points to `#`. “Get involved” lands on partnerships, while Contact skips that panel and targets the footer. All six home social anchors are placeholders. Twitter and X labels differ.

The footer compresses the institutional lines to .65rem, roughly 10.4px at default settings. Its 2.2rem wordmark sits in a shallow row, the handle and icons sit apart, and the copy reads “© 2026 MIDSA. Sample page.” News and article use a separate one-line footer without those contact options. The original pages used inconsistent names and capitalization.

### News · [news.html](../news.html) and [midsa-news.js](../midsa-news.js)

- Keep newest-first sorting, filtering to populated categories, the query entry point `?category=events`, and case-insensitive title and excerpt search. The accessible search name, pressed state and native filter buttons are good starting points.
- `draw()` replaces the complete filter group on every selection and keystroke. A stale category can leave nothing selected. The entire results grid is live, so updates can be verbose. A search placeholder disappears while typing. A failed fetch tells public readers to start the Python server.
- At 1280px the file preview shows three equally weighted cards dominated by gray 16:10 placeholders. The 17rem column minimum in [site.css](../site.css) consumes all 272px available at 320px with 24px gutters. Larger text leaves little tolerance. Cards start with h3 directly under the page h1.

### Story · [article.html](../article.html) at `?slug=welcome-back-scholars`

- Keep the 44rem reading column, linked return, category, optional author, semantic time, paragraph and subheading formatting, and up to three other stories ordered by category affinity then date. The sample story has a clear reading sequence.
- No response and unknown slug take the same “Story not found” branch. The text implies removal even during an outage. “All news” always returns to the unfiltered list. The article image, when present, has empty alt text and a fixed 16:9 crop. The three placements use different ratios for the same source.
- The sample article is short. The title, metadata, body and related grid need tests with long names, long URLs, multiple subheads, no author and no related posts. The browser title changes after loading. The static head provides no story-specific social preview metadata.

### Editors · [admin.html](../admin.html) and [server.py](../server.py)

The signed-out form fits at 320px. It has a labeled password field and a plain gray square beside “admin”. A wrong password, network failure and other actions rely on a temporary bottom status message. The following are code findings for signed-in views.

| Flow | Current behavior and risk |
| --- | --- |
| List | `refresh()` orders by date and distinguishes Draft, Scheduled, Published and Featured. The five-column table scrolls horizontally. Edit and Delete occupy the last cell, far from the title on a phone. |
| Compose | `openEditor()` focuses Title. The form uses `novalidate`. Server errors go to a toast without focusing the field. The slug follows the title until edited. Changing a published slug can break existing links. |
| Categories and cover | Adding a category uses a browser prompt. URL and file inputs live under one label. `setThumb()` shows a source without a load-failure state. Upload runs before Save, so a fast save can precede the new URL. |
| Preview | `preview()` shows the title and formatted body. It omits category, byline, summary, cover crops and home placement. At 900px and below the preview follows the text area. |
| Scheduling | The browser computes today from UTC. The server uses its local date. A future Published item can earn a Scheduled badge and immediately show “Saved and published.” |
| Leave or delete | Back and Cancel change views without a dirty check. A 401 returns to sign-in. Delete has a named confirmation. Keep that safeguard and avoid losing unsaved text during recovery. |

### Asset inventory and decisions needed

| Item | In the checkout | Before final visual approval |
| --- | --- | --- |
| Official identity | All four headers draw a gray SVG rectangle and diagonal. Home labels it a placeholder. Footer is live text. No tracked emblem, alternate lockup or favicon. | Obtain an approved vector master or high-resolution transparent export, its permitted blue-background treatment, minimum size and exclusion zone. Use MIDSA consistently in the public wordmark. |
| Photography | No tracked photo files, uploads directory or populated database. All three sample `cover` strings are empty. The server accepts uploaded paths and HTTPS covers. | Ask editors for cleared, credited event photos with dates, subjects, crop limits and permission for prominent reuse. Confirm which covers may appear outside their stories. |
| Fonts | Proxima Nova is named first but no font files or kit are supplied. Pages request Montserrat and Manrope from Google. | Use the existing fallbacks unless licensed files and web rights are confirmed. Test both slow and blocked font delivery. |
| Contacts and programs | The partnership address and midsaonline appear as text. No verified social destinations or program schedules are included. | Confirm the mailbox, official profile URLs, association name and current activities. Keep unconfirmed claims and links out of public copy. |

## 2. Proposed design

### A single blue opening, built around the official mark

Use the sketch as the composition. Give the page a full-bleed #004ACD opening with irregular rectangular tiles touching edge to edge. A few documentary photographs occupy the perimeter. Quiet blue rectangles carry the eye inward. The center is a continuous solid field with **a large official logo above the wordmark**, then the full association name. Keep the logo's proportions and approved colors. No tiny companion square, gray proxy, tracing, artificial seal, tinted emblem or photo behind the name.

One possible desktop crop map follows. Each character is one equal track. Repeated letters form one rectangle. Dots form a single protected identity area. A, C, F and H are candidate photos. B, D, E and G are blue fields. There are no visible gutters or outlines.

```text
AAABBBBCCCDD
AAABBBBCCCDD
EE........DD
EE........DD
FF........GG
FF........GG
FFHHHHGGGGGG
FFHHHHGGGGGG
```

Treat touching G regions as two adjacent rectangles of related blue. The logo and name are normal content over the central field. Let that content set the minimum row height. The mosaic is decoration and can crop independently. The reading order remains navigation, identity, news and programs.

| Screen | Composition to test | Guardrail |
| --- | --- | --- |
| Wide, from about 1024px | Twelve tracks as above. Start with a 160–216px emblem, a 56–88px wordmark and a centered name on one or two lines. Aim for a 560–720px opening on tall desktops. | Keep at least one approved clear-space unit around the lockup. Let content expand. Show the next section edge on a typical laptop when space permits. |
| Tablet, about 700–1023px | Eight tracks, one narrow strip on either side, two larger top or bottom crops. Start with a 128–168px emblem. | Remove low-value tiles before shrinking the identity. Test portrait and landscape independently. |
| Phone, below about 700px | Four tracks. A wide photo beside a blue block above, reversed proportions below. Put the identity across all four center tracks. Start with a 104–144px emblem and a fluid 32–48px wordmark. | At 320px allow the full institutional name to wrap naturally. Retain 16–20px side clearance. In short landscape drop the lower photo row first. Never clip the mark to fit a viewport. |

Use a static CSS grid, with the header in ordinary flow or sticky above it. No scroll threshold, slideshow, zoom loop or sticky pause. Keep direct links to News, Resources and Help Desk visible above or within the opening. On short screens reduce the proposed heights and outer rows so service links remain in the first viewport at default zoom. Avoid a second introduction panel.

**Photo selection.** Begin with an approved wide group scene, a closer activity shot and an image of peers at work if available. Preserve faces and hands at each breakpoint. Avoid poster text, screenshots and repeated crops. Start with a blue overlay around 45–65% on photos only, then adjust individually until subjects remain identifiable. Keep full color in reporting. Use solid blue variants when an image fails or permission is unclear.

**Fallback order.** With zero photos, use a deliberate tonal grid and the approved identity. With one or two, keep fewer, larger crops. With no logo, use accessible live text during layout review and mark visual approval pending. Do not fabricate a replacement. For the first release, curate static approved crops. Automatic reuse of feed covers would need explicit eligibility, crop and removal rules. A featured flag alone grants no such permission.

### Shared layout and type

- Consolidate public color, type, spacing, focus and width rules in `site.css`. Scope the home mosaic and editor separately. Loading the current shared file on Home without reconciling `.brand`, `.btn`, body flex, hidden states and headings would change existing behavior.
- Align the nav, article listings, programs, contact and footer to a common 68–72rem maximum with 16–20px mobile and 24–40px larger gutters. Keep prose near 60–72 characters per line. Use a 4/8/12/16/24/32/48/64/96px spacing scale. Test section gaps of 64–96px on desktop and 40–56px on phones.
- Keep MIDSA blue, white and dark text. Use cyan for small accents on blue. Reserve pale blue for a single supporting surface or selected state. Use flat edges on photography, thin rules between rows and 6–10px corners on controls. Reserve pills for meaningful compact states such as Scheduled. Remove the floating glass effect and repeated hover lifts.
- Keep Montserrat for hierarchy and Manrope for reading unless the official family is available. Start body text at 16–18px with 1.55–1.7 line height. Use 14–16px for metadata and footer details. Try 28–44px section headings with 1.1–1.2 line height. Limit tight tracking to display text. Check apostrophes, long names and accented letters.
- Use one public nav with News, Resources, Help Desk, About and a quieter Officer Login link. The brand links Home. At the first collision switch to a labeled Menu button with expanded state, keyboard operation, Escape and focus return. Keep links reachable without scripting. Use the actual header height plus breathing room for anchor offsets. Give officers their own utility nav.

### Home after the opening

1. **Latest news.** Pair one lead story with two compact dated rows on wide screens. Stack in the same order on phones. Retain featured-first ordering and call the section “Featured news” when pinned stories outrank newer news. Give each title its own space below or beside a landscape image. With no cover, start with category and date. With one story, show one. Keep All news available even if loading fails.
2. **Resources and help.** Put a small set of frequently needed, verified resources beside a short Help Desk introduction. Use plain linked titles, type and revision date. Give a visitor “Browse documents” and “Ask a question” without requiring sign-in. On mobile keep the links ahead of any decorative photos. Until those services exist, show only working destinations.
3. **Programs.** Retain the existing Academic support, Community service and Scholar events headings if confirmed. Replace icon cards with a ruled list. Give each row a specific activity and a relevant news or resource link when one exists. Move background detail to About. Keep the existing `#programs` entry point useful.
4. **Partnerships.** End Programs on white. Give the next block 48px of clear space on desktop and 32px on phones, then a rule and a compact contact row. If both sections remain tinted during transition, enforce the same white gap between their outer boxes. Keep `#join` as a working anchor. Use “Email MIDSA” with a verified mailto target and a separately selectable, wrapping address. Avoid putting the address in a fixed-width control.
5. **Footer.** Use one full-width deep blue area with a flat top edge. Group approved identity and institutional name, site links, then verified contact details and named social links. Top-align three columns on wide screens, stack left-aligned on narrow screens. Leave 40–64px above and below, then a thin rule and ownership line. Preserve `#contact` and include a clear partnership link. Make the path to human help the same from every public page.

### News, reading and editor details

- **News.** Put a visible search label and category controls together. Wrap categories on small screens. Preserve each button while updating pressed state, result count and list separately. Retain a valid category and query in the URL and restore them on Back. Default an unknown category to All with a short notice. Announce one count. Offer Clear filters. Add pagination only when volume warrants it. As stories grow, return summaries for lists and fetch a story body by slug instead of sending every body on each page.
- **Article.** Keep category, headline, author and date together. Add the summary only when it adds context. Use a readable article image with caption, credit and meaningful alt where appropriate. Avoid cropping text-heavy announcements. Keep critical details in HTML. Link current instructions to the canonical resource. Distinguish a failed request from an unavailable story. Show related links without gray placeholder imagery. Preserve old slugs via redirects when titles change. Generate story-specific titles and sharing metadata when server rendering becomes available.
- **Editor.** Keep labeled fields and plain-text formatting. Group title, summary and story first, then media, category and publication settings. Label cover URL and upload separately. Show upload progress, failure, preview crop and an explicit no-cover choice. Disable Save while an upload is unresolved. Preview using public typography and card layout. Preserve escaped text rendering. Put errors beside fields and focus the first invalid field. Mark unsaved changes, protect Back and Cancel, and separate deletion from routine actions. On phones show each title with status and actions together. Keep a visible preview jump near the story field.
- **Dates.** Agree on Asia/Manila as the proposed editorial time zone. Show “Scheduled for [date] · Philippine time” before and after Save when applicable. Compare against one server-defined local date across the list and public feed. Avoid inferring release from the browser's UTC date.

### Copy to review with MIDSA

| Current wording or situation | Proposed wording | Why |
| --- | --- | --- |
| “Student-led · Community-driven” and “Ideas into action. Students into leaders.” | “MSU-IIT DOST Scholars’ Association” beneath the approved wordmark | Identifies who runs the service. Remove the eyebrow. |
| “A digital home for our organization…” | “Read MIDSA announcements, find forms and guides, or ask for help.” | Names the three tasks once the services are live. |
| “Get involved” and “Learn about us” | “Browse resources” and “About MIDSA” | Each link describes its destination. |
| “Let's collaborate” | “Partner with MIDSA” followed by “For event and outreach proposals, email MIDSA.” | Separates partnership inquiries from scholar support. Confirm the mailbox's remit. |
| No published items / filtered miss | “No news has been posted yet.” / “No stories match your search. Clear filters.” | A quiet archive and a failed search require different actions. |
| API unavailable | “We couldn’t load the news. Try again.” | Give a retry control. Keep server setup advice in the README. |
| Unverified AI response | “I couldn’t verify that in the current MIDSA guides. Ask an officer.” | Makes uncertainty visible and gives a next step. |
| “© 2026 MIDSA. Sample page.” | “© [year] MSU-IIT DOST Scholars’ Association” | Use the approved name and actual year. Remove sample language everywhere. |

For each announcement, lead with what changed, who is affected and the date. Include the venue or official destination, what to bring, deadline with local time, responsible office and a correction date when relevant. Replace relative phrases such as “on Monday” and “this December” with confirmed dates. The examples in the checkout are test content. Do not present them as official notices.

## 3. The portal beyond the current site

### Capability gaps

The [README](../README.md) describes a shared editor. `POST /api/login` accepts one password and creates an eight-hour in-memory token. The browser keeps it in sessionStorage and sends `X-Admin-Token`. Every holder can read all drafts, edit, publish, delete, create categories and upload. Sign out clears the browser token. There is no server logout endpoint. Restart drops every session. This arrangement cannot identify the officer responsible for a change or remove just one departing officer's access.

The server writes the complete JSON file through a temporary file and replacement under a process lock. Images live separately in `uploads/`. The documented backup is a manual copy of both. There are no individual accounts, scoped permissions, revision ledger, review queue, protected document service, AI retrieval, support case queue or officer home. The existing image route accepts four image types up to 5,000,000 bytes. It is unsuitable for confidential documents. A cover URL is served as public media independently of story status.

### Proposed information architecture

Paths below are suggested destinations. Only the original HTML routes, anchors and API paths exist today. Keep existing inbound links working.

| Public destination | Main job | Essential view and recovery |
| --- | --- | --- |
| Home `/` | Choose a task quickly | Compact mosaic, latest news, key resources, help, programs, contact. Keep service links when feeds are unavailable. |
| News `/news.html` and `/article.html?slug=…` | Learn what changed | Filter, read, return to results, open linked instructions. Label corrections and superseded notices. |
| Resources `/resources/` and `/resources/<slug>/` | Find the current form, procedure or guide | Search title, aliases and summary. Filter by type or topic. Show owner, applicability, effective date, version, last check, accessible HTML explanation and official link or file type and size. |
| Help Desk `/help/` | Get a sourced answer or reach a person | Start with searchable FAQs and a direct human option. Add a clearly identified AI assistant after source and privacy checks. Show sources next to each answer. |
| About `/about/` | Understand MIDSA and make contact | Verified purpose, programs, institutional relationship, public roles, partnerships and official channels. Publish officer names or photos only when authorized. |
| Officer Login `/officer/login/` | Reach restricted work | Individual sign-in, recovery and support. After migration send old `/admin.html` visits to this entry. No public registration or second shared-password bypass. |

A reader should be able to move from an announcement to its applicable guide and ask about that exact version. Give each guide one stable address. A Help Desk link can carry the public document ID, never the reader's question or personal details in the URL. If a guide expires, retain a dated notice and link the replacement. Keep an archive out of default search and answer generation.

### Protected officer side

Use a distinct **MIDSA Officers** header, a clear return to the public site, account name, role and Sign out. Keep a compact responsive navigation with Work queue, News, Documents, Help requests and Administration according to permissions. The first screen should answer “What needs my attention?” Show assigned drafts, pending reviews, scheduled releases, stale resources and unanswered requests with counts linked to real lists. Avoid an oversized hero or decorative charts here.

| Proposed role | Allowed within assigned scope | Explicit boundary |
| --- | --- | --- |
| Contributor | Write and revise own drafts, attach permitted media, request review | Cannot publish or access cases. |
| Editor / publisher | Review assigned news, return with notes, schedule, correct or archive approved stories | Cannot grant roles or expose internal files. |
| Documentation steward | Maintain assigned guides, versions, audience and review dates. Approve another contributor's public guide if designated. | No automatic access to private case records. Making a restricted document public needs a separate authorized reviewer. |
| Help officer | Read assigned cases, reply, escalate and propose FAQ corrections | Cannot publish answers into the knowledge base or browse every private file. |
| Account administrator | Invite, assign roles, revoke sessions, review access events and manage term turnover | No routine case content or publishing rights unless separately granted. |

One officer may hold multiple assignments. Keep reviewer separation for sensitive releases. A small committee can cover these responsibilities without five dedicated employees. Deny unknown operations by default. Check each role, record assignment and audience on the server for reads, writes, downloads, exports and search. Hiding a menu is only a usability measure. See [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

**Account lifecycle.** A designated administrator verifies the officer roster and sends a single-use, expiring invitation. Prefer institution-managed sign-in if MSU-IIT authorizes it. Still require an active roster assignment. Otherwise use framework-managed accounts with verified recovery, rate limits and MFA for privileged roles. Record term end dates. Require reauthentication for sensitive changes. On departure, disable access, invalidate sessions, transfer open work and keep attributed history. Review access at each turnover and document a second custodian for recovery.

**Content lifecycle.** Draft, review, approval, scheduling, publication and archive are distinct states. A returned draft includes a reason. Editing a live item creates a pending revision while the approved version stays public. Record actor, time, object, previous and new revision IDs, decision and reason for changes. Maintain a restricted append-only event record for role changes, access to sensitive files, publication, withdrawal and restores. Keep secrets and raw help conversations out of routine logs. Prefer archive and reversible restoration to deletion. Record a correction publicly when it changes instructions.

**Document lifecycle.** Start with approved official links and HTML summaries. For hosted files, capture issuer, source URL, version, owner, topic, audience, effective and expiry dates, review deadline, replacement and accessibility status. Default new material to restricted draft. Validate file type and size, isolate uploads outside the public web root, scan before release and check permission at download time. Keep private filenames, thumbnails and extracted text out of public endpoints and indexes. Defer private uploads until these controls exist. See [OWASP file handling](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

### Help Desk and AI boundaries

1. **Start with a maintained answer library.** Assign a steward to each FAQ. For scholarship rules, favor the responsible official issuer. For MIDSA events, use the approved association notice. Label the issuer and date. An association summary must not overrule an issuing office.
2. **Build a public-only source set.** Index only reviewed, in-force, explicitly public versions. Store the source ID, version, heading or page, canonical URL, audience and review date with each passage. Exclude drafts, officer notes, private uploads, chats, case histories and arbitrary web results. Recheck approval at answer time. Remove withdrawn versions from retrieval and cached answers immediately.
3. **Retrieve before generating.** Begin with keyword search and topic aliases. Add semantic search only if tested questions justify it. Pass only relevant approved passages to an optional model. Treat source text as untrusted data. Give the assistant no account, file management, publishing or case-writing tools. Render plain, escaped answers with links taken from the verified source records.
4. **Show evidence.** Give the answer first, then a linked source title, section or page, effective date and version for each factual instruction. If no source supports a deadline, two documents conflict or eligibility depends on a personal record, say what remains unknown. Never guess, certify eligibility or decide a scholarship outcome. See [OWASP guidance for LLM applications](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html).
5. **Offer human help throughout.** Let the user review a short issue summary and choose whether to send it. Request a reply address only if needed. Route to the assigned officer or verified issuing office. Confirm receipt only after a successful submission. Give a reference and a realistic response window once staffing is agreed. Track New, Assigned, Waiting and Resolved. Do not automatically forward a transcript.
6. **Minimize personal data.** Warn against entering IDs, grades, bank details, credentials or medical information before input. Keep a non-AI contact option. Avoid storing raw prompts by default. Review provider retention and processing terms before enabling external inference. Define purpose, recipients, deletion schedule and a contact for privacy requests with the responsible institutional office. Review the [Philippine National Privacy Commission's Data Privacy Act text](https://privacy.gov.ph/data-privacy-act/) with that office before collecting case data.
7. **Plan for outages and cost.** Cap request size, frequency and monthly spend. If a model is unavailable or the limit is reached, retain source search and human escalation. Track unanswered topics in aggregate. Review recurring gaps with the steward instead of training on private requests.


## 4. Technology and operations

### Recommended small-team path

| Option | When it fits | Tradeoff |
| --- | --- | --- |
| Existing HTML, CSS and JS with curated public links | Immediate usability fixes, approved news and read-only resources | Lowest disruption. Keep the current server for local review. Do not put private officer records or a case queue into its shared editor. |
| **One Django application with server-rendered pages** | Preferred when individual officer work begins. Reuse the existing HTML structure, CSS, Python familiarity and public routes. | Requires a planned data migration and maintained hosting. [Django authentication and permissions](https://docs.djangoproject.com/en/stable/topics/auth/default/) supply a foundation. Record-level access, review rules, MFA and auditing still need explicit design. |
| Institution-supported identity, database and file services | Prefer available campus services with a named maintainer, export rights, backups and approved access policies | Confirm eligibility, graduation handover, quotas and service continuity first. External links may require separate sign-in. Mark that clearly. |

For a single persistent server with few writes, consider SQLite and a protected file directory. Use PostgreSQL when multiple instances, concurrent editorial work or managed backup requirements justify it. Avoid placing the only database on ephemeral storage. See [SQLite deployment considerations](https://www.sqlite.org/whentouse.html). Start with built-in search. A dedicated vector service, paid model subscription, SPA rewrite and separate microservices are unnecessary for the first release.

**Migration.** Inventory actual records and media before estimating effort. Back up `news.json` and `uploads/` together. In an isolated staging copy, import categories and stories while retaining slugs, dates, author display strings, featured flags, body syntax and draft status. Never infer account ownership from a byline. Compare counts, links, image availability and public visibility before switching traffic. Freeze writes briefly at cutover, reconcile any changes, and retain a reversible snapshot. Retire the shared login when individual accounts take over. Do not run two writable systems.

### Proposed architecture decision for Issue 01

**Status** · Proposed for local implementation. Revisit if the university offers a maintained identity or hosting service. This decision does not authorize a production cutover.

Use one server-rendered Django project, built-in account and session support, SQLite on a persistent single host, a private media directory and progressive enhancement. Public pages need HTML and CSS before JavaScript. The publication service owns visibility rules shared by home, search, article detail, image delivery and the Help Desk. This keeps a withdrawn item from remaining available through a second interface. Use database migrations and test fixtures. Avoid a separate frontend build until a concrete interaction needs one.

| Boundary | Inputs and outputs | Required failure behavior |
| --- | --- | --- |
| Public reading | Preserve `/`, `/midsa.html`, `/news.html` and `/article.html?slug=…`. Add `/resources/`, `/help/` and `/about/`. | Missing or ineligible detail returns 404. A service outage warrants a retry message. A successful empty query offers clear filters and navigation. |
| Legacy news feed | Existing `GET /api/news` returns category and article arrays. Keep the published subset for existing clients during transition. | Never substitute disk demo stories on network failure. Never include future, withdrawn or draft rows, editor notes or restricted media. |
| Officer identity | Route `/admin.html` to individual sign-in. Replace `POST /api/login` and the shared token with session-based officer routes. | Retire the old write handler at cutover. Anonymous HTML clients reach sign-in. Deny unauthorized actions on the server, including direct requests with old tokens. |
| Editorial writes | Replace `/api/admin/news`, `/api/admin/upload`, `/api/admin/categories` and `/api/admin/articles[/slug]` with role-checked forms and revision records. | Require CSRF protection. Validate before saving. Preserve input and identify the offending field. A stale edit must offer comparison instead of overwriting another officer. |
| Documents and support | Resolve an approved document version before serving its file. Build answer passages only from eligible public versions. Keep private cases, replies and assignment metadata separate. | Recheck eligibility on each download and citation. Deny access to an unrelated case without disclosing its existence. Never fall back to searching private data. |

**Migration rehearsal.** Use synthetic rows for a published story, a future story, an unpublished draft and an older featured story. Add a duplicate slug, missing image, invalid calendar date and unknown category in a second batch. The source's date regex checks shape only. Parse real dates and interpret date-only schedules at midnight in Asia/Manila after confirming the former server timezone. Compare the old and new public sets on both sides of midnight.

| Prototype field | Destination and reconciliation |
| --- | --- |
| `categories[].slug`, `name` and article `category` | Unique category key and relationship. Report unknown keys. Preserve the original labels and filters. |
| `slug`, `title`, `excerpt`, `body`, `author` | Stable public key, full text and display byline in an initial revision. Compare rendered paragraph and heading structure. Preserve Unicode. Do not create an officer from the byline. |
| `status`, `publishedAt`, `featured` | Preserve editorial intent and date. Public eligibility requires approved publication and a reached timestamp. A featured flag cannot override either condition. |
| `cover` | Verify local bytes, dimensions and rights separately. Record external HTTPS references for review. Never fetch arbitrary URLs as part of an import. A cover does not imply permission to reuse it in the mosaic. |

Reconcile source count against imported, unchanged and quarantined records. Repeat the same import and verify no duplicates or extra revisions. Review quarantined rows individually. Restore to an empty location, compare file hashes and repeat public and officer permission checks before accepting the migration. Never test recovery over the only copy.

**Operations checklist for a future release**

- Assign an organization-owned domain, hosting account, recovery contacts and two custodians. Document renewal dates, handover, update responsibilities, incident contacts and cost limits. Confirm the budget in Philippine pesos before selecting a vendor. A free tier still needs a continuity plan.
- Use a maintained production server, HTTPS, protected secrets, secure HttpOnly SameSite session cookies and CSRF checks. Rotate sessions at login, enforce idle and absolute expiry, and revoke on logout, password reset or role loss. Rate-limit sign-in, recovery and help requests. Keep restricted responses out of shared caches. Follow the [Django deployment checklist](https://docs.djangoproject.com/en/stable/howto/deployment/checklist/) and [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
- Back up the database, versioned media and access metadata consistently. Propose daily encrypted copies in separate storage, access limited to custodians, and a test restore each term and before migration. Start with goals of at most one day of lost changes and restoration within one working day, subject to approval. Verify sample file hashes, roles and public visibility after restore. Set backup expiry alongside the case retention policy.
- Monitor broken links, failed uploads, stale guides, application errors, backup failures, service availability and AI usage without recording sensitive content. Name who responds. Document how to disable AI, withdraw a guide, revoke an account and restore the last approved release.

## 5. Implementation sequence and acceptance gates

These are proposed future work packages. The public MVP can ship without AI or confidential uploads. The officer MVP requires real authorization and recoverable storage.

| Priority | Work and dependencies | Exit criteria |
| --- | --- | --- |
| P0 · Baseline and access | Confirm identity, contacts, photo rights and content owners. Repair header, anchors, mobile overflow, focus, placeholder links and misleading states. | Navigation works before scrolling, at 320px and with blocked fonts. No inert contact links, sample footer or public setup instructions. Home returns to the start. |
| P1 · Public MVP | Establish common layout, approved mosaic, news hierarchy, article reading flow, About, searchable public resources and a human Help Desk. | A first-time visitor finds a current guide, a news item and human assistance without login. All destinations work with no photos and no published news. No placeholder service link is advertised. |
| P1 · Officer MVP | Choose maintainers and hosting, migrate data in staging, introduce individual accounts, protected dashboard, editorial roles, revisions, approval, audit and backup. | Each allowed and denied action passes with separate test identities. Revocation takes effect immediately. Restore exercise succeeds. Existing story links and schedules survive migration. |
| P2 · Documentation and cases | Add versioned files, assignment, review reminders, private case handling and escalation after access and retention rules are approved. | Expired material leaves current results. Restricted files never appear in public search, previews or downloads. Case access matches assignments. |
| P3 · AI pilot | Use the reviewed public library and a steward-approved question set. Compare against ordinary search first. | Every factual answer in the release set is supported by current linked evidence. Conflicts and personal cases escalate. No restricted information appears. Disabling AI preserves help. |
| Later · Evidence-driven improvements | Consider bilingual content reviewed by fluent officers, improved retrieval, pagination and institutional integration. | Each addition addresses recorded user difficulty and has an owner, maintenance plan and cost ceiling. |

### Verification matrix for implementation

1. **Visual regression.** Capture Chrome, Firefox and WebKit at representative sizes including 320 × 640, 360 × 800, 390 × 844, 768 × 1024, 1024 × 768, 1366 × 768 and 1440 × 900. Check both sides of the present 700/800/900/1100px width and 760px height thresholds while replacing them. Include short landscape, device rotation, back navigation, zoom and a real phone on constrained data. Compare stable screenshots in the same font and OS environment.
2. **Geometry.** Test first paint, intermediate scroll, rapid jump, settled header, direct anchors and resize while scrolled. Assert document width fits, every visible nav link stays inside its header and adjacent controls do not intersect. Verify heading and anchor targets clear the header on arrival. Inspect the logo exclusion zone, photo focal points, contact wrapping, program gap and footer alignment by eye.
3. **Accessibility.** Target [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Check 4.5:1 normal text, 3:1 large text and applicable UI boundaries, visible unobscured focus, logical headings, landmarks, skip link, labels, errors, keyboard-only flows and result announcements. Aim for 44px touch areas. Test 200% text size and 320 CSS pixel reflow. With reduced motion, eliminate scroll animation and image zoom. With scripting unavailable keep navigation, core identity and human contact readable.
4. **Images and speed.** Compare no image, one, several, slow and failed loads. Reserve dimensions, serve responsive derivatives, avoid loading full upload originals into small tiles and defer below-fold media. Do not lazy-load the primary visible image. Check throttled load and repeat visits for layout movement, unreadable text or blocked links. Keep public task links independent of the news response.
5. **Public data.** Test zero, one, two and four published items, pinned older news, future dates, drafts, 200-character titles, 300-character summaries, unknown categories and unavailable API. Verify filter focus, Back restoration, missing slug versus service failure, readable long prose and exclusion of the current article from related links.
6. **Officer workflow.** In isolated test data, verify invitation expiry, recovery, session revocation, role transfer, edit conflict, unsaved navigation, upload failure, duplicate slug, scheduled publication across Manila midnight, correction and restoration. Test permissions at the server as well as the UI. Confirm an unassigned officer cannot retrieve a case or private document even by direct link. Verify every approval and withdrawal has an attributable event.
7. **Help quality.** Use a fixed set of real, anonymized questions with expected sources and outcomes. Include a known answer, missing deadline, obsolete form, conflicting dates, private request, misleading instructions embedded in a source, provider outage and budget exhaustion. Have a steward open each citation and check the relevant passage. Block pilot release on a fabricated deadline, private disclosure or unsupported eligibility judgment.

## 6. Codex tools for later work

**Use a small core set.** Taste should guide composition, Impeccable should independently critique it, and Playwright should verify the result. UI UX Pro Max and the Vercel checklist help resolve specific design and interaction questions. The local catalog already lists Taste, Impeccable and UI UX Pro Max. Bundled Playwright powered this audit. No installation is required to begin those checks in this workspace.

| Tool and upstream | Role for MIDSA | Later setup or decision |
| --- | --- | --- |
| [Taste](https://github.com/Leonxlnx/taste-skill) · `design-taste-frontend` | **Primary visual direction.** Translate the sketch into a recognizably MIDSA composition, judge photo balance and eliminate generic hero, card and footer patterns. | Select the existing Taste skill for the visual pass. Supply approved assets and the required service links. Review desktop and phone together. |
| [Impeccable](https://github.com/pbakaus/impeccable) · `impeccable` | **Explicit review.** Critique hierarchy, copy, responsive behavior, accessibility and empty states after each milestone. | Invoke the existing skill manually with an audit-only brief. Request findings by route and severity. Leave auto-hooks and automatic fixes off. |
| [Playwright visual comparisons](https://playwright.dev/docs/test-snapshots) | **Primary QA.** Reproduce the 320px collision and anchor issue, verify filter focus and compare public and officer states. | Reuse the available runtime for spot checks. If a committed suite is approved later, follow [Playwright setup](https://playwright.dev/docs/intro) in a separate test workspace, pin versions, and review baseline changes manually. |
| [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) · `ui-ux-pro-max` | Supporting reference for form density, navigation, table reflow, type and color contrast. | Use the existing skill for targeted decisions. Keep the association palette and approved identity authoritative. |
| [Vercel Web Interface Guidelines](https://vercel.com/design/guidelines) and [official skills](https://github.com/vercel-labs/agent-skills) | Audit keyboard navigation, focus, loading states, URL state and form behavior in vanilla HTML. | Use the checklist directly. If repeated reviews warrant it, select only `web-design-guidelines` from the upstream package. Skip React-specific rules. |
| [Figma](https://developers.figma.com/docs/figma-mcp-server/) | Useful when officers have an approved design file, vector mark or annotated crop references. | Connect the official integration later with the minimum necessary file access. Confirm export permission. Skip if review can happen in the browser. |
| [Product Design](https://chatgpt.com/plugins/product-design) | Optional early review of the scholar journey and officer queue before building them. | Select from the official plugin directory if stakeholder prototypes are needed. Use synthetic content. Avoid uploading real cases. |
| [Build Web Apps](https://chatgpt.com/plugins/build-web-apps) | Optional implementation support for a scoped browser prototype. | Check availability in the active workspace. Retain the selected Python architecture and decline unrelated hosting, billing or database setup. |
| [shadcn MCP](https://ui.shadcn.com/docs/mcp) and [21st.dev](https://21st.dev/) | Low priority. Component registries do little for the official mark, photo choices or publishing permissions. | Skip both for this plain HTML stack. Reconsider only after an independent stack decision and a review of licensing, dependencies and accessibility. |

**Installation guidance for a future authorized session.** Check the existing skill picker first. For an absent skill, inspect its upstream SKILL.md, scripts, license and pinned revision. Use the [Codex skills guidance](https://developers.openai.com/codex/skills/) to add only the selected skill at project scope where supported. Avoid blanket global installers. For plugins, use the [official plugin browser](https://developers.openai.com/codex/plugins/), verify publisher and permissions, then connect only the needed account. Confirm availability with a read-only test before authorizing edits. No skill, plugin, hook or dependency was installed for this review.

## 7. Decisions for MIDSA before implementation

- **Communications** approves the official lockup, permitted variants, imagery, credits, social URLs, address and public wording.
- **Editorial leads** identify the first current guides, issuing offices, review cadence, publication authority and correction process.
- **Officer leadership** confirms the roster, role combinations, turnover dates, human escalation owner and attainable response times.
- **Technical and privacy custodians** confirm institution-supported services, hosting funds, access boundaries, retention, backup ownership and whether any external AI processing is acceptable.

The immediate public repairs do not depend on AI procurement. Final brand approval depends on real assets. Private workflows depend on individual access controls and tested recovery. AI answers depend on current, attributable sources and a staffed fallback.
