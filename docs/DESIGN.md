# Relay design system and product design

This page describes the Relay interface built on the [Untitled UI React](https://www.untitledui.com/react) design system. It replaces the visual rules in [02-UI-UX-DESIGN.md](02-UI-UX-DESIGN.md). The audit that motivated it is [UI-UX-AUDIT.md](UI-UX-AUDIT.md). The component-by-component migration is [UI-MIGRATION-PLAN.md](UI-MIGRATION-PLAN.md).

## 1. Philosophy

Relay's promise is "an answer you can check". The interface has one job: make that promise visible without making the customer read a database.

1. **The answer comes first, the proof right under it.** A customer reads a plain sentence, then sees the records and policy it rests on, in that order.
2. **Account facts and policy text never look alike.** Account evidence is a structured financial object (amounts, dates, status). Policy evidence is a quoted document. A customer can always tell "this is what your account says" from "this is the rule".
3. **Show only what was recorded.** Progress steps, citations, numbers and charts come from saved events, tool records and eval reports. When something is not recorded, the UI says so or stays silent. It never fills the gap.
4. **Two audiences, two densities.** Customers get calm, spacious, plain-language screens. Operators get dense, precise tables and traces. One design language serves both, with different density.
5. **Untitled UI is the only visual system.** Typography, colour, spacing, radius, shadow, icons and interaction states come from its tokens and components. Relay adds product components on top, never a second style.

## 2. Visual identity

- **Wordmark.** "Relay" set in Inter semibold, preceded by a small mark: two offset rounded squares in the brand colour, suggesting a hand-off. Original artwork, no third-party logos.
- **Brand colour: indigo** (Untitled UI `indigo` scale mapped to `--color-brand-*`). Chosen over the previous teal because teal sits next to Untitled UI's green success scale, and a financial UI must never let "brand accent" read as "settled". Indigo is calm, reads as trustworthy, and stays distinct from success (green), warning (amber) and error (red).
- **Neutrals: Untitled UI gray.** White primary surfaces, `bg-secondary` for the app canvas and panels, `border-secondary` hairlines.
- **No decoration.** No gradients, glass, illustrations of robots or sparkles. The only "AI" signal is the agent avatar, a brand-tinted featured icon.

## 3. Layout directions considered

Three directions inside Untitled UI's application layouts were sketched and compared against the real data the API returns.

**A. Three-column console** (sidebar, conversation, permanent right inspector). This is the current layout, restyled. It keeps everything visible but gives operator data equal weight with the conversation on the customer's screen. Rejected: it fails the "customer first" requirement and wastes space when there is no run.

**B. Focused conversation with on-demand context.** Untitled UI sidebar navigation, a centred conversation column about 720 px wide, financial components rendered inline under each answer, and a collapsible account context panel on the right. The full trace opens in an Untitled UI slide-out panel only when asked for. Operator pages use full-width tables with slide-out detail.

**C. Case file.** A split view: conversation on the left, a growing "case file" document on the right that collects findings. It suits long investigations, but Relay runs are short (1 to 6 tool calls), so the case file would be mostly empty. It also duplicates the evidence shown under each answer.

| Criterion | A | B | C |
|---|---|---|---|
| Visual quality | Busy | Calm, focused | Good, heavy |
| Financial clarity | Fair | Strong (inline components) | Strong but split |
| Customer experience | Weak | Strong | Fair |
| Information architecture | Mixed audiences | Clear split | Clear but redundant |
| AI interaction quality | Fair | Strong | Fair |
| Observability | Strong | Strong (slide-out, operator pages) | Weak |
| Feasibility | High | High | Medium |
| Consistency across pages | Fair | High (same shell, tables, slide-outs) | Low |

**Chosen: B.** It is the only direction where the customer's screen is about the customer, while every trace stays one click away. The comparison was made on paper with wireframes against the real event and evidence shapes, not with three coded prototypes. All three use the same Untitled UI shell, so they differ only in the content area, and B's risks (panel width, inline components) were checked in the browser review passes instead.

## 4. Information architecture

```
Relay
├── Customer
│   ├── Workspace            /                 conversation, account context, approvals
│   └── Personal Agent       /personal-agent   delegate a read-only agent
└── Operations
    ├── Agent Runs           /runs             run history, trace, retrieval inspector
    └── Evaluations          /evaluations      agent eval, retrieval eval
```

The sidebar groups pages under **Customer** and **Operations**. Routes are unchanged.

**Demo controls** (scenario, persona, mode) live in a compact toolbar in the top-right of the page header. The mode badge stays visible on every page because fixture and live results must never be confused, but it is a small Untitled UI badge, not a full-width bar.

**Account menu.** The sidebar footer shows the signed-in demo person (avatar initials, name, role). It changes with the scenario on the Workspace and shows the operator on operator pages.

## 5. User journeys

| Journey | Screens |
|---|---|
| Ask why a payment is still due after a return | Welcome → suggestion or typed question → live investigation steps → answer with refund overview, payment schedule, loan summary, policy citation → approve opening a case in a confirmation dialog → case confirmation |
| Check for a double charge | Answer with a side-by-side transaction comparison, each charge labelled settled or pending. Possible duplicates hand off to a specialist. |
| Which loan? | Answer asks to choose, loan options as selectable cards |
| Outage | Live steps show a failed step, then a specialist hand-off card |
| Operator reviews a run | Agent Runs → filter or search → open a run → slide-out with summary, timeline, retrieval inspector, evidence |
| Operator reviews quality | Evaluations → agent metrics vs baseline → failures → retrieval method comparison |
| Delegate | Personal Agent → issue grant → run investigation → see flow and result → approval attempt refused |

## 6. Page layouts

**Shell.** Untitled UI sidebar (280 px, collapsible to a 68 px icon rail on desktop, a slide-in menu below 1024 px). Content area on `bg-primary`. Each page starts with a header: title (`text-lg` to `display-xs` semibold), one-line supporting text, actions on the right.

**Workspace.**
- Header: "Workspace", the signed-in customer, the demo toolbar, and an "Account" toggle for the context panel.
- Conversation column, max width 720 px, centred. Composer docked at the bottom of the column, with a soft top fade so content scrolls under it.
- Welcome state: greeting with the customer's first name, one sentence on what Relay does, five suggested questions, all mapped to intents the agent handles (refund, duplicate, payment).
- Account context panel, 340 px, right side, at 1280 px and wider. Below that it opens as a slide-out.

**Agent Runs.** Header with metric summary (runs shown, completed, failed, hand-offs, delegated), filter bar (search, status tabs), Untitled UI table, slide-out run detail.

**Evaluations.** Header with report metadata badges. Section 1: agent metric cards with targets. Section 2: agent vs baseline table. Section 3: failures table. Section 4: retrieval eval method comparison with bar meters. Section 5: notes.

**Personal Agent.** Two columns: left is the three-step delegation flow (grant, investigate, attempt approval), right is the live flow diagram and result.

## 7. Component inventory and Untitled UI mapping

| Need | Untitled UI component (free, MIT) | Relay usage |
|---|---|---|
| Buttons | `base/buttons/button`, `button-utility`, `close-button` | All actions |
| Badges | `base/badges/badges` (`Badge`, `BadgeWithDot`, `BadgeWithIcon`) | Status, mode, trust tier, outcome |
| Avatar | `base/avatar/avatar` | Account menu, agent and customer messages |
| Inputs | `base/input/input`, `base/textarea/textarea` | Run search, composer, delegated message |
| Native select | `base/select/select-native` | Demo scenario picker (native for reliable keyboard and mobile use) |
| Dropdown | `base/dropdown/dropdown` | Row actions |
| Tooltip | `base/tooltip/tooltip` | Citation previews, icon button labels |
| Tabs | `application/tabs/tabs` | Run status filter, run detail sections |
| Table | `application/table/table` | Runs, eval comparison, failures |
| Modal | `application/modals/modal` | Approval confirmation |
| Slide-out | `application/slideout-menus/slideout-menu` | Run detail, trace, mobile account panel |
| Empty state | `application/empty-state/empty-state` | No runs, no report, no account context yet |
| Loading | `application/loading-indicator/loading-indicator` | Page loads |
| Progress | `base/progress-indicators/progress-indicators` | Metric meters, loan paid progress |
| Featured icon | `foundations/featured-icon/featured-icon` | Section and card icons |
| Sidebar | `application/app-navigation` (`sidebar-navigation-base`, `nav-item`, `nav-list`, `mobile-header`) | Shell |
| Icons | `@untitledui/icons` | Everywhere |

**Not available free** (metric cards, chat message components, timeline, stepper are PRO or absent). Relay builds original ones from free primitives and tokens: `MetricCard`, `MessageRow`, `InvestigationProgress`, `RefundTimeline`. No PRO source was copied.

## 8. Foundations

All values are Untitled UI tokens from `src/styles/theme.css`.

**Typography.** Inter Variable, self-hosted from npm because the CSP allows fonts only from the same origin.

| Use | Token | Weight |
|---|---|---|
| Page title | `text-display-xs` (24/32) | semibold |
| Section title | `text-lg` (18/28) | semibold |
| Card title | `text-md` (16/24) | semibold |
| Body, answers | `text-md` (16/24) for answers, `text-sm` (14/20) elsewhere | regular |
| Supporting, labels | `text-sm` | medium for labels |
| Meta, table secondary | `text-xs` (12/18) | regular or medium |
| Numbers | Inter with `tabular-nums` | semibold for amounts |
| Code, IDs (operator only) | `font-mono text-xs` | regular |

**Semantic colours.** Text: `text-primary`, `text-secondary`, `text-tertiary`, `text-quaternary`, `text-brand-secondary`. Surfaces: `bg-primary`, `bg-secondary`, `bg-secondary_subtle`, `bg-brand-primary`. Borders: `border-primary` for inputs, `border-secondary` for dividers and cards. Status: Untitled UI badge colours `success`, `warning`, `error`, `gray`, `brand`, plus `blue` for informational knowledge sources.

**Status mapping** (one table, in `src/components/status.ts`):

| Domain value | Badge colour | Label |
|---|---|---|
| Payment SETTLED, refund POSTED, schedule PAID, tool ok, run completed, case CREATED | success | Settled, Posted, Paid, OK, Completed, Created |
| Refund PENDING, payment PENDING, schedule DUE, run queued or running, proposal PROPOSED | warning | Pending, Due, Running, Awaiting approval |
| FAILED, timeout, error, denied, EXPIRED | error | Failed, Timed out, Error, Denied, Expired |
| Loan ACTIVE | brand | Active |
| Anything else | gray | The value, sentence case |

**Spacing.** Tailwind 4 px scale as Untitled UI uses it: 4, 8, 12, 16, 24, 32, 48. Cards pad 16 to 20, page gutters 32 (desktop) and 16 (mobile), sections separated by 32.

**Borders and elevation.** 1 px `border-secondary` hairlines. Radius `rounded-xl` for cards and panels, `rounded-lg` for inputs and buttons, `rounded-full` for badges and avatars. Shadow `shadow-xs` on cards, `shadow-lg` on popovers, `shadow-xl` on slide-outs and modals. Nothing else.

**Icons.** `@untitledui/icons` line icons, 16 px in dense UI and 20 px in navigation, `text-fg-quaternary` by default. Every status has an icon or text, never colour alone.

## 9. Generative financial UI

Agent replies are rendered by a typed registry, not as free text. The registry maps **validated data** to components. The model never chooses components and never emits markup.

```
RunView (from saved events)
  ├─ result.outcome        → AnswerBlock | ClarifyBlock | HandoffCard
  ├─ cited evidence        → groupEvidence() → AccountEvidence {loan, refunds, payments, schedule}
  │                                          → KnowledgeEvidence {policies}
  ├─ AccountEvidence       → RefundOverview, PaymentSchedule, LoanSummary, TransactionComparison
  ├─ KnowledgeEvidence     → KnowledgeCitation (expandable source preview)
  ├─ proposal              → ApprovalCard → Modal → SupportCaseConfirmation
  ├─ tools                 → InvestigationProgress (customer wording)
  └─ unknown evidence kind → FallbackEvidence (labelled facts)
```

Rules:
- Components read only `Evidence.facts` and `RunResult` fields. Every amount shown is a field of a record a tool returned.
- The one derived number is loan progress, `(principal − balance) / principal`, computed from one verified loan record.
- Duplicate status is never inferred by the UI. The comparison shows each charge's recorded status. The conclusion comes from the validated answer text.
- The refund lifecycle shows only the two statuses the domain has, Pending and Posted.
- `InvestigationProgress` maps tool names to plain steps: `list_loans` "Finding your loans", `search_policy` "Checking relevant policies", `get_loan` "Reviewing your loan", `get_refund` "Checking your refund", `list_payments` "Reviewing your payments", `get_schedule` "Checking your payment schedule". An unknown tool shows "Reading your records". Steps appear only when their `tool.started` event arrives.
- "Checked against your records" appears only on `answered` results, because the validator replaces any answer that fails a check with a hand-off.

## 10. Knowledge citations

- Inline citation chips in the answer: numbered, `[1]`, with the kind's icon. Hover or focus shows a tooltip with the source title. Clicking scrolls to the source and highlights it briefly.
- Sources are split into **From your account** (financial components) and **Policies Relay used** (knowledge citations).
- A knowledge citation shows: document title, "Relay policy" or "Third-party source, not Relay policy" badge, version, and the first two lines of the passage, expandable to the full passage. Text is rendered as plain text (React escaping), never as HTML.
- Customers never see ranks, scores, embedding models or fusion. Those live in the Retrieval Inspector on Agent Runs.
- If an answer cites no policy, the section is omitted. If policies were read but not cited, a quiet line says how many.

## 11. States

| State | Treatment |
|---|---|
| Loading page | Untitled UI loading indicator, line-simple, with a label |
| Loading list | Skeleton rows in the table shape |
| Streaming | Investigation steps appear one by one, the running step has a spinner, finished ones a check |
| Empty | Untitled UI empty state with a featured icon, a title, one sentence, and an action where one exists |
| Error | Inline alert with the API message, a "Details" line with code and request ID, and a Retry button |
| Cancelled | Warning alert "You stopped this request" with Retry |
| Hand-off | `HandoffCard`: featured icon, "A specialist will take it from here", reason, next steps |
| Success | `SupportCaseConfirmation` with the case reference and what happens next |

## 12. Interaction patterns

- **Smart scroll.** The conversation follows new content only when the reader is within 120 px of the bottom. Otherwise a "Jump to latest" button appears.
- **Composer.** Enter sends, Shift+Enter adds a line, 2,000-character limit with a counter near the limit, Stop button while a run is active.
- **Approval.** "Review and approve" opens a modal with the action, reason, effect and expiry. Confirm calls the API, Cancel closes the modal without a request. Demo-only "Approve again" sits in the confirmation card to show idempotency.
- **Slide-outs** close on Escape, on the close button and on the backdrop, and return focus to the opener (React Aria).
- **Motion.** Only 150 to 200 ms fades and slides from Untitled UI's `tailwindcss-animate` classes. `prefers-reduced-motion` turns them off.

## 13. Responsive behaviour

| Width | Behaviour |
|---|---|
| 1920, 1440 | Sidebar, centred conversation, account panel open |
| 1280 | Sidebar, account panel open, conversation narrows |
| 1024 to 1279 | Sidebar, account panel as a slide-out |
| 768 | Mobile header with menu, single column, slide-outs full height |
| 390 | Same as 768, composer full width, financial components stack |

## 14. Accessibility

Target WCAG 2.2 AA. React Aria components supply roles, focus management and keyboard support. Relay keeps the skip link, landmark regions with labels, visible focus rings (Untitled UI `outline-focus-ring`), text with every status colour, `aria-live` announcements for run progress and results, and 44 px touch targets on mobile. Contrast uses Untitled UI's text tokens on their intended surfaces. No full conformance is claimed; checks run are listed in the transformation report.

## 15. Dark mode

Deferred. Untitled UI supports it through a `.dark-mode` class, but delivering it means reviewing every page and every financial component in both themes. That review would take time from the P0 customer experience, so it was cut, as the brief allows for P2 items.
