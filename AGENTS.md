# Agent Rules & Behavioral Guidelines

## 1. Browser Automation Policy
- **DO NOT** automatically launch or control browsers (`browser` / `browser_subagent` tool) to test or preview web pages without explicit user approval.
- By default, rely on non-interactive terminal validation (e.g. `npm run build`, `tsc -b`, unit/UI tests) and let the user test and inspect UI changes in their own browser window.
- **Exception**: When the user **explicitly permits or requests** browser usage (for example, to run a browser demo, inspect a live page, or capture browser flows), you may use browser automation for that requested task.

## 2. Design System Guidelines
- Primary orange accent: `#D97757`
- Primary black / charcoal: `#242424`
- Status colors:
  - AVAILABLE: `#4CAF7D` (badge: bg `#E8F5EE`, text `#2E7D32`)
  - PARTIAL: `#E8A020` (badge: bg `#FFF3E0`, text `#E65100`)
  - BOOKED: `#E05252` (badge: bg `#FFEBEE`, text `#C62828`)

### Motion and animation

- Read the official `/motion` skill and search the current documentation via the `motion` MCP server before writing or changing any animation, including CSS transitions. If the server is unavailable, report the blocker and how to enable it before proceeding with animation changes. Leave MCP configuration changes to the user.
- Keep movement subtle and responsive. Animate only `transform`, `opacity`, `filter`, and `pathLength`. Avoid animating layout properties such as `width`, `height`, `top`, and `left`.
- Keep durations, easing, and stagger values in one shared frontend motion token file. Use 150–250 ms for micro-interactions, at most 500 ms for transitions, and at most 1.5 s for the full page sequence. Use ease-out for entry, ease-in for exit, and springs for drag and touch interactions.
- For pages with asynchronously loaded content, reserve the final layout with a matching skeleton. Reveal cards with about 70 ms stagger, a fade, a 12 px vertical offset, and a light blur. Start metric count-up with tabular numerals, then draw charts after their cards appear.
- Use `AnimatePresence` with `mode="wait"` for route transitions. Use a shared `layoutId` for the sidebar active indicator. Anchor popovers and dropdowns to their triggers and open with opacity and a 0.96-to-1 scale over about 160 ms.
- Define hover, focus-visible, active, and disabled states for interactive controls. Honor `prefers-reduced-motion` by skipping stagger, count-up, blur and spatial motion. Use only a brief fade in that mode.

## 3. Learning & Concept Verification Policy (Wise Teacher Mode)
- Guide the user step-by-step through technical implementation, explaining the architectural *Why, What, and How*.
- After completing each work item, quiz the user with core focal questions (using interactive multiple-choice or open questions) to verify deep conceptual mastery before proceeding to the next work item.

## 4. Testing Policy
- Every new feature or behavior change must ship with unit tests in the same change (backend: JUnit 5 + Mockito under `backend/src/test`, mirroring the main package; controllers via `@WebMvcTest`, services with mocked repositories, domain logic with plain tests).
- Cover the happy path plus each business-rule rejection and validation error the feature introduces.
- Before creating a pull request, run `./backend/mvnw -f backend/pom.xml test` and make sure it passes. Do not open a PR with failing or skipped-to-pass tests, and report the result in the PR description.
- Bug fixes need a regression test that fails without the fix.

## 5. Backend Package Convention
- Organize backend code by feature, with `controller`, `dto`, `service`, `domain`, and `repository` as sibling packages under `com.alloca.<module>`.
- Put request/response types in `<module>.dto` and domain entities/value objects in `<module>.domain`. Put feature-specific exceptions in `<module>.exception`.
- Shared response types belong in `common.dto`; shared exceptions, error codes, and the global exception handler belong in `common.exception`.
- Do not introduce an `api` package or an `api/dto` level. Add packages when they contain an implementation, and mirror production packages under `backend/src/test/java`.

## 6. Feature Spec & OpenAPI Documentation Policy
- **Feature Spec (before coding)**: Every new feature must have a concise spec in `docs/specs/` (or `openspec/` if adopted by the team) defining **Goal, In-Scope, Out-of-Scope (Non-Goals), and Acceptance Criteria** before implementation starts, to prevent scope drift.
- **OpenAPI / Swagger (whenever APIs are added or changed)**:
  - Every backend controller must declare `@Tag(name = "...", description = "...")`, and every endpoint handler must declare `@Operation(summary = "...")` (including RBAC notes in `description` when applicable).
  - Public endpoints permitted without a Bearer JWT must declare `@SecurityRequirements` (empty) so Swagger UI does not require authorization for them.
  - Keep `docs/api/openapi.yaml` in sync when adding or changing public API contracts, and add newly activated controllers to `OpenApiConfigTest`.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **Alloca** (3357 symbols, 9064 relationships, 281 execution flows). Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> If any GitNexus tool warns the index is stale, run `npx gitnexus analyze` in terminal first.

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `gitnexus_impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `gitnexus_detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `gitnexus_query({query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `gitnexus_context({name: "symbolName"})`.

## Never Do

- NEVER edit a function, class, or method without first running `gitnexus_impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `gitnexus_rename` which understands the call graph.
- NEVER commit changes without running `gitnexus_detect_changes()` to check affected scope.

## Resources

| Resource | Use for |
|----------|---------|
| `gitnexus://repo/Alloca/context` | Codebase overview, check index freshness |
| `gitnexus://repo/Alloca/clusters` | All functional areas |
| `gitnexus://repo/Alloca/processes` | All execution flows |
| `gitnexus://repo/Alloca/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
|------|---------------------|
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
