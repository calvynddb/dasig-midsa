# MIDSA design language and identity

**Current direction — 31 December 2026.** This is the implementation-facing brand brief for DASIG MIDSA and related MIDSA digital experiences. It consolidates the approved direction and the current website's visual system. Use it before designing or redesigning pages. [MIDSA-DESIGN-REVIEW.md](MIDSA-DESIGN-REVIEW.md) records older proposals and review history; this guide supersedes conflicting aesthetic proposals, not their accessibility or functional acceptance criteria.

## Identity and spirit

MIDSA is a youth-led, institutional scholar community. The design should feel energetic, editorial, confident, organized and welcoming: like a purposeful student organization with a strong visual culture, rather than a generic university portal or a SaaS template. Use bold graphic composition and confident scale, restrained ornament, precise alignment and generous breathing room. Balance expressive brand-led moments with efficient, readable information.

- Use the approved official mark, not a generated recreation or a substitute emblem. The repository asset is [assets/logo.png](../assets/logo.png). Preserve its proportions, colors and clear space. Do not place busy photos behind it or tint it arbitrarily.
- Use **midsa** for the stylized lowercase wordmark where that brand treatment applies; use proper **MIDSA** capitalization in ordinary institutional copy and accessible labels. Preserve the association's full official name where context requires it.
- Use actual approved publication artwork and event photographs. Never invent a new official seal, fabricate documentary material, or replace approved articles with generic AI imagery.
- The separately supplied Canva reference set is the authority for approved source artwork and brand treatments; it is not bundled in this repository. Obtain approved/licensed source files before importing them. Do not assume every historical graphic is approved for reuse.

## Color and type

| Role | Current token / value | Use |
| --- | --- | --- |
| Primary royal blue | `--blue: #004ACD` | Brand-led openings, section grounds, major accents, actions and links |
| White | `#FFFFFF` | Reading and service surfaces, negative space; text on primary blue when appropriate |
| Blue wash | `--wash: #F1F6FF` | Secondary panels, subtle visual separation |
| Ink | `--ink: #333333` | Editorial headlines and body text, not dominant dark backgrounds |
| Muted text | `--muted: #545454` | Supporting details with sufficient contrast |
| Divider / neutral | `--line: #CCCCCC`, `--pale: #F5F5F5` | Quiet structural boundaries |
| Link accents | `--link-hover: #254A70`, `--link-light: #CFEBFF` | Interactive states suited to light or blue surfaces |

The active tokens live in [site.css](../site.css). Keep royal blue visually dominant for institutional and community moments, with readable white surfaces and dark editorial text layered deliberately. Tonal blue gradients are welcome when they clarify depth or unify imagery; avoid arbitrary rainbow palettes, heavy black borders and black decorative stripes. Older review notes may mention alternative blues used during specific explorations; #004ACD is the current primary web-system color.

**Typography:** Proxima Nova is the intended brand family. The current repository does not contain licensed Proxima Nova webfont files. Preserve the existing local Manrope (body) and Montserrat (display) fallbacks; use Proxima Nova only if appropriately licensed webfont assets are provided. Use decisive headline hierarchy, compact supporting labels, readable body copy, and deliberate line lengths. Favor the responsive type and spacing scales already present in site.css rather than inventing unrelated scales. Keep headings strong and visually balanced, not oversized at the expense of content or navigation.

## Layout and visual grammar

- Favor geometric composition, rectangular grids, broad blue fields, white editorial cards, overlapping image treatments where purposefully composed, and aligned, uncluttered sections. Use the existing rhythm and gutter token; content should determine height rather than being clipped to arbitrary decorative geometry.
- The opening identity should feel unmistakably MIDSA, with a prominent official logo / wordmark and institutional context. Keep the news and service entry points easy to find.
- News: one large editorial lead with recognizable secondary stories rather than equal generic cards. Lead previews come from the actual article lead (target at most 35 words with the established trailing ellipsis), not AI-generated generic summaries. Preserve category, byline, article links, archive interactions and publication imagery. Prefer the existing responsive, optimized WebP artwork.
- Programs: label the section **Programs**; use landscape 16:9 image tiles, a centered heading, clear rotation controls beneath, and an Explore all programs link below. The published program catalog and ordering must remain manageable by officers. Motion and pop-out depth should enhance navigation, not obstruct reading; support hover/focus and a reduced-motion/static alternative.
- Scholar community: keep the scholar statistics on the About MIDSA page. Treat the major total as the focal point, with explanatory copy and academic year aligned beneath it. Use the real maintained data, simplified legible graphics and accessible labels; don't hardcode historical sample figures or add homepage buttons merely to repeat the statistics. Year order senior, junior, sophomore, freshman where applicable.
- About, Resources, and Help Desk are distinct destinations. Help Desk public entry uses **Ask Pulse AI**; retain its verified routing, reviewed answers, and private support boundaries. Do not add obsolete generic contact/campus-life panels just to fill space.
- Officer tools should share the visual identity while prioritizing task clarity: purposeful navigation, readable forms, explicit actions, concise status feedback and keyboard access. Keep existing features and permissions.

## Interaction and quality

- Animate deliberately: smooth, brief transitions and controlled rotations when they communicate hierarchy or selection. Avoid endless decorative movement, disruptive scroll hijacking, unnecessary zooms, and animation that makes text or controls difficult to use.
- Maintain mobile readability from 320px onward, including short landscape and tablets. Keep clear touch targets (44px minimum for key controls), visible keyboard focus, semantic labels, sufficient contrast and reduced-motion alternatives. Preserve existing navigation and actual destination links.
- Test layouts with real long headlines, publication covers, slower loading, empty states and signed-out/signed-in conditions. Avoid expensive full-size imagery on small screens; use existing responsive assets and preserve performance improvements.
- Do not fabricate production data, placeholder people, publication dates or official claims. Placeholders must be visibly identified and must not be published as fact.
- Do not conflate frontend styling with the backend. Preserve Django routes and templates, news/program CMS, officer authorization, private uploads/support data, production data, and the existing security boundaries. Never replace them with a mock backend or connect production credentials to a design sandbox without separate approval.

## Implementation and review checklist

1. Read this guide, [site.css](../site.css), the relevant actual page/template, and [ARCHITECTURE.md](ARCHITECTURE.md). Start from the current code and approved assets.
2. Match the visual identity before adding new motifs. Use existing tokens, components, official mark and licensed font fallbacks. Prefer reuse over an unrelated design system.
3. If proposing a major change, explain what it improves and show the old/new design at desktop and mobile sizes. Keep all functions and permissions intact.
4. Verify responsive and reduced-motion behavior, keyboard navigation, essential links, images, and relevant backend tests. Check visual quality with real content and empty/error states.
5. Work in a separate preview when experimenting. Do not publish, change live data, or push design experiments to main without approval.

The objective is a coherent MIDSA experience across all pages and related projects, not a cosmetic reskin or an impressive-looking prototype that breaks the real portal.