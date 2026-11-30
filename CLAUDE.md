# BPMN_IQ_8

## Project shape
- Yarn workspaces monorepo, two independent apps: [client/](client/) (Vite + React + TS, Ant Design, react-plotly.js) and [server/](server/) (Node/Express + Mongoose/MongoDB).
- Root `yarn dev` runs both concurrently (`predev` runs [scripts/cleanup.bat](scripts/cleanup.bat) first); server serves an `/api/health` check the client waits on.
- Server domain: BPMN business-flow/process modeling — models for Components, Diagrams, Capabilities, Servers, Databases, Tasks, StatusRef, ApplicationFeatureDevCost, etc. under [server/models/](server/models/), routes under [server/routes/](server/routes/).
- Most of [server/](server/) root is one-off inspect/check/backfill/migration scripts (`check_*`, `inspect_*`, `_tmp_*`, `seed_*`) run ad hoc against the live DB — not part of the app runtime.
- Main client UI entry point under active development: [client/src/components/Dashboard.tsx](client/src/components/Dashboard.tsx) (large file — FlowDashboard, YoY Feature Cost 3D chart, US Server Map, SearchAll tab, Business Flow risk rows, etc).

## Session log
Newest entry first. Each entry: date, what was in flight, what's uncommitted/unresolved.

### 2026-11-30 (10) — Pushed to main
- Committed `2d49a88` (collapsible Diagram Search / process flow tile columns; the 2026-11-30 (9) entry below is now committed), fast-forwarded and pushed `main`. The deploy succeeded in 5m34s; live `/api/health` returns version `2d49a88`.

### 2026-11-30 (9) — Collapsible Diagram Search and process flow tile columns
- [DiagramBrowser.tsx](client/src/components/DiagramBrowser.tsx): each column has a "<" (LeftOutlined) button in its header.
  - Collapsing folds it into a 34 px `CollapsedStrip` with ">" (RightOutlined) and a vertical label, which also expands. The labels are "Diagram Search" ("(filtered)" when criteria are set) and "Process flows (N)".
  - State `{criteria, results}` is kept in localStorage `bpmniq_diagram_columns` and reported via the new `onColumnsChange`.
  - Exported `diagramBrowserWidth(cols)`: both open = null (default w-1/2, 560–640 px); criteria only 294; results only 414; both collapsed 68.
- App.tsx keeps `diagramColumns` and sizes the DiagramBrowser host from it, so the canvas gets the freed space.
- **Verified in the browser:** canvas width 868 → 1094 (criteria collapsed) → 1440 px (both); the state survives a reload (2 strips); re-expanding restores 110 tiles; screenshots checked. `tsc` 0 errors.
- Not committed.

### 2026-11-30 (8) — Pushed to main
- Committed `1a209fc` (Ask BIQ attention indicators + vendor support in `get_flow`; the 2026-11-30 (7) entry below is now committed), fast-forwarded and pushed `main`. The deploy succeeded in 5m10s; live `/api/health` returns version `1a209fc`.
- Checked on Azure:
  - `/support-lifecycle/applications`: 95 apps (5 red / 86 amber / 4 green), the same as local.
  - Ask BIQ answered a short vendor support question for Special Finance Processing correctly (30% now → 41% / 51% in 1 year, Redis Insight first, estimate caveat). The test conversation was deleted.

### 2026-11-30 (7) — Attention indicators in Ask BIQ answers
- User-approved recommendations: chips for **every measure** (SOX, Jira, security, defect, vendor support), **red/amber only**.
- **Server:**
  - New `applicationSupportIndex()` + `GET /api/support-lifecycle/applications`: every catalogued app by lower-cased acronym, with rating, servers / software, now and +1 year, next loss. Today 95 apps: 5 red, 86 amber, 4 green.
  - `get_flow` (tools.js) now also fetches `/support-lifecycle/diagram/:id` best-effort. It adds `vendorSupport` (flow summary with checkpoints and the top 5 products losing support; per application the same, or "no data" for uncatalogued) and per-task `vendorSupportAttention` (that task's red/amber apps).
  - The system prompt now says to mention red/amber vendor support exposure (with the estimate / uncatalogued caveats) when describing a flow or app, and that the app shows status chips, so the model needn't repeat every rating.
- **Client:**
  - The tile chips moved to the shared [AttentionChips.tsx](client/src/components/AttentionChips.tsx) (`AttentionChip`, `FlowAttention`, `ApplicationSupportChip`; `compact` = icon + value, the tooltip names the measure). DiagramBrowser imports it.
  - `loadApplicationSupport()` (cached) in flowHealth.ts; `getApplicationSupportIndex` and `ApplicationSupport` in api.ts.
  - [AskBiqPanel.tsx](client/src/components/AskBiqPanel.tsx) loads flow health + the app index when opened, and puts compact chips after the **first mention** of each flow / app link (not while streaming). New context suggestion: "What vendor support risks does <flow> have over the next 3 years?"
- **Bug found and fixed:** the first version tracked "first mention" with a Set mutated during render. React StrictMode renders twice, so the kept render saw every link as already chipped and showed **no chips**. Now `toMarkdown` marks first mentions with `#first` on the `biq:` URL in a pure pass.
- **Verified:**
  - "Tell me about the Special Finance Processing flow." (no mention of support) took 21 s and 6 tools (get_flow first). The answer had its own "Vendor support (red)" section with now / 1 year / drivers / caveat.
  - In the panel: chips ⚠2 / 6 late / 30% after the flow link and 30% after CREDIT-DECIDE; tooltip checked. Test conversation deleted.
  - `tsc` 0 errors.
- Not committed.

### 2026-11-30 (6) — Pushed to main
- Committed `f2286c5` (canvas vendor support, tile attention indicators, title banner zoom scaling, shared `flowHealth.ts`; the 2026-11-30 (3)–(5) entries below are now committed), fast-forwarded and pushed `main`. The deploy succeeded in 5m57s; live `/api/health` returns version `f2286c5`.
- Checked on Azure: `/support-lifecycle/diagram/<Brand Partnership Activation>` returns flow amber (10.3% now), analytics-hub amber, and the two uncatalogued apps as no data, the same as local.

### 2026-11-30 (5) — Title banner scales with the diagram; vendor support chip under the title
- At the user's request ([BpmnEditor.tsx](client/src/components/BpmnEditor.tsx)):
  - **The title banner now scales with the canvas zoom.** Single and composite banners use `titleBannerTransform(scale)` = `translate(0,-100%) scale(s)`, origin left bottom, so they are pinned at the anchor above the first lane.
  - `titleScreenPos` and section positions carry `scale` (viewbox.scale), and `TITLE_SCREEN_GAP_PX` is multiplied by it.
  - Before, the banner moved with the diagram but kept a fixed screen size.
- **The vendor support chip now sits on its own line under the title and breadcrumb, inside the banner** (in-flow, inline-flex, light rating background), not in the top-left corner row. The SOX badge keeps the top-left corner (`renderDiagramCornerBadges` now holds only SOX); Jira keeps the top-right corner.
- **Verified in the browser** on Warranty Product Presentation & Recommendation: after Ctrl+wheel zoom, the banner and the task boxes both grew 1.82× (525 → 957 px vs 110 → 200 px), the chip is below the title, and screenshots were checked. `tsc` 0 errors.
- Not committed (together with the tile indicators and canvas vendor support entries below).

### 2026-11-30 (4) — Attention indicators on the Business Processes search tiles
- **New [utils/flowHealth.ts](client/src/utils/flowHealth.ts):** the per-flow rating rules (`soxLevel`, `securityLevel`, `defectLevel`, `supportLevel`, `overallLevel`, `worstLevel`, `LEVEL_*`), moved out of FlowScorecardBoard, which now imports them; only its radar-based `changeLevel` stays local.
  - `loadFlowHealth()` fetches scorecards, Jira `/flow-aggregates` (rag = Heat Map rules) and vendor support in parallel, each best-effort. It builds `byId` (levels, overall, raw data) and is shared and cached for 2 minutes on the client.
  - New `getJiraFlowAggregates` and `JiraFlowAggregate` in api.ts.
- **[DiagramBrowser.tsx](client/src/components/DiagramBrowser.tsx) tiles:**
  - A "Critical" / "Needs attention" tag after the status tag.
  - A chip row (`FlowAttention` / `AttentionChip`) with **only the red/amber measures**, each with icon + word + value and a tooltip:
    - `SOX ⚠n` (or compliance %);
    - `Jira n late` (or due soon);
    - `Security n%`;
    - `Defect n%`;
    - `Support n%` (or "in 1y").
  - A "Needs attention" switch in the results header filters the tiles (`shownDiagrams`, display only, like the type-ahead, so the canvas is never cleared) and changes the count text.
- **Verified in the browser:**
  - 110 tiles; chips: SOX 73, Jira 62, Support 100, Security 43, Defect 26.
  - Overall 29 Critical / 65 Needs attention / 16 none, the **same as the Dashboard** (29/65).
  - The switch shows "94 of 110 … need attention"; screenshot checked.
  - `tsc` 0 errors.
- Not committed (together with the canvas vendor support entry below).

### 2026-11-30 (3) — Vendor support on the Business Processes diagram canvas
- **Server:** `diagramSupport(diagramId)` in [supportLifecycle.js](server/services/supportLifecycle.js) and `GET /api/support-lifecycle/diagram/:diagramId`.
  - Returns the flow summary (totals, checkpoints now / +1 / +2 / +3 years, rating, next loss, top 6 drivers, uncatalogued applications).
  - Plus `byApplication` keyed by lower-cased acronym (what task application rows show), each with the same summary; an uncatalogued application gets `{catalogued: false, rating: 'no data'}`.
  - Verified on Special Finance Processing: CREDIT-DECIDE 29.7% → 40.5% / 50.8%, matching `/flows`.
- **[BpmnEditor.tsx](client/src/components/BpmnEditor.tsx):** new props `showVendorSupport` (defaults to `showSoxControls`, which defaults to `showProperties`) and `onOpenVendorSupport(diagramId)`.
  - Data is loaded per diagram on screen like SOX (`supportByDiagram`), with sections on a composite canvas resolved via `soxDiagramIdForElement`. Application rows redraw when it arrives.
  - **Application rows:** a chip with a server-with-slash icon and the % of servers unsupported now ("1y" if nothing yet), shown **only for red/amber apps** to keep rows quiet. Tooltip: `supportSummaryTitle`. A click bubbles to the row, so the app card opens.
  - **App card:** a "Vendor support" section (rating tag; servers / software; checkpoint table with hardware / OS on hover; next loss; up to 5 products losing support within 3 years; estimate caveat), from `SelectedApplication.vendorSupport` captured at click.
  - **Title banner:** badge "30% srv now · 41% / 51% sw in 1y", coloured by rating, with a full tooltip. Clicking it opens the Vendor Support tab on the flow (App passes `handleOpenVendorSupport` to the Business Processes editor).
  - The SOX and support badges now share one top-left row (`renderDiagramCornerBadges`; the SOX badge lost its own absolute positioning). Placement history: bottom-right covered the breadcrumb; top-right of centre hit "Add Note" and the properties panel.
- **Verified in the browser** on Special Finance Processing and Daily Production Scheduling: badge text, 6 CREDIT-DECIDE row chips at 30%, the card section, title badge → Vendor Support filtered to the flow, and badge placement screenshots. `tsc` 0 errors.
- Not committed.

### 2026-11-30 (2) — Pushed to main
- Committed `050a19a` (vendor support in Ask BIQ's `flow_scorecards`; the 2026-11-30 entry below is now committed), fast-forwarded and pushed `main`. The deploy succeeded in 5m31s; live `/api/health` returns version `050a19a`.
- Checked on Azure: Ask BIQ ranked Special Finance Processing (30%), Finance Contract Funding (26%, 18 servers) and Daily Production Scheduling (26%) via `flow_scorecards`, the same as local. The test conversation was deleted afterwards.

### 2026-11-30 — Vendor support in Ask BIQ's flow_scorecards tool
- `flow_scorecards` ([tools.js](server/services/assistant/tools.js)) now also fetches `/support-lifecycle/flows` best-effort, in parallel; if it fails, each flow gets `vendorSupport: {unavailable: true}`.
  - Each flow gains `vendorSupport`: rating; servers and software installs; checkpoints now / +1 / +2 / +3 years (servers unsupported and %, hardware / OS, software unsupported and %); out of warranty now; next loss; uncatalogued applications. A flow without catalogued infrastructure gets "no data" plus a note.
  - The result adds `vendorSupportAsOf` and `vendorSupportRule`.
  - New sortBy `vendor_support_now` / `vendor_support_1y`. The description covers it, including the hardware-estimate caveat.
- **Verified:** the question "scorecards for the 5 flows most exposed to unsupported vendor tech now" took 17 s and 1 tool. Its top 5 and percentages match the API exactly. The answer noted the shared MES-PRO tie and the uncatalogued-application gap.
- Not committed.

### 2026-11-29 (2) — Pushed to main; user scott_t
- Committed `7631e48` (the vendor support row on the flow scorecards and the Vendor Support scroll fix; the 2026-11-29 entry below is now committed), fast-forwarded and pushed `main`. The deploy succeeded in 5m33s; live `/api/health` returns version `7631e48`.
- At the user's request, created user `scott_t` (role Editor, with a password) via `POST /api/admin/users`, so it is hashed and recorded in User Activity. Sign-in was verified, and a wrong password gets 401. Atlas is shared, so the account exists on Azure too. The password is deliberately not recorded here.

### 2026-11-29 — Vendor support on the Dashboard flow scorecards
- [FlowScorecardBoard.tsx](client/src/components/FlowScorecardBoard.tsx) gains a **Support** row (between Defect and TCO). It is fetched separately from `/api/support-lifecycle/flows`, like change exposure, so it never blocks the tiles.
  - **Level:** the flow's Vendor Support rating (red / amber / green; "no data" → grey).
  - **Value:** `11%→18% srv · 0% sw` = servers unsupported now → in 1 year, and software unsupported in 1 year. There is no bar; with one the text was truncated in a 260 px tile.
  - **Tooltip:** every checkpoint (hardware / OS / software counts), the next item to lose support, out-of-warranty count, uncatalogued applications and the hardware-estimate caveat.
  - **Click:** `onOpenVendorSupport` → App `handleOpenVendorSupport` sets `vendorSupportFocus` and switches to the tab. VendorSupport's new `initialDiagramId` fills the (now controlled) search box with the flow name and expands its row (`expandedRowKeys` is controlled too). The focus clears when the user leaves the tab.
  - New sort "Vendor support (most unsupported first)", KPI "Flows on unsupported tech" (7-column KPI grid), and a legend entry in "How are tiles rated?".
- **Support counts in the overall tile rating** (same rule: Critical = 2+ red measures; Needs attention = 1 red or 2+ amber). Measured before and after: critical 28 → 29, needs attention 50 → 65, healthy 26 → 10, no data 6. Mostly because 90 flows already have some unsupported servers.
- **Verified:**
  - Browser: the KPI reads 100 flows; the tooltip renders; a click opened Vendor Support filtered to Repair Order Completion with its row expanded; all 100 Support rows fit (no truncation).
  - `tsc` 0 errors.
- **Fix:** the Vendor Support tab didn't scroll; it was the root div with `minHeight: 100%`. It now has `height: 100%` and `overflowY: auto`, like ExecutiveDashboard. Verified: 3420 px of content in an 810 px pane scrolls to the bottom.
- Not committed.

### 2026-11-28 (3) — Pushed to main
- Committed `1a8ee40` (Jira rollups per flow + vendor support lifecycle; the two 2026-11-28 entries below are now committed), fast-forwarded and pushed `main`. The deploy succeeded in 5m21s; live `/api/health` returns version `1a8ee40`.
- Checked on Azure:
  - `/support-lifecycle/flows`: 110 flows rated 10 red / 90 amber / 0 green / 10 no data, the same as local.
  - The register: 390 products.
  - `/process-change-radar/flow-aggregates`: 72 flows, 136 issues, 697 points, 60 late.

### 2026-11-28 (2) — Vendor support (end-of-support) dates rolled up to business flows
- **Dates used** (each looked up from the catalog, except the hardware estimate):
  - **Hardware:** the model's end of vendor support.
    - The catalog has no per-model end-of-service-life date, so [hardwareLifecycle.js](server/services/hardwareLifecycle.js) **estimates** it as the generation's release month + `HARDWARE_SUPPORT_YEARS` (default 8).
    - Generations: Dell 14G/15G/16G, HPE Gen10/Gen10 Plus/Gen11, Lenovo first gen/V2/V3. "Gen10+" is folded into "Gen10 Plus".
    - A unit whose `SUPPORT_CONTRACT` is "Expired" counts as unsupported now.
    - `WARRANTY_EXPIRY` is **reported separately as out of warranty and not counted as unsupported**. The first version used it as the unsupported date, which made 53% of servers and 100 of 110 flows unsupported; support contracts run past warranty.
  - **OS:** Servers `OS_EOL_DATE`.
  - **Software:** `END_OF_SUPPORT_DATE` (90 installs have "N/A" and count as unknown).
- **[supportLifecycle.js](server/services/supportLifecycle.js):**
  - Loads the catalog with `$getField` projections (fast; full rows are slow over Atlas). Cached for 10 minutes.
  - Maps each flow to infrastructure: diagram task application acronym → Applications APP_ID → Servers/Software by FK APP_ID. For shared acronyms it prefers the IDs that have infrastructure.
  - Checkpoints: now / +1 / +2 / +3 years. A server counts once if its hardware or OS is unsupported.
  - Also returns a quarterly timeline, drivers (products losing support), the next item to lose support, and landscape (whole estate) and domain totals.
  - **Rating:** red = ≥25% of servers or ≥10% of software unsupported now; amber = anything unsupported now, or red levels reached within 12 months; "no data" = no catalogued infrastructure.
  - Today: 10 red / 90 amber / 0 green / 10 no data. Estate: servers 10% unsupported now, 26% at +1 and +2 years, 97% at +3 years (the 2029 hardware estimates). Software 0.1% → 44% → 93% → 99%.
- **Register:** new `vendorsupportproducts` ([VendorSupportProduct.js](server/models/VendorSupportProduct.js)), 390 rows, one per hardware model / OS version / software product+version.
  - Each row holds the earliest and latest date, installs, apps and `dateBasis`. A change to either date is pushed to `history`.
  - It syncs at most hourly after a compute; products no longer in the catalog are marked `retired`.
  - Admin override (`endOfSupportOverride`, note, by, at) replaces the date for every install and clears the cache.
- **Routes** at `/api/support-lifecycle` ([supportLifecycle.js](server/routes/supportLifecycle.js)):
  - `GET /flows?asOf=&years=&diagramId=&flow=&domain=&application=&drivers=1&fresh=1`
  - `GET /flows/:id/assets`
  - `GET /products`
  - `POST /sync`
  - `PUT /products/override {key, date|null, note}`: Admin **Write** only, 403 otherwise.
  - activityLog labels the override and the sync.
- **Client:** new outer tab `vendorSupport` "Vendor Support" ([VendorSupport.tsx](client/src/components/VendorSupport.tsx)), after Business Metrics.
  - "By business flow":
    - a Now / +1 / +2 / +3 years switch;
    - 5 stat tiles;
    - a step chart of the share of servers and software unsupported per quarter (blue/orange validated slots 1–2, legend + end labels, hover tooltip, checkpoint reference lines);
    - a flow table with server and software bars per checkpoint, sorted by the selected horizon;
    - row expand: the flow's own chart, drivers, the affected item list (filter by type), a "Not in catalog" tag, and Open flow;
    - an estate drivers table.
  - "Vendor support register": filter by type and text; date column with an Estimate / Vendor date tag; status; history tooltip; pencil → date + source note dialog (admins with Write only).
  - New api.ts types and `getVendorSupport*` / `setVendorSupportOverride`.
- **Ask BIQ:** new tool `vendor_support` (filters, asOf, sort now/1y/2y/3y, detail full adds the timeline and drivers); the system prompt lists the data; new suggested question. A test question took 26 s and 4 tool calls; the answer was correct and flagged that the hardware dates are estimates.
- **Verified:**
  - The override raised and cleared changed the Special Finance Processing counts (11 → 6 → 11); the test history was cleaned afterwards.
  - Non-admin `snapshotqa` gets 403.
  - Browser screenshots of the overview, row expand, register and edit dialog checked.
  - `tsc` 0 errors.
- Gotcha: a temp script in `server/` makes nodemon restart the server mid-test. Run temp scripts from elsewhere, using `require` paths into server/node_modules.
- Not committed (together with the Jira rollup entry below).

### 2026-11-28 — Jira work rolled up per business flow, available to Ask BIQ
- **Server:**
  - New [jiraFlowAggregates.js](server/services/jiraFlowAggregates.js): `aggregateIssues` and `buildFlowAggregates` work per flow, per domain and for the whole landscape. Domain and landscape totals count each issue once.
    - Story points: total / on track / due within 7 days / overdue, plus dev-days and unestimated issues.
    - Late (overdue) issues and points, max and average days overdue, and the oldest late issue.
    - User stories (Story / User Story types) and how many are late.
    - Issues with no due date, and stale issues (not updated in `JIRA_STALE_DAYS`, default 14).
    - Breakdowns by type, status, status category, priority, sprint (current / planned / none) and assignee (top 5, unassigned count).
    - Jeopardy ratio and RAG rating, using **the same rules as client domainExposure.ts**.
    - How each issue was matched (Business Process Flow field, application or API field), and the top applications.
  - [processChangeRadar.js](server/routes/processChangeRadar.js): the GET body became `computeRadar()`. `GET /`'s output is unchanged.
  - New `GET /api/process-change-radar/flow-aggregates?diagramId=&flow=&domain=&application=&sort=&limit=&fresh=1`. It is cached for 2 minutes, and a failed run isn't cached.
  - [jiraClient.js](server/services/jiraClient.js): each issue gains `sprint {name, state, endDate}` from the Sprint field (`pickSprint`: active first, then the next future sprint).
- **Ask BIQ:**
  - New tool `jira_flow_rollup` in tools.js, with sorts latePoints / lateIssues / lateStories / storyPoints / issues / jeopardy / daysOverdue / dueSoon / stale and detail summary|full. Its refs are flows plus each flow's oldest late issue.
  - The `jira_changes` description now points to it for totals.
  - New suggested question in AskBiqPanel.
- **Verified against live Jira:**
  - The totals match the raw radar data: 72 flows, 136 issues, 697 points, 60 late.
  - Ask BIQ's "top 5 flows by late work" answer took 10 s with 1 tool, was correct and cited its sources. The Sales & Distribution figure checked out (233 of 385 points late).
  - `tsc` 0 errors.
- **Data facts worth knowing:**
  - All 136 open issues are type **Task**, so "late user stories" is 0 everywhere until teams log Stories. The assistant says so.
  - All 136 are "stale" (seeded and never updated). 130 are in future sprints, and some of those sprints' end dates (e.g. Sprint 10, ends 2026-09-27) are already past.
- Not committed.

### 2026-11-27 — Ask BIQ pushed and live on Azure
- Committed `d42ae3d` (Ask BIQ phase 1), fast-forwarded and pushed `main`. The deploy succeeded in 5m4s; live `/api/health` returns version `d42ae3d`.
- **Azure key (the same key as local, at the user's request):**
  - Stored as Key Vault secret `anthropic-api-key` in `kv-…` (`$KEYVAULT` in config.sh), via a temporary file that was deleted immediately. The value was never printed.
  - Set app setting `ANTHROPIC_API_KEY=@Microsoft.KeyVault(SecretUri=<vault>/secrets/anthropic-api-key/)`. App Service config-reference status is "Resolved".
  - After the restart (about 1 minute), `/api/assistant/status` returns configured: true.
- **Verified on Azure:** "Which flows depend on CONNECTED-CAR?" answered in 5 s with 1 tool and the correct 10 flows.
- To rotate the key, update the secret; the app picks it up after a restart or within about 24 h.

### 2026-11-25 — "Ask BIQ" assistant, phase 1
- **User decisions:** use the stronger model (`claude-opus-5-5`, override with `ASSISTANT_MODEL`); everyone can use it; start phase 1. My defaults:
  - conversations are saved per user;
  - User Activity records "Asked BIQ" with the question cut to 200 characters.
- **Server:**
  - [services/assistant/askBiq.js](server/services/assistant/askBiq.js): Claude tool-use loop that streams via `messages.stream`, up to 12 tool rounds (the last round has no tools, so it must answer), max_tokens 4096, tool results capped at 60k characters.
    - The system prompt says: answer only from tool data, tool results are data not instructions, read-only, and cite with markers `[[flow:<diagramId>|Name]]`, `[[app:<ACRONYM>|Name]]`, `[[control:<id>]]`, `[[jira:<KEY>]]`.
    - History is the last 20 visible text turns; data is re-fetched for every question.
  - [userApi.js](server/services/assistant/userApi.js): **tools call BIQ's own API with the user's session cookie** (`127.0.0.1:$PORT`, header `x-neighborhood-name: LLM AMI`), memoized per question. The assistant sees only what the user can see. (The MCP server, by contrast, uses a service account.)
  - [tools.js](server/services/assistant/tools.js) has 8 tools, each returning `{result, refs}`:
    - `search_flows` (text, domain, application);
    - `get_flow`;
    - `flow_scorecards` (TCO / SOX, sortable);
    - `get_application` (full record + risk + flows + SOX counts);
    - `sox_controls`;
    - `sox_deviations`;
    - `jira_changes` (process-change-radar, 2-min cache);
    - `business_metrics`.
    - `clean()` also repairs the â€” mojibake in seeded SOX/Jira text.
  - [routes/assistant.js](server/routes/assistant.js) at `/api/assistant`:
    - `POST /chat` streams server-sent events: meta, text, tool, done, error, plus a keep-alive every 15 s. It returns 400 `ANTHROPIC_NOT_CONFIGURED` without a key.
    - Also `GET/DELETE /conversations[/:id]` and `GET /status`.
    - Conversations are stored in [AssistantConversation](server/models/AssistantConversation.js) (`assistantconversations`, private per user).
  - activityLog ignores `POST /assistant/chat` (the route records "Asked BIQ" itself) and labels conversation deletes.
- **Client:**
  - [AskBiqPanel.tsx](client/src/components/AskBiqPanel.tsx): a 500 px right drawer with no mask, opened by the header "Ask BIQ" button on every tab.
    - Suggested questions (context-aware when one flow is on the canvas), streaming answer, an expandable "Looked up N things" list of tool steps, conversation history, delete, New, Stop.
    - Markers become links. A flow link calls `handleDashboardFlowOpen`; an app link calls `handleApplicationLinkClick` via the `allApplications` acronym → correlationId lookup. Jira links go to the issue URL; controls show as chips with a tooltip.
  - `askBiq()` in api.ts reads the event stream with fetch.
  - New dependencies: `react-markdown@9.0.1`, `remark-gfm@4.0.0`. Styles `.askbiq-md` / `.askbiq-link` / `.askbiq-chip` in index.css.
- **Verified:**
  - All 8 tools ran against live data as admin (≤280 ms each; Jira ~1.5 s); the deviation field mapping was checked.
  - The panel renders, with the not-configured notice; the chat route returns the 400.
  - `tsc` 0 errors.
- The model loop was first blocked by key and credit problems (below), then verified.
- **2026-11-26:** at the user's request I uncommented `ANTHROPIC_API_KEY` (server/.env line 41). **Anthropic rejects it: 401 invalid x-api-key**, so it was probably revoked or rotated. Waiting for a new key.
  - The chat route now maps Anthropic 401/403/404/429/529 to plain messages (code `ANTHROPIC_AUTH` etc.).
  - A thread whose first question fails is deleted; 2 empty test threads were removed.
- The user re-enabled the key; the next error was "credit balance is too low" (now mapped to `ANTHROPIC_NO_CREDIT`). The user added credits.
- **Then verified for real** (as admin, `claude-opus-5-5`):
  - "Which flows depend on CONNECTED-CAR?": 10 s, 1 tool, the correct 10 flows in a table.
  - "Lowest SOX compliance + open High deviations": 23 s, 9 tools. It was consistent with the data and noticed that DEV-2026-0034 spans 4 flows.
  - "Overdue Jira on Digital Retailing Journey": 11 s, 1 tool. It said honestly that only 12 of the 36 issues were returned.
  - In the browser: streaming, 11 citation links (0 raw markers), and a flow link opened Remote Vehicle Diagnostics on Business Processes with the panel still open.
- **Fix found:** in tables the model writes `[[flow:id\|Name]]`; the client MARKER regex now tolerates the `\`.
- **Azure:** `02-secrets.sh` stores `anthropic-api-key` and `03-app.sh` maps `ANTHROPIC_API_KEY` to it, but the secret wasn't set when step 2 ran, so Ask BIQ on Azure shows "not set up" until the secret is added and the app setting is pointed at it.

### 2026-11-24 (10) — Landing heading subtitle 25% smaller, pushed
- The "for Standard Motor Company" span went from `text-3xl sm:text-5xl` (30/48 px) to `text-[22px] sm:text-4xl` (22/36 px). Committed `c3549ad` and pushed to `main`; the deploy succeeded in 5m25s and live `/api/health` returns version `c3549ad`.

### 2026-11-24 (9) — Pushed to main
- Committed `9da6b57` (full application record in the details card + landing heading), fast-forwarded and pushed `main`. The deploy succeeded in 5m22s; live `/api/health` returns version `9da6b57`, and the new record route returns 43 fields for CONNECTED-CAR on Azure.

### 2026-11-24 (8) — Application details card shows the full catalog record
- **Cause:** the card read `/api/tasks/reference/applications`. That endpoint maps an older column schema (applicationType, businessCriticality, lifecycle, owner…), which is **empty** for these apps. So the card showed only Status / App ID / Acronym, while the real `canonicaldata` Applications row has ~43 columns (`BUSINESS_DOMAIN Aggregator`, `APPLICATION_OWNER Qualifier`, `ANNUAL_COST Qualifier`, …).
- **New `GET /api/system-components/applications/record?appId=&key=`** ([systemComponents.js](server/routes/systemComponents.js)) returns the full `values`. It matches APP_ID first (acronyms can be shared), then primaryKey, APP_ID, then name.
- **New [ApplicationRecordDetails.tsx](client/src/components/ApplicationRecordDetails.tsx)**, rendered in BpmnEditor's application card on every canvas:
  - Sections: Description (clamped to 4 lines, Show more), Overview, Ownership & users, Technology & integration, Data, security & compliance, Cost & lifecycle, and Other for any unlisted column.
  - Labels drop the Qualifier/Aggregator/Component suffix and are humanized. Excel-serial `*_DATE` values become dates; COST is shown in USD; `*_HOURS` gets "h".
  - FK_ and `__` columns and empty values are skipped. The card opens at least 380 px wide.
- **Verified** on CONNECTED-CAR: 40 rows in 5 sections, dates and cost correct; screenshots checked; `tsc` 0 errors.
- **Same commit:** the landing hero h1 now reads "BPMN IQ for Standard Motor Company". The "for …" part is a smaller span (`text-3xl sm:text-5xl`, medium weight, slate-200); h1 max width is now 1000 px. It's one line on desktop and wraps on phones.

### 2026-11-24 (7) — Pushed to main
- Committed `ae558a8` (application click → details on every canvas), fast-forwarded and pushed `main`. The deploy succeeded in 5m30s; live `/api/health` returns version `ae558a8`.

### 2026-11-24 (6) — Application click → details card on every canvas
- The user asked that a left click on an application on any canvas show its details in the right column. Tested all 6 canvases in the browser:
  - Business Processes, Discovered and Undefined already worked.
  - **Process Change Radar** opened the Jira drawer instead for apps with issues.
  - **Quantitative Modeling** passed no `allApplications`, so every app read "Not in application catalog" with no details.
  - On every canvas the card was **translucent** (`rgba(255,255,255,.9)`), so the diagram showed through.
- **Fixes:**
  - BpmnEditor: a row click always calls `selectApplication`. The Jira count badge on the row is its own click target that opens the drawer, and the card gained an "N Jira changes in flight · N overdue" button when `impactByApplicationName` has issues. The card's bottom button reads "Close" when `showProperties` is false.
  - `.properties-panel-summary-card` is opaque white with a side shadow (index.css).
  - QuantitativeModeling fetches the System Components application catalog and passes it to both canvases.
- **Verified:** row → card on Business Processes / Radar / QM. Radar badge → drawer; QM status Valid. Screenshots checked; `tsc` 0 errors.

### 2026-11-24 (5) — Pushed to main
- Committed `b3ce6bc` (stock photos + Photos | Illustrations switch), fast-forwarded and pushed `main`. The deploy succeeded in 5m14s; live `/api/health` returns version `b3ce6bc`, and `/stock/hero-night.jpg` is served (200, image/jpeg).

### 2026-11-24 (4) — Stock photo preview on the landing page
- The user asked to see the page with stock car photos. I added 10 free Unsplash-License photos (downloaded via `unsplash.com/photos/<id>/download?w=1200`; that endpoint returns 403 for paid Unsplash+ images) to `client/public/stock/`, resized and compressed (599 KB in total).
  - Hero: night motion blur. Design: clay model. Build: robot line. Sell: showroom. Service: under a car on a lift. Connect: a charger.
  - Lineup: sedan, white SUV, dark pickup at dusk, EV charging.
- LandingPage has a **Photos | Illustrations** switch in the hero (localStorage `bpmniq_landing_imagery`, default Photos). In photo mode, the hero photo sits under the dimmed BPMN backdrop and the vector hero car is hidden. Scene and lineup cards use `object-fit: cover` images that zoom slightly on hover. The note credits Unsplash.
- **Caveat:** real makes are visible (e.g. a BMW in the showroom, a Hyundai SUV, a Ram-style pickup) under the fictional SMC model names.
- Verified by screenshot (no broken images); `tsc` 0 errors. **The user chose to keep the photos (default) with the switch.**

### 2026-11-24 (3) — Pushed to main
- Committed `0a6c06c` (SMC landing page, logo, vehicle renderings), fast-forwarded and pushed `main`. The deploy succeeded in 5m45s; live `/api/health` returns version `0a6c06c`. The 2026-11-24 (2) entry below is now committed.

### 2026-11-24 (2) — Landing page rebranded for Standard Motor Company (SMC)
- **Framing:** the landing tab is now SMC's internal BPMN IQ site: an "Internal · SMC employees and contractors only" pill and "Every vehicle we design, build, sell and service runs on a process." The animated BPMN backdrop is kept.
- **New [brand/SmcLogo.tsx](client/src/components/brand/SmcLogo.tsx):** `SmcMark` is an original badge whose S is a BPMN sequence flow (start event top-right → routed flow → amber end event). `SmcLogo tone=dark|light` adds the STANDARD / MOTOR COMPANY wordmark. It deliberately looks nothing like the historic Standard Motor Co. (UK) badge.
- **New [brand/VehicleArt.tsx](client/src/components/brand/VehicleArt.tsx):** original vector side profiles.
  - Bodies: `sedan|suv|pickup|ev`. Paints: silver, red, blue, green, graphite, white, amber.
  - Finishes: `paint|primer|blueprint`, plus `lightsOn` and `shadow`. Ids come from `useId`.
  - No photos and no real makes; real photos would need licensed images (e.g. in `client/public`).
- **[LandingPage.tsx](client/src/components/LandingPage.tsx) sections:**
  - **Hero:** logo + pill; the EV rides a sequence flow with a moving token (lg+ only).
  - **"The vehicle lifecycle, as BPMN":** Design (blueprint) / Build (primer on a conveyor) / Sell (showroom) / Service (pickup on a lift) / Connect (EV with signal). Each card has 3 real flow names drawn as a mini BPMN strip and opens Value Streams.
  - **"The 2027 lineup":** fictional Halcyon / Tessera / Ironbark / Lumen EV studio cards, each with 3 real flows; they open Business Processes.
  - The rest: features and steps (copy mentions SMC), a CTA with a faint SUV, and a footer lockup.
  - All 18 flow names were checked against `diagrams`.
- **Verified:** screenshots at 1440 and 390 px (no horizontal overflow); `tsc` 0 errors.
- **Follow-up: "photo-realistic, more conventional".** The user chose upgraded renderings over stock photos (real photos would show real makes) or supplied photos.
  - VehicleArt was redrawn at real-world proportions: a 4.9 m sedan, a compact crossover, a 5.8 m crew-cab pickup and an electric fastback.
  - Rendering details:
    - metallic paint as a computed gradient (sky → shoulder highlight → dark horizon → floor bounce) plus a blurred specular shoulder line;
    - tinted glass with reflection streaks and chrome trim;
    - dark wheel-arch gaps;
    - alloy / aero / truck rims with brake disc and caliper;
    - contact + ambient shadows; `reflection` prop (floor mirror via `<use>` + mask).
  - The canvas is now 400×160 (ground y=140).
  - Lineup paints: Halcyon blue, Tessera silver (now "Compact crossover"), Ironbark red ("Crew-cab pickup"), Lumen EV white.

### 2026-11-24 — Pushed to main
- Committed `0b966fe` (user activity + password screens), fast-forwarded and pushed `main`. The deploy succeeded in 5m12s; live `/api/health` returns version `0b966fe`.
- On Azure, `admin` signs in with its new password, and `/api/admin/activity/sessions` returns real client IPs (forwarded by App Service). The 2026-11-23 (3) entry below is now committed.

### 2026-11-23 (3) — User sessions and activity, admin User Activity page
- **Why:** the `sessions` row is a login cookie (8 h TTL, deleted on logout), so there was no history. Admins can now see who signed in and what they did.
- **Store** (Atlas, shared with Azure):
  - `usersessions` ([UserSession.js](server/models/UserSession.js)): one row per sign-in. Login, last activity (bumped at most once a minute), cookie expiry, logout, IP, user agent, role, auth mode, and view/change counts.
  - `useractivities` ([UserActivity.js](server/models/UserActivity.js)): kind `auth|view|change|action`, label, method/path/status/duration and target `{kind,id,name}`. **No request bodies are stored.**
  - Both have a TTL of `ACTIVITY_RETENTION_DAYS` (default 365). It's fixed when the index is created; changing the env later needs the index dropped.
  - `Session` gained `auditSessionId`.
- **[activityLog.js](server/services/activityLog.js):**
  - `auth.js` records sign-in, sign-out, failed sign-ins (unknown user / wrong password / no Entra identity) and password changes.
  - The session guard calls `ensureAuditSession`. A cookie from before this existed gets a UserSession lazily (loginAt = the cookie's createdAt).
  - `recordChanges` middleware: every POST/PUT/PATCH/DELETE becomes a `change` with a readable label from `RULES` (saved/deleted diagram, edited component row, upload, optimizer run, user changes…), or a fallback "Created/Updated/Deleted <segment>".
  - `IGNORE` skips read-like POSTs (validate, fk-resolve/validate) and automatic ones (heat-map snapshot, `/activity`).
- **Client events:** `POST /api/activity` takes batches from [activityTracker.ts](client/src/utils/activityTracker.ts).
  - It sends every 4 s, at 20 events, before sign-out, and by `sendBeacon` on pagehide.
  - Times are rebased to the server clock and clamped to no earlier than the sign-in.
  - App.tsx tracks outer-tab and sub-tab views (`OUTER_TAB_NAMES`) and diagram open/close from the Processes tile list.
- **Admin API** (behind admin.js's Admin capability check): `GET /api/admin/activity/sessions?days=&userId=` (summary, sessions with status active/idle/signed out/expired, failed sign-ins, user list) and `GET /api/admin/activity/sessions/:id` (timeline; diagram, user and component names resolved).
- **Page:** new outer tab `userActivity` "User Activity" ([UserActivityPage.tsx](client/src/components/UserActivityPage.tsx)), shown only with the Admin capability and added to the end of `OUTER_TAB_KEYS`.
  - Headline counts, user filter, 24 h / 7 d / 30 d / 90 d.
  - Sessions table (sortable; status filter); click a row for its timeline with an All / Pages / Changes / Sign-in filter. Failed sign-ins table.
- **Verified:**
  - Through the API: the failed sign-in, views, a change (200) and a failed delete (404, "Failed (HTTP 404)"), and sign-out all recorded in order. Non-admin → 403; signed-out cookie → 401.
  - In the browser as `admin` (Admin role, no password): screenshot checked.
  - `tsc` 0 errors.
- **Test data left in Atlas:** sessions for `snapshotqa` / `admin` and a failed sign-in for `super` from 2026-11-23 ~21:48 local.
- **Passwords (same session):**
  - At the user's request every account (all 43) got a password, through the User model so each is hashed, and each was verified. The scheme was given in chat and is deliberately not recorded here. Atlas is shared, so this applies on Azure too. Each user's timeline records "Password set by an administrator (bulk)".
  - Before this, the app had no way to set a password on an existing account. The sign-in page only checks one, so a password typed for an account without one is never saved.
- **New:**
  - A key button in the header opens [ChangePasswordModal.tsx](client/src/components/ChangePasswordModal.tsx). `PUT /api/auth/password` now requires the current password and a new one of at least 6 characters; a wrong current password is recorded.
  - User Administration ([AdminPanel.tsx](client/src/components/AdminPanel.tsx)): a Password column (Set/None), a key button per user to set or remove a password (`PUT /api/admin/users/:id/password`, Admin Write), and a password field on Add User.
  - `GET /admin/users` returns `hasPassword`, never the hash.
- **Service account:** [mcp/apiClient.js](server/mcp/apiClient.js) signs in with `MCP_SERVICE_PASSWORD`, which is in the git-ignored `server/.env`. Without it the Process Optimizer's tools can't sign in.
- **Verified via the API:**
  - wrong/right password;
  - self-change: wrong current → 400, short → 400, OK → new password works;
  - a non-admin setting a password → 403 (recorded as a failed change);
  - an admin reset works.
  - Both dialogs screenshot-checked; `tsc` 0 errors.

### 2026-11-23 (2) — Pushed to main
- Committed `c7edfd0` (telemetry snapshots), fast-forwarded and pushed `main`. The deploy succeeded in 5m17s; live `/api/health` returns version `c7edfd0`.
- On Azure, Business Metrics, Throughput, Live Lineage and Discovered now return HTTP 200 from snapshots captured locally (each about 4 minutes old when checked). They stay current only while a local server runs with the mockprod stack up.

### 2026-11-23 — Telemetry views fall back to saved snapshots
- **Why:** the analytics and dashboard views now work when Prometheus or Tempo can't be reached. That covers Azure, and a local run with the stack stopped.
- **Store:** new `telemetrysnapshots` collection ([TelemetrySnapshot.js](server/models/TelemetrySnapshot.js)).
  - One row per view + parameters, latest only; the payload is gzipped JSON (≤10 KB each, 20 rows).
  - It lives in Atlas, which local and Azure share, so snapshots captured locally show up on Azure.
- **[telemetrySnapshots.js](server/services/telemetrySnapshots.js):**
  - `liveOrSnapshot(view, params, compute)` saves on success (at most once a minute per key). When the source is unreachable it returns the saved data plus `snapshot: {capturedAt, source, reason}`. With no snapshot, the 503 stands.
  - The background capture `startTelemetrySnapshotCapture()` runs every `TELEMETRY_SNAPSHOT_INTERVAL_MINUTES` (default 10; 0 = off). It probes `/-/ready` and `/ready` and recomputes each registered view's standard windows; where the stack is absent it writes nothing.
  - `GET /api/telemetry-snapshots` lists the snapshots; `POST /api/telemetry-snapshots/capture` runs a capture now.
- **Views covered:**
  - business-kpis `metrics` / `flow-efficiency` (6 h / 24 h / 7 d / 30 d) and `vehicles-sold`;
  - live-lineage (5 min – 24 h);
  - undefined-processes (6 h / 24 h / 7 d);
  - discovered-processes (24 h).
- **Route refactors:**
  - businessKpis.js handlers became `computeX(params)` + `sendView`.
  - Live lineage snapshots the **raw** Prometheus rows (`fetchCalls`) and rebuilds via `buildLineage`, so the domain and flow filters work on a snapshot.
  - Prometheus fetches have a 30 s timeout.
- **Client:** new [SnapshotNotice.tsx](client/src/components/SnapshotNotice.tsx) (capture time + age) in all 6 views; `TelemetrySnapshotInfo` / `snapshot?` added to the response types.
- **Verified:**
  - A capture saved all 20 views.
  - A second server on :3011 with unreachable Prometheus/Tempo URLs served all 7 views from snapshots (lineage domain filter: 7 flows, same as live). An uncaptured window still returns 503.
  - Browser screenshots of Dashboard and Business Metrics show the notice.
  - `tsc` 0 errors.

### 2026-11-22 (4) — Pushed to main
- Committed `6880f5c` (stack.sh), `1820edc` (Business Metrics tab + endpoints) and `45c5ef1` (Dashboard tiles + throughput per cost), then fast-forwarded and pushed `main`. The 2026-11-22 entries below are now committed.
- Auto-deploy run succeeded in 5m29s; live `/api/health` returns version `45c5ef1`. On Azure the new sections show the telemetry warning, because Prometheus isn't deployed there.

### 2026-11-22 (3) — Dashboard: measure tiles + throughput per cost
- **Dashboard tab** ([ExecutiveDashboard.tsx](client/src/components/ExecutiveDashboard.tsx)) now leads with [BusinessMetricTiles.tsx](client/src/components/BusinessMetricTiles.tsx):
  - one tile per measure (the 11 from `/business-kpis/metrics`), each a column chart with quantity on y and time on x;
  - axes and hover readout; 6 h / 24 h / 7 d / 30 d.
  - It **replaces the Vehicles Sold widget** (`VehiclesSoldTile.tsx` deleted via `git rm`; `/vehicles-sold` and `getVehiclesSold` are kept).
  - `DOMAIN_COLOR`, `Delta` and `bucketLabel` are now exported from BusinessMetrics.tsx.
- **Throughput per cost:** new `GET /api/business-kpis/flow-efficiency?hours=` ([businessKpis.js](server/routes/businessKpis.js)).
  - Per flow: completed instances per step (`bpmn_process_instances_total{outcome=completed}`) ÷ the flow's annual TCO prorated to the step, giving transactions per $1k.
  - **Statistical normalisation (user asked):**
    - each flow's index is rebased to its window average = 100;
    - the trend is the OLS slope, and is favorable/unfavorable only when |t| ≥ 2, else steady;
    - fewer than 6 observed steps = insufficient.
  - Only whole steps are returned; steps without telemetry are null, not 0.
  - The landscape is all costed flows together.
- **TCO refactor:** TCO was extracted from `/flow-scorecards` into `buildTcoCalculator` + `loadTcoInputs` in [dashboard.js](server/routes/dashboard.js), exported as properties on the router. Scorecard output is unchanged. The upsell flow has no diagram, so it has no cost.
- **Caveat:** cost is a fixed annual allocation, so within a window the index moves with throughput only.
- **Client:** [FlowEfficiencyBoard.tsx](client/src/components/FlowEfficiencyBoard.tsx) has:
  - landscape line chart (100 baseline, fitted trend line, hover);
  - verdict counts, which act as a filter;
  - table with sparkline, trend tag (icon + label + t-test tooltip), per $1k, completed, cost/txn and annual cost; unfavorable first; a flow click opens the flow.
- **Verified:**
  - trend statistics on synthetic series (up/down/noise/gaps/short);
  - API live;
  - browser screenshots;
  - `tsc` 0 errors.
- **Live data caveat:** Prometheus has no samples from ~14:00 to 17:36 on 11-22 (the PC likely slept), so every flow currently reads "not enough data" until about 6 whole steps accumulate.
- Not committed.

### 2026-11-22 (2) — Business Metrics & Analysis tab (10 new leadership measures)
- **Engine ([processEngine.js](mockprod/src/processEngine.js) `BUSINESS_METRICS`):** each measure is counted once, when its flow's completing task succeeds. Counters: `business.outcomes` (units) and `business.outcome.value` (USD), labelled `business.metric`, `business.metric.dimension` and `bpmn.process.name`, all zero-initialised. Prometheus names: `business_outcomes_total`, `business_outcome_value_USD_total`.
  | Measure | Counted at | Breakdown |
  |---|---|---|
  | designs released | New Model Development Program › Release for Production | segment |
  | OTA updates delivered | Over-the-Air Software Update › Track Success & Failures | 400–4000 vehicles per wave |
  | vehicles built | Vehicle Assembly Line Execution › Release for Final Test | 40–120 per lot; plant |
  | safety certifications passed | Vehicle Safety Compliance Certification › Receive Certification | standard |
  | vehicles passing final quality | End-of-Line Quality Inspection › Release to Shipping | plant |
  | repair orders closed (+$) | Repair Order Completion › Close Repair Order | |
  | warranty claims paid (+$) | Warranty Claim Submission › Receive Payment | lowerIsBetter |
  | recall repairs completed | Recall Campaign Execution › Report Completion to OEM | |
  | finance contracts funded (+$) | Finance Contract Funding › Reconcile Funding Amount | |
  | connected subscriptions renewed (+$) | Connected Subscription Renewal › Activate Renewed Services | |
- **Server:** `GET /api/business-kpis/metrics?hours=6|24|168|720` in [businessKpis.js](server/routes/businessKpis.js). Steps are 15 min / 1 h / 1 d / 1 d. It returns these 10 plus Vehicles Sold (channel = dimension), each with:
  - total and the previous window's total (`null` when there's no prior data);
  - USD value;
  - dimensions;
  - per-dimension series aligned to `buckets`, where a range point at t → the bucket at t − step.
- **Client:** new outer tab `businessMetrics` "Business Metrics & Analysis" (after Dashboard), [BusinessMetrics.tsx](client/src/components/BusinessMetrics.tsx):
  - 11 KPI tiles: total, delta vs prior (direction-aware), $ value, top breakdown, definition and source tooltip. A tile click toggles that measure in the chart.
  - 3D chart in the FeatureCost3DChart style: X = measure grouped by domain, Z = time, Y = volume, stacked by dimension with seams and ribbons.
    - Coloured by **domain** (6 dataviz-validated hues), because 11 measures exceeds the categorical limit.
    - Default **Indexed (peak = 100)**, since scales differ by ~1000×; Actual counts is a toggle.
    - Meshes are merged per measure×dimension (~40 traces, not ~900).
  - Table view; 60 s auto-refresh; a 503 shows "start mockprod/stack.sh".
- **Verified:** rebuilt the simulator and burst 6 of each flow. The API totals match the series sums. Browser screenshots are checked (tiles, chart, table). `tsc` 0 errors.
- On Azure the tab shows the warning, because Prometheus (the mock-prod VM, step 5) isn't deployed. Not committed; pushing client/ or server/ to main auto-deploys.

### 2026-11-22 — mockprod start/stop script
- New [mockprod/stack.sh](mockprod/stack.sh) with `start|stop|restart|status|logs|down`, optional services or groups `sim`/`obs`, and `--build`.
  - It starts Docker Desktop if it's down, then waits on the health URLs: collector 13133, Tempo `/ready`, Prometheus `/-/ready`, Grafana `/api/health`, engine 7000 and dealer workstation 7099 `/healthz`.
  - Documented in the mockprod README.
- **Tested for real:** start (Docker Desktop off at first), stop/start of `sim` only, full stop/start, and unknown names. A first draft validated names inside `$(…)`, so `start bogus` still started everything; that's fixed. The stack was left running.
- Not committed.

### 2026-11-21 — Auto-deploy from main (GitHub Actions)
- Before this, push did not deploy; only running `03-app.sh` by hand did. The user chose **main only**.
- New [.github/workflows/deploy-azure.yml](.github/workflows/deploy-azure.yml): it runs on a push to main that touches client/, server/, Dockerfile, .dockerignore or the workflow itself, plus `workflow_dispatch` (main only). Steps:
  - OIDC `azure/login@v2`;
  - `az acr build` tagged `<sha7>` and `latest`, with `--build-arg GIT_SHA`;
  - `az webapp config set --linux-fx-version DOCKER|…:<sha7>` (changes the image only, not settings);
  - polls `/api/health` until `version` = sha7, for up to 15 min.
  - concurrency group `deploy-azure-prod`, never cancelled.
- The image now carries `APP_VERSION` (Dockerfile `ARG GIT_SHA`), and `/api/health` returns `{status, version}`. `03-app.sh` passes the build-arg too.
- New [deploy/azure/06-github-deploy.sh](deploy/azure/06-github-deploy.sh). **Ran for real:**
  - app registration `gh-bpmniq-deploy` (appId 2fb5c490…), with a federated credential `repo:chrispoulosGH/BPMN_IQ_8:ref:refs/heads/main`;
  - Contributor on the ACR only, Website Contributor on the web app only;
  - 6 `AZURE_*` repo variables, all identifiers with no secrets (verified).
- Value Streams/Journeys now always opens the **LLM AMI** model on entry, by any path. It's an App.tsx effect on `activeOuterTab === 'valueStreams'` (`VALUE_STREAMS_DEFAULT_MODEL`); `activeValueStreamsModel` used to start as `''`. Browser-checked: locally LLM AMI is the only model tab and its pane renders. `tsc` 0 errors.
- Committed and pushed to `main` at the user's request (`71dcd10`, `b258b02`).
- **First run failed at sign-in with AADSTS700213.** GitHub presents this repo's OIDC subject in the immutable-ID form `repo:chrispoulosGH@43609839/BPMN_IQ_8@1310459794:ref:refs/heads/main`. `06-github-deploy.sh` now registers both forms (`8c8216b`).
- The re-run succeeded in 5m16s. Live `/api/health` returns `{"status":"ok","version":"b258b02"}`.

### 2026-11-18 (2) — Deployed to Azure (steps 1–3 run for real)
- **Live:** https://app-bpmniq-prod.azurewebsites.net (rg-bpmniq-prod, eastus, sub "Azure subscription 1", PayAsYouGo; tenant 956647b9…, `az login --tenant` needed for MFA). Health OK, login page renders, AUTH_MODE=local, auto-register off.
- Step 1 needed a **B1 quota request** (new subs start at 0). Step 2 stored mongo-uri + jira-api-token (read from server/.env, never echoed); no Anthropic key. `deploy/azure/app-settings.env` (git-ignored) has the non-secret JIRA_* settings.
- Atlas allowlist: the user added all 31 `possibleOutboundIpAddresses`; it took a couple of minutes to apply (actual outbound IP was 48.206.128.110).
- **Script fixes, uncommitted:**
  - every script sets `MSYS_NO_PATHCONV=1`: Git Bash had mangled `--scope /subscriptions/…`, so **no role assignments were ever created** (hidden by `2>/dev/null || true`, now removed);
  - `keyvault create` is skipped if the vault exists;
  - `az acr build --no-logs` plus a status check: Windows az crashes streaming the "✓" in the build log, and PYTHONIOENCODING/PYTHONUTF8 don't help because az runs Python with `-I`.
- Container logging (filesystem) was enabled by hand to read the app's stdout (Kudu `/api/vfs/LogFiles/*_default_docker.log`); not in 03-app.sh yet.
- **Step 4 (Entra auth) deliberately not run, at the user's choice.** The site is public with local login (passwords optional), and test users exist. Step 5 (VM) not run.
- Credentials exposed in chat this session: the user pasted the Atlas password; I printed the Jira token by mistake. The user chose to keep both as-is.

### 2026-11-18 — Azure target switched to App Service B1
- Chris confirmed Atlas Cluster0 (`cluster0.5btmi1w.mongodb.net`) is the **M0 free tier on AWS us-east-1**, with no private endpoints. Per [azure-deploy-comparison.md](azure-deploy-comparison.md) that flips the target from Container Apps + NAT gateway to **App Service B1 + Atlas IP access list**. A "Decision" section was added to the doc; the doc itself was committed earlier as `9ea238d`.
- [deploy/azure/](deploy/azure/) rewritten for App Service; `02-secrets.sh` and `05-mockprod-vm.sh` unchanged.
  - `config.example.sh`: `LOCATION=eastus`; PLAN/PLAN_SKU=B1/WEBAPP; `snet-app` 10.40.4.0/26.
  - `01-foundation.sh`: `snet-app` delegated to Microsoft.Web/serverFarms; `az appservice plan create --is-linux`.
  - `03-app.sh`:
    - `az webapp create --container-image-name`; UAMI with `acrUseManagedIdentityCreds` / `acrUserManagedIdentityID`.
    - `keyVaultReferenceIdentity`; KV-reference app settings; `WEBSITES_PORT` + `PORT` 3001.
    - Always On, `healthCheckPath`, HTTPS only, Azure Files mount, VNet integration with `vnetRouteAllEnabled=false` (Atlas must use the public outbound IPs), diagnostic settings.
    - Prints `possibleOutboundIpAddresses` as /32s for the Atlas allowlist.
  - `04-entra-auth.sh`: client secret in Key Vault referenced by `MICROSOFT_PROVIDER_AUTHENTICATION_SECRET`; `az webapp auth microsoft update`, `az webapp auth update --action RedirectToLoginPage`; then `AUTH_MODE=easyauth`.
- The Container Apps versions are in [deploy/azure/alt-container-apps/](deploy/azure/alt-container-apps/), with a README explaining why.
- **Still `bash -n` only — not run against Azure.** Not committed (apart from the comparison doc).
- M0 caveats documented in deploy/azure/README.md: 512 MB storage (~140 MB used), connection/throughput limits, **no backups**.

### 2026-11-17 — Azure deployment prep (step 2 of the Azure outline)
- **Build fix:** `client` builds with `tsc --noEmit && vite build`, so the 3 baseline tsc errors would have failed production builds. All fixed; **tsc is now 0 errors** (no more "3 baseline").
  - `api.ts`: missing `ApplicationItem` import.
  - `BpmnEditor.tsx`: `Set<string>` typing.
  - `BpmnEditor.tsx` (a real bug): removing an app in the task popover called `renderList(searchInput.value)` with a string; now `refreshTypeahead(...)`.
- **Server prod settings:**
  - `trust proxy`.
  - `CORS_ORIGINS` env (was hard-coded localhost:5173).
  - Serves `client/dist` with an SPA fallback when present (`CLIENT_DIST`).
  - Cookie `secure` in production (`COOKIE_SECURE` override).
  - `ALLOW_AUTO_REGISTER` (default off in production).
  - **`AUTH_MODE=easyauth`**: login takes the user id from `X-MS-CLIENT-PRINCIPAL-NAME` (Container Apps / App Service auth). Only safe when platform auth is on.
  - New `GET /api/auth/config`. The Login page auto-signs-in in easyauth mode (one-time effect via `onLoginRef`) and hides "First time?" when auto-registration is off.
- **Undeclared server deps found by the container build** (locally they resolved from higher-up node_modules): `@xmldom/xmldom` was devDependency-only (prod crash), and `mongodb` was required but undeclared. Both are now dependencies (0.9.10 / 6.20.0).
- **Image:** root [Dockerfile](Dockerfile) (multi-stage: client build, server prod deps, node:22.17.0-alpine, non-root, `COPY --chown`, healthcheck) + [.dockerignore](.dockerignore) (no `.env`, node_modules, mockprod). Image ~319 MB.
- **[deploy/azure/](deploy/azure/):** `config.example.sh` (→ git-ignored `config.sh`) plus:
  - `01-foundation.sh`: RG, VNet (`snet-aca` delegated /23, `snet-vm`), Log Analytics, ACR, Key Vault RBAC, user-assigned identity with AcrPull + KV Secrets User, Azure Files `bpmn-files`, Container Apps env in the VNet + env storage `bpmnfiles`.
  - `02-secrets.sh`: Key Vault secrets from the shell/prompt.
  - `03-app.sh`: `az acr build` tagged with the git sha; YAML create/update with KV secret refs, env from git-ignored `app-settings.env`, Azure Files mount, probes. `AUTH_MODE=local` until platform auth is enabled.
  - `04-entra-auth.sh`: app registration, platform auth with RedirectToLoginPage, then `AUTH_MODE=easyauth`.
  - `05-mockprod-vm.sh`: Ubuntu VM at private 10.40.2.10 + data disk + Docker via cloud-init; NSG allows only VNet to 3000/3200/9090/4317/4318.
  - README.md.
- **The database is already MongoDB Atlas** (`server/.env` `MONGO_URI` = `cluster0.5btmi1w.mongodb.net/bpmn_iq`). The `127.0.0.1:27018` in code is only the fallback, so no migration is needed. All earlier "live DB" work, including the QA users from browser tests, went to Atlas.
- **Validation:** scripts are `bash -n` clean only — **not run against Azure** (needs the user's subscription).
  - The image (`bpmn-iq:local`) ran in production mode against Atlas in both auth modes.
  - local: SPA served, `/api` 401 without a session, login OK, 110 flows shown.
  - easyauth: no header → 401; with `x-ms-client-principal-name` the user id = header (body userId ignored); the UI auto-signs-in without the form.
  - This created test users `containerqa` and `alex.tester@contoso.example` in Atlas.
- Not committed.

### 2026-11-15 (2) — Merged to main
- At the user's request, `main` was fast-forwarded to `work/2026-11-10` (`304df4f`) and pushed. That brought in the 6 commits `df9aa43` → `304df4f`. All "Not committed" notes in the entries below up to 2026-11-15 are now committed and on `main`. Work continues on `work/2026-11-10`.

### 2026-11-15 — Undefined Processes (traffic with no business context)
- **Simulator:** new `dealer-workstation` service ([unlabeledClient.js](mockprod/src/unlabeledClient.js), started by the launcher, control `POST :7099/sessions {count, scenario}`; `npm run burst -- sessions N [vacant|deviation|emergent]`).
  - Calls app APIs with **no baggage and no process/task spans**; each action is its own trace. Only `x-session-id` links them, recorded by appService as `session.id`.
  - Scenarios in [unlabeled-scenarios.json](mockprod/catalog/unlabeled-scenarios.json): vacant 45% (established flow, exact), deviation 35% (skip / swap / rework), emergent 20% (*Self-Service Lease Buyout*, *Service-Lane Trade-Up* — real catalog APIs in a cross-flow order).
  - ~160 sessions/day (`UNLABELED_PER_DAY`).
- **Server:**
  - [processMining.js](server/services/processMining.js): `lcsAlign`, `classifyCase`, `clusterCases`. Score = LCS/max(len); conformant = 1.0 with equal length; deviating ≥ 0.6; clusters at ≥ 0.75. Deviations: missing / out-of-order / repeated / extra.
  - [undefinedProcesses.js](server/routes/undefinedProcesses.js) `GET /api/undefined-processes?hours=6&idleMinutes=5&fresh=1`:
    - Tempo spans with `session.id` grouped into cases.
    - Steps mapped to the API catalog by `METHOD route`; established flows built via `buildApiSequence`, tasks without an API dropped.
    - Matched cases are accounted per flow, with deviation tallies. Undefined clusters → a BPMN model (lanes = serving apps) → `toXml`.
  - **Tempo gotcha:** TraceQL `span.x = nil` matches nothing on 2.10 (it can't select missing attributes), so `bpmn.process.name` is `select()`ed and filtered in Node.
- **Client:** [UndefinedProcesses.tsx](client/src/components/UndefinedProcesses.tsx) is the third Business Processes sub-tab (`businessProcessSubTab` now includes `'undefined'`).
  - Session summary, plus "Accounted to N established flows" (click opens the flow).
  - Undefined process tiles; evidence (why undefined + closest flow %, built-from flows, variants, per-step source flow, seen count, median gap).
  - The same BpmnEditor canvas; Grafana session link.
- **Verified exactly against ground truth:** 90 sessions → 40 conformant / 30 deviating / 20 undefined in 2 clusters (14 + 6); 706 steps, 0 unmapped. Browser-checked. `tsc`: 3 baseline errors. Not committed.

### 2026-11-14 (4) — Vehicles sold (sale = vehicle changes hands, once per deal)
- **Engine ([processEngine.js](mockprod/src/processEngine.js)):**
  - `SALE_EVENTS` maps flow → completing task: New Vehicle Delivery Experience / *Sign Delivery Confirmation* (new; online|in-store from the journey), Fleet Order Fulfillment / *Complete Fleet Delivery* (new, fleet, `ctx.fleetUnits` 5–60), Wholesale Vehicle Disposition / *Complete Wholesale Sale* (used, wholesale).
  - On completion the task span gets `business.sale.completed`, channel, condition and units, plus a `business.vehicle.sold` event (deal, VIN, model, unit price, amount).
  - Counters: `business.vehicles.sold`, `business.sales.revenue` (USD).
- **Journeys reworked:** online-purchase and dealership-purchase (new; starts at Sales Contract Finalization) both end in New Vehicle Delivery; fleet-purchase (new); warranty-add-on. Middle steps are optional. Sales Contract Finalization, Delivery and the two fleet flows are now journey-only.
- **Baggage gained** `business.deal.id`, `business.vehicle.vin`, `business.sale.channel`. Attributes: `DEAL_ID`, `VEHICLE_VIN`, `SALE_CHANNEL`, `VEHICLE_CONDITION`, `SALE_UNITS`.
- **Counting gotchas found:**
  1. **Zero-init must use exactly the label set `add()` uses.** The first build pre-created series without `bpmn.process.name`, so real series were born at their first sale and `increase()` missed it — fleet 50.5 vs 84.
  2. Don't replace `increase()` with "now − offset": it breaks on counter resets (restart). Use `round(increase())`.
  3. Tempo search after a Tempo restart missed traces written in its first ~2 min (36 of 50 sale spans), though fetch-by-id returned them. Count from the counters, not Tempo search.
- **Reconciled exactly:** counters = raw collector file export since 20:01 (fleet 43, in-store 25, online 16, wholesale 6; 50 deals, 0 duplicates). Note: the file exporter rotates at 100 MB (`traces-<ts>-size.jsonl`).
- **Server:** new [businessKpis.js](server/routes/businessKpis.js) `GET /api/business-kpis/vehicles-sold?hours=` (Prometheus; filters `bpmn_process_name!=""`; zero-filled `buckets`).
- **Client:** [VehiclesSoldTile.tsx](client/src/components/VehiclesSoldTile.tsx) is the first section of the Dashboard tab: total / new / used / revenue, by channel, per-hour bars, 24 h / 7 d / 30 d.
- **Grafana:** new top row "Vehicles sold" (stats, by-channel bar gauge, stacked 5-min bars of whole vehicles; the first `rate()*3600` chart was misleading).
- **Data caveat:** the 24 h totals still include the first test run's undercounted sales (98 counted vs 140 actual); they age out.
- `tsc`: 3 baseline errors. Not committed.

### 2026-11-14 (3) — Live lineage: active flows → apps → APIs
- **New `GET /api/live-lineage`** ([liveLineage.js](server/routes/liveLineage.js); `PROMETHEUS_URL` default `http://localhost:9090`; `?minutes=` 1–1440, `?domain=`, `?flow=`).
  - Source: Tempo span metrics in Prometheus, server spans only, excluding `bpmn-process-engine` and the consumer `/inbound` hand-offs.
  - Grouped by `bpmn_process_name, service, api_id, api_provider_source, span_name`.
  - **Window math:** `clamp_min((x - x offset Nm) or x, 0)`, not `increase()`, so series born inside the window count from 0. Otherwise rarely-run flows vanish.
  - **Enriched from BPMN IQ:** flow domain + `modeled` (has a diagram); app name + `catalogued`; API name/endpoint + `inCatalog`. Uncatalogued APIs take method/route from `span_name`. 5-min reference cache.
- **Tempo:** span_metrics dimensions gained `api.id`, `api.provider.source` ([tempo.yaml](mockprod/observability/tempo/tempo.yaml); restart Tempo after changing).
- **Client:** Integration Map is now sub-tabs **Catalog map** (existing) | **Live lineage** (new [LiveLineage.tsx](client/src/components/LiveLineage.tsx)).
  - A d3-sankey of flow → app (serves the API) → API, width = calls in window.
  - Controls: window 5 min–24 h, domain, top 10/25/50/all flows, 30 s auto-refresh.
  - Hover or click a flow traces its own app→API links (per-flow link sets, not every link out of a shared app).
  - Amber ⚑ = not in BPMN IQ (no diagram / uncatalogued app / API not in catalog); red dot = errors.
  - A pinned flow gets a detail table and "Open in Business Processes".
- **Verified in the browser:** 37 flows / 34 apps / 223 APIs in 1 h; the upsell flow pins to its 6 apps and 12 APIs; flags render. `tsc`: 3 baseline errors. Not committed.

### 2026-11-14 (2) — Mock production simulates every flow (111)
- **Export:** `export_mockprod_catalog.js` defaults to every diagram (`--flows=` still limits it).
  - The server lookup and `pickHost` moved before the flow loop.
  - Provider-less APIs (138, provider `UNASSIGNED`):
    - 7 are hosted on the task's catalogued diagram app (`providerSource: 'diagram'`).
    - 131 are hosted on 15 **uncatalogued** diagram apps (`UNCAT-<ACRONYM>`, `catalogued: false`; e.g. PLM-CORE, QMS-CENTRAL, PARTS-INVENTORY, HR-CENTRAL). 30 diagram app acronyms are missing from the Applications catalog in total.
  - Result: 111 flows, 863 tasks, 874 calls, 55 apps. 1 task has no API: "Vehicle Subscription Service / Select Vehicle &#38; Plan", whose name is entity-encoded in the source so it never matched an API.
- **appService:** routes are grouped by method+path (19 shared by variants), and the engine's `x-api-id` header picks the API. New attributes `api.provider.source`, resource `app.catalogued`.
- **Engine:**
  - The 4 car-purchase flows stay journey-only. The other 107 run **standalone** (`runStandalone`, `business.journey.type=standalone`, `TXN-…` ids).
  - `POST /flows` takes `{count, name}` or `{all:true}`; `npm run burst -- flows N [name]` / `burst -- all`.
  - **Fix:** `bpmn.task.application.*` is now the task's *diagram* apps (string array), not the API provider. They differ for many flows, which was the cause of 55 "task applications" DIFFs. `traceToBpmn` accepts array or string.
- **scheduler.js `startFlowScheduler`:** per-domain profiles (dealership / office / plant / always-on) with hourly and weekday weights, plus volume adjusted by flow name. ~2,011 instances/day; `STANDALONE_DAILY_SCALE` (now passed through compose and .env.example), `MAX_ACTIVE_STANDALONE` 400.
- **Dashboard:** task bar gauge `topk(25)`, in-flight `topk(10)`.
- **Verified (WAIT_SCALE 0.1, one instance of every flow):**
  - 2.1 GiB for 56 Node processes; all 111 flows seen in Tempo.
  - `reconstruct --compare`: 108/111 all OK. The 3 DIFFs are flows whose only instance was abandoned.
  - Discovery: 110 matched by diagramId, only the upsell discovered (2.5 s).
- Pre-fix traces moved to `mockprod/data/traces-before-all-flows.jsonl` (git-ignored). Left running at default pacing. Not committed.

### 2026-11-14 — Discovery matches by diagram id → process id → name
- [discoveredProcesses.js](server/routes/discoveredProcesses.js) no longer matches observed flows to diagrams by name only.
  - **Inputs:** per observed `bpmn.process.name`, a TraceQL `| select(span.bpmn.diagram.id, span.bpmn.process.id)` (20 root spans) collects the ids the traces carry.
  - **`classifyFlow`** matches in order:
    1. `bpmn.diagram.id` that exists (survives renames; a deleted diagram's id falls through);
    2. `bpmn.process.id` = the `<process id>` of exactly one diagram (parsed from `Diagram.xml`);
    3. normalized name/businessFlow of exactly one diagram.
  - **`buildDiagramIndex`:** keeps process ids or names shared by several diagrams out of the lookup tables, so a generic `Process_1` can't false-match. Today all 110 process ids are unique.
  - **Response:** gained `matches[]` (matchedBy, diagram, notes); each discovered flow has `matchNotes`. Both functions are exported for testing.
- **Verified:** 8 rule cases pass (rename, process-id fallback, stale id, shared id, shared name…). Live: the 3 car-purchase flows match `by diagramId`; only the upsell is discovered.
- **UI:** the Discovered tab shows an "Already modeled … by diagram id" box and a "Why new" row.
- **Gotcha hit:** writing JS regexes through a Python non-raw string turned `\b` into backspace characters. Use `r"""…"""` or the Edit tool for anything with regex escapes.
- `tsc`: 3 baseline errors. Not committed.

### 2026-11-13 (5) — Business Processes tab + Discovered Processes (upsell flow found from traces)
- **New flow, not in BPMN IQ:** "Vehicle Feature & Package Upsell" (`Process_Vehicle_Feature_Package_Upsell`, Sales & Distribution › New Vehicle Sales).
  - 12 tasks, 3 lanes (Customer / Sales Consultant / System).
  - 9 real apps: CRM-360, ANALYTICS-HUB, SALES-CONFIG, PRICING-ENGINE, DEALER-NET, DIGITAL-RETAIL, ACCESSORY-CFG, CREDIT-DECIDE, ORDER-MGMT.
  - APIs `API-U001…U012`; new data object `DO-U01` Upsell Offer (packageType LEATHER_INTERIOR / PERFORMANCE / EXTERIOR_COLOR / TECHNOLOGY / COLD_WEATHER / TOWING).
  - Defined only in [mockprod/catalog/discovered-flows.json](mockprod/catalog/discovered-flows.json). `export_mockprod_catalog.js` merges it into catalog.json with `discovered: true` and picks hosts by role preference + hash.
  - **Not in MongoDB and no diagram.**
- **Engine journeys:** upsell is an optional step: online-purchase 60% after Digital Retailing; dealership-finance 50% first. Per-flow `abandonRate` 0.12 = declines, and a declined optional step continues the journey.
  - New payload values: package codes/prices, incentives, propensity.
- **Shared span → BPMN logic:** moved to [server/services/traceToBpmn.js](server/services/traceToBpmn.js). The mockprod CLI `reconstruct-bpmn.js` now requires it via `../../../server/services/traceToBpmn`, so the CLI must run inside the repo.
- **New `GET /api/discovered-processes`** ([discoveredProcesses.js](server/routes/discoveredProcesses.js); `TEMPO_URL` default `http://localhost:3200`; `?hours=24`, `?fresh=1`; 60 s cache; 503 `TEMPO_UNREACHABLE`).
  - Lists Tempo's `span.bpmn.process.name` values, subtracts Diagram names/businessFlows, then fetches ≤60 traces per remaining flow and rebuilds the model + XML + per-task evidence.
  - Verified: 4 flows observed, 3 documented → only the upsell flow discovered.
  - CLI `--compare` vs its definition: 12/12 tasks, 13/13 flows, all OK.
- **Client:**
  - Outer tab `bpmn` relabeled **Business Processes**, with inner `factory-tabs business-process-tabs` (destroyInactiveTabPane; new state `businessProcessSubTab`). Sub-tabs: **Processes** (the old Diagrams content, unchanged) and **Discovered Processes**.
  - The 5 `setActiveOuterTab('bpmn')` call sites also reset the sub-tab to `processes`. Landing page copy now says "Business Processes".
  - New [DiscoveredProcesses.tsx](client/src/components/DiscoveredProcesses.tsx):
    - Ribbon: Discover = refresh / open traces in Grafana (`VITE_GRAFANA_URL`); File = download .bpmn; View = zoom / fit.
    - One `diagram-tile`, plus evidence: outcomes, first/last seen, apps, and a per-task seen count + median duration.
    - The same `BpmnEditor` canvas. Edits aren't saved.
  - New `BpmnEditorHandle.fitAll()` does a true fit. **Found:** the existing `fitViewport()` (`fitViewportWithTitleRoom`) resets the viewbox width to the pixel width, so it always ends at 100% zoom — the Processes "Fit" button never actually fits. Left unchanged.
- Verified in the browser: tabs, 1 tile, 12 tasks on 1 canvas, Fit view, back to Processes (search intact). `tsc`: 3 baseline errors. Not committed.

### 2026-11-13 (4) — Grafana / Tempo / Prometheus for the mock production traces
- [mockprod/docker-compose.yml](mockprod/docker-compose.yml) gained `grafana/tempo:2.10.10`, `prom/prometheus:v3.15.1` and `grafana/grafana:13.2.6` (port 3000, anonymous Editor).
  - The collector's base pipeline now always exports traces to Tempo (`otlp/tempo`) and metrics to Prometheus' OTLP receiver (`otlphttp/prometheus` → `/api/v1/otlp`). observe.yaml keeps both exporters in its pipeline lists, because overlay lists replace rather than merge.
  - Tempo's metrics generator (service-graphs, span-metrics with `bpmn.process.name`/`bpmn.task.name`/`bpmn.lane.name` dimensions) remote-writes to Prometheus.
  - Configs live under [mockprod/observability/](mockprod/observability/). Datasources are provisioned (uids `tempo`, `prometheus`).
  - The dashboard "BPMN business flows" (uid `bpmn-iq-flows`, 22 panels including TraceQL tables and a service map) is generated by `observability/grafana/build-dashboard.js`.
- Validated without Docker:
  - `docker compose config` OK.
  - All YAML parses (PyYAML).
  - Exporter references resolve.
  - The dashboard's queries are balanced.
- **Now running and verified live.** The user upgraded Docker Desktop 4.27 → 4.99 (engine 29.9.3). The old one's backend log showed `connect tcp 192.168.65.7:2375: no route to host`, i.e. its WSL VM network was broken.
  - All 5 containers start clean.
  - Prometheus metric names match the dashboard.
  - Tempo span-metrics carry the `bpmn_process_name` / `bpmn_task_name` / `bpmn_lane_name` labels.
  - All TraceQL panels return traces, including one journey across flows.
  - Every panel has data; screenshots checked.
  - The trace waterfall opens in Explore (140 spans, 7 services).
- Fixes found live:
  - **NodeSDK reads `metricReaders` (array).** Singular `metricReader` is silently ignored in sdk-node 0.301, so the SDK falls back to its 60 s env reader; `rate()` then had <2 samples and panels were empty. Also set `OTEL_LOGS_EXPORTER=none`.
  - The engine pre-creates every flow × outcome counter at 0, because Prometheus can't `increase()` a counter's first sample. Stats were showing 12 vs 29 completed.
  - The root `process` span is now INTERNAL (it was SERVER, which put 15 s process durations into the API latency panels); the API panels also exclude the engine.
  - The outcome chart is unstacked: the stacked 0-valued "failed" line drew on top of the stack in red.
  - Grafana didn't see the regenerated dashboard through the Windows bind mount until restarted; `updateIntervalSeconds: 30` was added.
- The stack was left running in `OBSERVE_MODE=local` with default pacing. Not committed.

### 2026-11-13 (3) — Mock production environment with OpenTelemetry → Observe
- New standalone project [mockprod/](mockprod/) (own package.json, npm; not part of the Yarn root). See [mockprod/README.md](mockprod/README.md).
  - It runs 3 flows as one car-purchase journey: Digital Retailing Journey → Customer Credit Application → Warranty Contract Execution (user's choice).
  - Layout: one Node process per catalog app (8 OTel services) plus `bpmn-process-engine` with a real-time scheduler, which follows a daily curve and compresses human waits (user's choice).
  - Docker Compose runs `otel/opentelemetry-collector-contrib:0.164.0` plus the simulator container (user's choice).
- **Catalog:** the simulator reads only `mockprod/catalog/catalog.json`, written by the new [server/scripts/export_mockprod_catalog.js](server/scripts/export_mockprod_catalog.js). It reuses `buildApiSequence`, and `integrationMap.js` now also exports `getIntegrationMapCached`.
  - The catalog keeps the real XML ids: process, lanes, tasks, events, sequence flows.
  - In all 31 tasks the diagram app = the API provider, so the task runs in the provider app, which then hands the data object to the consumer (`/inbound/:objectId`).
- **Telemetry contract** in [mockprod/src/attributes.js](mockprod/src/attributes.js):
  - `bpmn.*` / `business.*` ride as W3C baggage; a custom `BaggageAttributeSpanProcessor` copies them onto every span.
  - `api.*` is set on the HTTP SERVER span via `getRPCMetadata` (not Express's request-handler span).
- **Collector:** [base.yaml](mockprod/collector/base.yaml) always loads and keeps a file export to `./data`. `OBSERVE_MODE=observe` loads [observe.yaml](mockprod/collector/observe.yaml), which adds `otlphttp` → `${OBSERVE_COLLECTION_ENDPOINT}/v2/otel`: one exporter per signal, `x-observe-target-package` Tracing/Metrics, bearer ingest token. These details come from Observe's docs.
- **OTel JS gotchas (sdk-node 0.301 / SDK 3.1):**
  - `sdk-node` exports only `NodeSDK`; install `@opentelemetry/sdk-trace` (not sdk-trace-base), resources, sdk-metrics and core at the versions sdk-node pins.
  - `BatchSpanProcessor` takes `{ exporter, ... }`. The old positional exporter crashes on export, so no spans are sent.
  - Global `fetch` needs `instrumentation-undici`.
- [reconstruct-bpmn.js](mockprod/src/tools/reconstruct-bpmn.js) rebuilds BPMN XML from traces (OTLP JSONL or flat Observe span export) and `--compare`s it with the catalog.
- **Verified** natively (Docker engine API was returning 500s; Docker Desktop 25.0.2 looked stuck), using `OTEL_EXPORTER_OTLP_PROTOCOL=http/json` into a scratch OTLP receiver.
  - Journeys: 20, giving 32 instances (4 abandoned) and ~4k spans across 9 services.
  - Every span carries flow and task.
  - All 3 flows reconstruct with 100% element match. The result passes bpmn-moddle with 0 warnings and renders in bpmn-js.
  - Downloading the collector Windows binary was blocked by the permission classifier.
- **Not verified:** the Docker Compose stack itself, and real export to Observe (no credentials yet). Not committed.

### 2026-11-13 (2) — API sequence panel on the Diagrams tab
- New `GET /api/integration-map/sequence/:diagramId`, built by [server/services/apiSequence.js](server/services/apiSequence.js). It reuses the integration-map cache, which now also holds `apiIndex`: every API keyed by normalized "flow|task", parsed from "Flow — Task API".
  - **Order:** parsed from the diagram XML. Back edges (loops) are dropped, then a Kahn topological sort runs with ties broken by shape x.
  - **Fragments:** diverging gateways → `alt`/`par`/`opt` fragments, with branches running to the next join. **None of the 110 diagrams has a gateway today** (all linear, start→tasks→end), so this path is untested on real data.
  - **Match rate:** 851/851 tasks match an API; 862 calls in total, since 3 tasks have 2 APIs.
  - **Arrow direction = provider → consumer** (the API's own "from X to Y"). Checked on real flows: each step's consumer is the next step's provider, so the arrows read as one hand-off chain. Consumer→provider (caller→service) read backwards.
- New [ApiSequencePanel.tsx](client/src/components/ApiSequencePanel.tsx), docked under the BPMN canvas: collapsed bar → resizable panel (drag the top edge).
  - Layout: lifelines per app (first-appearance order), one band per task with name and lane, and one arrow per call labelled `n METHOD …/last-segment` with request → response object names. The task column and header corner are sticky.
  - Flow picker when several diagrams are stacked: Segmented for ≤3, Select above that.
  - Clicking a call opens a details card (API, endpoint, type, from/to, derived host, `DataObjectTag` chips) and selects the task on the canvas via the new `BpmnEditorHandle.focusTaskByName(name, sectionIndex)`. `sectionIndex` maps to the `stack_n_` prefixes.
  - Canvas → panel: `selectedDiagramTask` highlights that task's band and calls and scrolls to them.
  - Mermaid `sequenceDiagram` copy and .mmd download.
  - `DataObjectTag` is now exported from IntegrationMap.tsx.
- Verified in the browser on Warranty Contract Execution: 11 calls across 6 apps, call click → canvas selection + details, sticky column when scrolled right, Mermaid download content checked. `tsc`: 3 baseline errors. Not committed.
- Removed the floating blue "New Diagram" button from the bottom-left of the canvas (BpmnEditor). Replaced it with a "+" (`PlusOutlined`, tooltip "New diagram") as the first action in the left ribbon's File group (App.tsx `getBpmnRibbonGroups`, calls `handleNew`). It's disabled for read-only users; the old button was hidden for them.
- Not built yet (views 2 and 3 of the proposal): end-to-end journeys chaining flows (needs a flow order within value streams), and app / data-object lenses across flows.

### 2026-11-13 — Generated API data objects (request/response)
- **Checked first:** nothing in the DB, repo or diagrams described API payloads (no specs or schemas; no BPMN data objects in any of the 111 diagrams). At the user's request, generated an **illustrative** set.
- New [server/scripts/seed_api_data_objects.js](server/scripts/seed_api_data_objects.js) (`--dry-run`, `SAMPLE=n` prints n assignments; idempotent: it deletes and recreates its own Data Objects). **Ran for real.**
  - New System Components data type **"Data Objects"**: 74 objects, 554 fields. Stored in `dataBatches` (1 batch) and `canonicaldata`.
    - Columns: OBJECT_NAME, OBJECT_ID (`DO-001`…), Description, Business Domain, Object Category (Master/Transactional/Reference/Result/Event/Acknowledgement), Sensitivity (40 Confidential, 30 Internal, 1 Restricted, 3 Public), Contains PII, Field Count, Fields (readable text), system-of-record FK to Applications, and Generation Basis.
    - Structured fields live in `__fields` (hidden from the table).
    - The tab appeared automatically under System Components.
  - Every API row (8 batches + 763 canonical, in place, primaryKey recomputed) gained `FK_System Components[Data Objects].OBJECT_ID (Request)`, `… (Response)` and `Payload Basis Qualifier`.
  - **Rules:** the main object comes from a keyword score.
    - Task words weigh 2 and flow words 0.5.
    - Phrases outrank single words; `word~` marks a weak, generic keyword. Simple plural matching.
    - +1.5 for the same domain, applied only on a task-level hit. No hit falls back to a per-domain default.
    - GET = no body → object. PUT = object → object.
    - POST = object → a Result object (evaluative verbs), "Transaction Acknowledgement" (System Service APIs) or the object.
  - The vocabulary sits at the top of the script; edit it and re-run. I tuned the keywords over several dry-run samples. Misfires remain possible; check with `SAMPLE=120 … --dry-run`.
- **Integration Map:** `/api/integration-map` now returns `dataObjects` (a dictionary with fields), per-API `requestObject`/`responseObject`, per-link `dataObjects` (counts, acknowledgements excluded) and `dataObjectNote`.
  - Link tooltips show "Carries: …".
  - The side panel shows "Data exchanged" chips.
  - The API table has Request/Response columns.
  - `DataObjectTag` hover lists the fields with required/PII/financial flags; a lock icon marks objects with personal data.
- Verified in the browser: FINANCE-HUB → 38 objects exchanged, Request/Response columns render, the Data Objects table shows 74 rows. `tsc`: 3 baseline errors. Not committed.

### 2026-11-12 (3) — Integration Map tab
- New outer tab `integrationMap` ("Integration Map", `ApiOutlined`) after Process Changes. Component: [IntegrationMap.tsx](client/src/components/IntegrationMap.tsx).
- **New dependencies:** `d3@7.9.0`, `d3-sankey@0.12.3`, plus `@types/d3` and `@types/d3-sankey`. Installed with `cd client && yarn add`, because the root isn't a real Yarn workspace (`yarn workspace client …` fails). d3 only computes layouts; React renders the SVG.
- New `GET /api/integration-map` ([integrationMap.js](server/routes/integrationMap.js), 5-min cache, `?fresh=1` to rebuild, ~0.5s). It returns:
  - `apps`: 100, from the Applications batches.
  - `links`: one per provider→consumer pair, cross-app only. 158 links, 476 APIs (the 479 batch rows collapse to 476 canonical). Each link carries its APIs and the business flows they support (parsed from "Flow — Task API").
  - `hosts`: 166 servers.
  - `internalApiCount` 197 and `unlinkedApiCount` 90, both shown in the UI as "not drawn".
- **Overview:** hierarchical edge bundling (d3.cluster + curveBundle 0.85). Apps are grouped in domain arcs with neutral alternating fills; the 23 domains deliberately get no categorical hues. Line width = API count.
  - Hover: outgoing links orange `#ea580c`, incoming blue `#2563eb`, everything else dimmed. Host color is `#7c3aed`. The palette passed the dataviz validator.
  - Toggle to include the 64 apps that have no cross-app APIs.
- **Side panel:** selected app's provides/consumes/internal counts, plus "Sends to" and "Receives from" lists. A list item opens that link's APIs.
- **Drill-down Sankey:** senders → app → host servers (marked as derived) → receivers. It's laid out at the card's measured width (ResizeObserver) so text isn't scaled; a fixed 1100 viewBox made the text huge.
- **API table:** has an "Open N business flows in Diagrams" button, which calls App.tsx `openDiagramsForBusinessFlows('LLM AMI', …)` (`INTEGRATION_FLOWS_NEIGHBORHOOD`).
- Verified in the browser: 158 edges render, the hover highlight works, DEALER-NET and FINANCE-HUB drill-downs work, and FINANCE-HUB → CRM-360 opens exactly 2 flows on the Diagrams tab. Not built yet: a domain×domain matrix view.
- `tsc`: 3 baseline errors. Not committed.

### 2026-11-12 (2) — Explicit API relationships (provider → API → consumer, host server)
- **Before:** an API row's only link was `FK_System Component[Applications].APP_ID` (singular "Component"). That's the provider, i.e. the "from" app in every cross-app description. The consumer existed only as description text, and there was no API → server link.
- **New** [server/scripts/backfill_api_relationships.js](server/scripts/backfill_api_relationships.js) (`--dry-run`, idempotent). **Ran for real.** It adds 3 columns to all 768 API rows in `dataBatches` (8 batches, the source of truth) and to the 763 `canonicaldata` APIs in place, so `soxControlIds` survive. It recomputes canonical `primaryKey` via the newly exported `materializer.primaryKeyFromRow`, because FK values are part of the key (673 keys changed).
  - `FK_System Components[Applications].APP_ID (Consumer)`:
    - Cross-app (479): taken from "to X" in the description.
    - Internal (197): same as the provider.
    - Blank for the 92 internal APIs whose provider is `UNASSIGNED`. That gap was already in the source data.
  - `FK_System Components[Servers].SERVER_ID (Host)`: **derived, not sourced.** One of the provider's API Gateway servers, picked by a hash of the API ID. 676 assigned, 92 none (`UNASSIGNED`).
  - `Relationship Basis Qualifier`: a text explanation of both.
  - 5 acronyms are shared by two app IDs: SERVICE-HUB, PARTS-PRO, RECALL-MGR, EXEC-DASHBOARD, ROADSIDE-360. Canonical Applications has only 95 of the 100 apps for this reason. Consumer resolution picks the ID that provides APIs.
- **FK convention extended:** an optional trailing `(Role)`, documented in [FK-MAPPING-GUIDE.js](server/services/FK-MAPPING-GUIDE.js).
  - Stripped by `parseForeignKeyColumnHeader` (customFactories.js), `parseFkColumnKey` (applicationReferenceLookup.js), and on the client by `parseFkColumnHeader`/`splitFkRole` (fkValidation.ts) and the inline regexes in ModelCatalog.tsx and NeighborhoodFactory.tsx.
  - `findLinkedApplicationsFromFieldByValue` skips role-tagged FKs, so an app's linked APIs are still the ones it provides. Verified: LLM-004 → 69, LLM-011 → 14, unchanged.
- **Network shape**, for the visualization discussion: 479 cross-app APIs, 36 apps, 158 unique app pairs, 23 domains, 411 cross-domain APIs. Hubs: LLM-004, LLM-007, LLM-005.
- `tsc`: 3 baseline errors. Not committed.

### 2026-11-12 — Software table was empty (server fix) + Diagrams "Clear" button
- **Root cause:** `GET /api/custom-factories?loadDomain=data` sorted the `dataBatches` find in Mongo. Software has 478 batches × 100 rows (47,746 rows), so the sort exceeded Mongo's 32MB in-memory limit (`QueryExceededMemoryLimitNoDiskUseAllowed`).
  - `.catch(() => [])` swallowed the error, and the route fell through to the legacy `Data` collection.
  - There, `{...typedDataQuery, $or: [...]}` overwrote the dataType `$or`, so it returned all 4 old `Data` stubs (APIs/Applications/Servers/Software) with empty `values`. The result was a table with columns but no values.
- **Fix** in [customFactories.js](server/routes/customFactories.js):
  - Sort in Node (`compareDataBatches`) instead of in Mongo.
  - Log query errors instead of swallowing them.
  - Combine the two filters with `$and`.
- Verified via API (Software 478 batches, all rows with values; Servers/Applications unchanged) and in the browser (Software Table: 1,910 pages of 25).
- **Follow-up worth considering:** the Software response is about 50MB and takes about 4s, because the tab loads every row up front. Server-side pagination would fix that.
- Diagrams tab: [DiagramBrowser.tsx](client/src/components/DiagramBrowser.tsx) has a "Clear" link button (tooltip "Clear all filters") in the Diagram Search header. It resets the type-ahead box, frameworks and facets, which also clears the canvas, and is disabled when nothing is set. Verified in the browser: 110 → 9 ("warranty") → 110.
- `tsc`: 3 baseline errors. Not committed.

### 2026-11-11 (2) — BPMN IQ landing tab
- New [LandingPage.tsx](client/src/components/LandingPage.tsx) is the first outer tab (`landing`, "BPMN IQ", `HomeOutlined`) and now the default `activeOuterTab` (was `analytics`).
  - Hero background is inline SVG drawn in BPMN 2.0 notation: an Order-to-Cash pool with 2 lanes, a Customer/Supplier collaboration with message flows, and a smaller faded copy.
  - Animations: sequence flows draw in, SMIL `animateMotion` tokens travel the flows, tasks light up in turn, gateways pulse, the timer hand spins, layers drift, and the hero text rises in. All of it is off under `prefers-reduced-motion`.
  - Feature cards and CTAs call `handleOuterTabChange` with existing tab keys.
  - Tailwind runs with `preflight: false`, so `<button>`s need explicit `border-solid`/`border-0`, or they get the browser's outset border.
- Verified in the browser: screenshots of the hero and feature grid, 9 tokens running. `tsc`: 3 baseline errors. Not committed.

### 2026-11-11 — Process Changes tab (Heat Map + Radar merged)
- The outer tabs `processChangeRadar` and `processChangeHeatMap` are now one outer tab, `processChanges` ("Process Changes"), with sub-tabs **Heat Map** (default) and **Radar**. The inner Tabs has `destroyInactiveTabPane`, so each sub-tab still fetches Jira fresh when it's shown.
- New App.tsx state `processChangeSubTab`. The Dashboard domain click, Heat Map tile click and scorecard change-row click all set it to `'radar'`. The radar focus values are cleared once the user leaves the Radar sub-tab or the outer tab.
- `tsc`: 3 baseline errors. Not checked in the browser. Not committed.

### 2026-11-10 (4) — Value Streams clicks go straight to the Diagrams tab
- Clicking a subdomain header, value stream bar, capability or capability group, or business flow tile in [ValueStreamsMatrix.tsx](client/src/components/ValueStreamsMatrix.tsx) now switches to the Diagrams tab with the search-result tiles filtered to exactly that item's business flows. The canvas is cleared, and the type-ahead box is cleared too (DiagramBrowser's external-filter effect).
  - Business flow tiles are newly clickable (new `onBusinessFlowSelect` / `BusinessFlowSelection`).
  - Group tiles are now clickable too.
  - The domain title now navigates the same way (`DomainSelection.businessFlows` = union of the domain's value-stream flows; verified: Connected Vehicle & Mobility → 7 tiles, matching its header). `selectedValueStreamEntity` / the old details panel is no longer set from any matrix click.
- **Why it filters by business-flow name:** LLM AMI's Diagrams facets are only Application, Business Process Flow, Domain, Subdomain and Task (from `/api/canonical/:n/types`).
  - The old `handleOpenCapabilityDiagrams` / `handleOuterTabChange` path filters on `valueStream` / `businessCapability`, which have no facet here, so `filteredDiagrams` silently ignores them and shows too many tiles. That path is left as-is but is now only reached from the domain panel.
  - Domain strings also exist as both `&` and `&amp;`.
- App.tsx: the three old panel handlers (capability, subdomain, value stream) were replaced by `openDiagramsForBusinessFlows(neighborhood, flows, label)` plus thin wrappers, and `handleValueStreamBusinessFlowSelect` was added.
- Server: `/value-stream-relationships` `valueStreams[]` gained additive `businessFlows` (from `businessFlowsByFlowKey`). A subdomain's flows are the union of its value streams' flows.
- Verified in the browser on Connected Vehicle & Mobility:
  - flow → 1 tile
  - "EV Charging Services" group → 2
  - "EV Charging Experience" value stream → 2
  - "Connected Services" subdomain → 3 (the correct flows)
- Also removed the "N Business Flows" count from the right of each value-stream bar; the name is now centred.
- `tsc`: 3 baseline errors. **Not committed** (on branch `work/2026-11-10`, after `df9aa43`).

### 2026-11-10 (3) — Committed
- **All work from the 2026-10-03, 10-04, 10-04 (2), 11-10 and 11-10 (2) entries is committed as `df9aa43` on branch `work/2026-11-10`, not yet merged to `main`.** Those entries still say "Not committed"; that's out of date.
- It's one commit because several files mix features from different sessions (BpmnEditor, App.tsx, api.ts, dashboard.js).
- `mongodb-collection-inventory.html` was deliberately left untracked (unreviewed export).

### 2026-11-10 (2) — Capability grouping, Step 1 (additive, read-time only)
- Step 1 of the capability consolidation, as recommended in the impact inventory in the entry below. It adds an L2 group and L1 area for each existing capability **without renaming, moving or copying any capability name**, and touches no existing collection.
  - New [server/models/CapabilityGrouping.js](server/models/CapabilityGrouping.js) (`capabilitygroupings`): `{neighborhoodName, capabilityName, qualifierSubdomain, capabilityGroup, capabilityArea}`, unique on the first three.
  - It's a separate collection on purpose: component rows are rebuilt from `dataComponentBatches` on rematerialize, so fields added there would be lost.
  - `qualifierSubdomain` exists only for the 2 names that mean two things (Inventory Management, Performance Management).
- New [server/scripts/seed_capability_grouping.js](server/scripts/seed_capability_grouping.js) reads [docs/capability-map-proposal.json](docs/capability-map-proposal.json). It has `--dry-run`, `--neighborhood=` and `--file=`; it upserts and removes stale rows, so it's safe to re-run after editing the JSON. **Ran for real: 99 rows (97 capabilities + 2 split rows) → 35 groups → 10 areas, neighborhood "LLM AMI".**
- `/api/dashboard/value-stream-relationships` links gained additive `capabilityGroup`, `capabilityArea` and `isGrouped`, matched on name + subdomain, then on name. An unmapped capability (e.g. TMF-only) becomes its own group under area "Ungrouped". Verified: 102/102 links grouped, 35 groups.
- [ValueStreamsMatrix.tsx](client/src/components/ValueStreamsMatrix.tsx) has a new **Capabilities: Grouped | Detailed** toggle, defaulting to Grouped.
  - Grouped shows one "Capability Group" tile per L2: as wide as its flows, with the area and member capabilities in small text, and the union of member flows beneath it.
  - Group tiles aren't clickable, since a group isn't a catalog row. Detailed keeps the old click-through.
  - Verified in the browser: Finance & Insurance › Vehicle Financing shows 3 capabilities rolled into "Retail Credit & Loan Origination" with 3 flows.
- Limitation: value streams are keyed per domain|subdomain, so a group only merges capabilities within the same subdomain's value stream. Cross-subdomain fan-in isn't visible in this view.
- `tsc`: 3 baseline errors. Not committed. Step 2 (renames/splits/merges across the ~7 denormalized copies) is not started.

### 2026-11-10 — Diagrams tab: search criteria and results in two columns
- [DiagramBrowser.tsx](client/src/components/DiagramBrowser.tsx) is now a row. The criteria card sits in a fixed 260px left column that scrolls on its own, and the results list sits in the right column as one column of tiles (it was two).
- The host wrapper in App.tsx went from `min-w-[360px] max-w-[620px]` to `min-w-[560px] max-w-[640px]` so the results column keeps its room.
- Result tiles restyled in [index.css](client/src/index.css): light blue by default, darker blue (`#a9cdfb→#8ab9f7`, `#1d4ed8` border) when selected.
- New type-ahead "Search" box, first in the criteria column (antd `AutoComplete`). It does a case-insensitive substring match across every hierarchy level, the flow, task names and application names (no APIs). Tiles narrow on every keystroke, and suggestions are grouped by object type with a count of matching flows, prefix matches first. It applies on top of the facet filters, and on purpose doesn't fire `onSearchChanged`, so typing doesn't clear the canvas.
- The type-ahead text is also highlighted on the open diagram. DiagramBrowser's new `onQuickSearchChange` sends it to App's `diagramSearchTerm`, which feeds BpmnEditor's new `searchHighlightTerm` prop. Three places light up:
  - Matching tasks get a `search-hit` canvas marker (amber fill and border, CSS in index.css).
  - Matching text in application rows gets a yellow `<mark>` (`appendSearchHighlightedText`).
  - Matching text in the title and breadcrumb, single or composite, gets the same mark via `highlightSearchText`, which covers flow-name and hierarchy hits.
- Clicking an application row on any canvas now opens a full details card in the right column via BpmnEditor's `selectApplication`. It expands the column if collapsed, widens it to at least 340px, and closes any open SOX panel. The card was only Status/Task/Task ID before. It now shows:
  - Catalog name, description and the `APPLICATION_DETAIL_FIELDS` (App ID, type, criticality, lifecycle, owner…).
  - Chips for any "Yes" risk flags (`APPLICATION_FLAG_FIELDS`).
  - Every task on the canvas that uses the app.
  - A SOX ITGC button that opens the SOX panel.
  - One button per linked system-component type, opening the existing linked-records modal.
- Radar impact rows still open the Jira drawer instead.
- Restyled the main tab ribbon (`.factory-tabs`) in index.css: a flat white bar with weight-500 slate text and a 2px blue underline on the active tab. It used to be dark pills in weight-800 bright cyan. Nested tab rows get a `#f8fafc` bar.
  - Deleted the duplicate "BASE/group stripe" `.factory-tabs` block and the `.model-factory-tabs .ant-tabs-tab*` rules. The old block had been silently overriding the model-tab rules, so removing it without them would have brought them back.
- Sub-menus restyled to match the ribbon:
  - `.neighborhood-tabs` (Frameworks), which also cascades into the nested Model Components/Model tabs, now uses the same flat underline style.
  - Every antd `Segmented` toggle (Dashboard/Table, List/Tree…) now has a grey track with a white selected segment. Its two old blocks became one.
- Value Streams/Journeys ([ValueStreamsMatrix.tsx](client/src/components/ValueStreamsMatrix.tsx)): the dark navy `attTheme` became a light `lightTheme` (white/slate surfaces, slate text, blue only for selection and counts).
  - Font weights dropped from 800–900 to 500–600. Domain/subdomain headings shrank from 43/32px to 24/18px, and the "DOMAIN"/"SUBDOMAIN" labels to 11px.
  - Follow-up: each nesting level is now one **tan** step darker. Domain is white, subdomain `#faf6ef`, value-stream area `#f3eadb` (new `flowContainer*` theme keys, split from the bar's `flow*`), value-stream bar `#e8dac2`, and capability tiles `#dcc7a3`, all with dark brown text. Selection is still blue. The user tried slate greys first and rejected them ("not working").
  - Each value stream now has 3 layers: value stream → (enables) capabilities → (supports) business flows. Capability tiles show only the name. Beneath each capability is one tile per business flow, named and side by side, each joined to the capability by a curved "supports" connector. A first pass that showed a single count box was replaced at the user's request.
    - Each capability is a column `capabilityColumnWidth(n)` wide, so it fits its n flow tiles (140px + 8px gaps, never narrower than a capability tile).
    - The "enables" SVG is now drawn to those real column centres: `columnCenters`, with the viewBox and wrapper width set to `connectorRowWidth`. It used to assume a fixed 150px per tile.
    - The tile row is `nowrap`. A wide value stream scrolls inside its subdomain card (`overflowX: auto`, `alignItems: 'safe center'`).
    - "ENABLES"/"SUPPORTS" labels get a background-coloured stroke halo (`paintOrder="stroke"`) so lines don't cut through them.
    - Flow tiles have a name tooltip but no click action. There's no flow-level select callback yet.
    - New `businessFlow*` theme keys, one tan step darker than the capability.
    - Each value-stream bar, capability tile and business-flow tile has a small uppercase caption at top centre: `tileCaptionStyle`, 9px, `tileCaption` `#7d6a4c`. The text is "Value Stream" (or "Journey" in journey mode), "Business Capability" and "Business Flow". `flowBarHeight` went 56→64 to fit it.
    - The bottom "Business Capabilities · supported by Business Flows" caption was removed. So was the top-left "Value Stream Flow"/"Journey Experience" heading (the `flowLabel` const); the bar's own caption replaces it. The business-flow count under each subdomain's "SUBDOMAIN" label was also removed.
    - Server: `/api/dashboard/value-stream-relationships` links gained an additive `businessFlows: string[]` (sorted names from the existing `businessFlowsByCapabilityFlow`). `ValueStreamRelationshipLink.businessFlows?` was added in api.ts.
    - Verified live: the API returns the names and the layer renders. The hover tooltip itself wasn't exercised.
  - Pills became 6–8px radius chips with flat shadows. The gold glowing "Value Stream Flow" label became plain blue.
  - Adding the missing `toggleBorderActive` to the theme type cleared 2 of the baseline `tsc` errors. **Baseline is now 3 errors, not 5.**
- **Capability consolidation proposal, draft only, no data changed.** The user asked whether a near 1:1 flow-to-capability ratio is normal (it isn't: 92 of 97 capabilities have exactly 1 flow) and then asked for a consolidated L2 map.
  - [docs/capability-map-proposal.md](docs/capability-map-proposal.md) is the review document. [docs/capability-map-proposal.json](docs/capability-map-proposal.json) is a machine-readable l1/l2/l3 mapping, to apply later if approved.
  - Shape: 10 L1 areas → 35 L2 capabilities, with today's 97 kept as L3. Flows per grouping capability go from 1.03 to 2.86, and every L2 has at least 2 flows. 100 distinct flows are linked (111 diagrams; some have no capability or share a name).
  - Lists 15 "decisions needed": two names that mean two things (Inventory Management, Performance Management), merge candidates sharing a single flow, and domain moves (Payables, Contract Management, GAP).
  - Generated by a scratchpad script from the live `/value-stream-relationships` data. The script checks that every capability is placed exactly once.
  - **Impact inventory (Explore agent; key items spot-checked).** The proposal covers taxonomy only. Applying it is not just a data edit:
    - There are **two capability concepts**. (A) The lineage-level "Business Capability" lives in `Diagram.businessCapability`, CanonicalComponent rows, the model catalog and the factory chain. (B) TMF GB1029C lives in the `Capability` collection plus `Diagram.capabilities[]` (`{capabilityId, capabilityName}`). `/value-stream-relationships` merges both name lists (dashboard.js ~737). The 97 are concept A.
    - Capability names are copied in about **7 places with no rename cascade**:
      1. Diagram `businessCapability`, `tags` and generated `"Flow (Cap)"` names.
      2. `Diagram.capabilities[].capabilityName`.
      3. CanonicalComponent `primaryKey`, flow `business_capability_qualifier` and `__lineage*`.
      4. Older-style Component `parentName`.
      5. `dataComponentBatches`. This is the rematerialize source of truth and overwrites canonical edits.
      6. `Model.modelCatalogRows` plus `modelCatalogHash` (upload validation).
      7. ComponentSearchIndex.
      A factory-row rename PUT (customFactories.js ~3187) updates only that row.
    - Inserting new lineage levels is risky. `getNeighborhoodMetadataMappings` maps fields **by position** against the fixed 9-field `fieldOrder` (diagrams.js:820). "L0/L1" already mean domain/subdomain, and `lineageFields.js` would need new entries.
    - Found along the way, not fixed:
      - `PUT /diagrams/:id` recomputes `businessCapability` from body/XML on every XML save (diagrams.js:1708) and can null it.
      - `routes/referenceData.js` imports a `BusinessCapability` model that doesn't exist (dead `/businessCapabilities`). `scripts/seed-capabilities-full.js` is broken for the same reason.
      - TMF-only names in the DiagramBrowser capability facet and the matrix click-through never match `diagram.businessCapability`, so they return 0 diagrams.
- Verified via `browser-automation` (had to `npx patchright install chromium`): the ribbon, two-column search, light-blue tiles and type-ahead box all render. A pre-existing 404 on `/api/canonical//types` (empty framework name) shows on login; it isn't from this session.
- `tsc`: same 5 baseline errors. Not checked in the browser. Not committed.

### 2026-10-04 (2) — Dashboard: one multi-measure tile per process flow
- User asked for the Dashboard tab to have a dedicated tile per process flow, each showing several measurements (change exposure, SOX compliance, security risk, defect risk, TCO…).
- New `GET /api/dashboard/flow-scorecards` in [dashboard.js](server/routes/dashboard.js) returns one scorecard per diagram (111) in about 0.3s.
  - **Security and defect:** the per-flow loops of `/business-flow-security-risk` and `/business-flow-defect-risk` were moved verbatim into `computeFlowSecurityRows`/`computeFlowDefectRows`. Those routes still sort and return their top 20; the new route uses every row.
  - **SOX:** a flow's controls are its flow, task and interface controls plus its applications' ITGCs. Reports open deviations by severity, overdue count and compliance % (share of controls with no open deviation).
  - **TCO:** for the latest feature-cost year (2025), each application's run cost (catalog `ANNUAL_COST` + server `MONTHLY_COST_USD`×12 + software `ANNUAL_MAINTENANCE_USD`) is allocated to flows by share of task→app usage. The flow's own feature dev spend is added, with the prior year shown for YoY. The legacy annual op/dev cost fields behind `/cost-by-year` are all zero for these flows, which is why they weren't used.
- Change exposure is not part of the endpoint. The client merges it from `/api/process-change-radar` via `computeFlowExposure`, so a slow or unconfigured Jira can't block the tiles.
- New [FlowScorecardBoard.tsx](client/src/components/FlowScorecardBoard.tsx), now the first section of [ExecutiveDashboard.tsx](client/src/components/ExecutiveDashboard.tsx); the Change Exposure Board stays below it.
  - KPI strip, plus search, domain filter, sort (health/TCO/security/defect/SOX/change/name) and All / Needs attention / Critical filter.
  - Tiles are grouped by domain (worst domain first). Each tile has five rows with a status dot, mini bar, value and a hover breakdown.
  - A tile click runs the new `handleDashboardFlowOpen` in App.tsx, which opens that flow alone on the Diagrams tab where its SOX shields render. Clicking the change row reuses `handleHeatMapFlowSelect` to jump to Process Change Radar.
- **Rating calibration:** the first pass ("overall = worst measure", red on any High SOX deviation) made 82 of 111 flows Critical. It was recalibrated against the real distributions:
  - Security red ≥25%, amber ≥15%.
  - Defect red ≥15%, amber ≥10%.
  - SOX red when compliance <75% or 3+ High deviations; amber for any open deviation.
  - Overall is a composite: Critical = 2+ red measures; Needs attention = 1 red or 2+ amber. Result: 16 Critical, 61 Needs attention.
  - All of this is documented in the "How are tiles rated?" tooltip.
- Verified in-browser: 111 tiles with live Jira exposure merged in, and a tile click opens the flow on the Diagrams tab with its SOX shields. **Ops note:** port 3001 was being served by a child of a nodemon left over from a 2026-09-15 session, and several stale node `index.js` processes from 09-15/09-17 are still running. This session's `yarn dev` nodemon crashed with EADDRINUSE. `tsc`: same 5 baseline errors. Not committed.

### 2026-10-04 — SOX control deviations (10% of controls)
- New [server/models/SoxDeviation.js](server/models/SoxDeviation.js) (`soxdeviations`) + [server/scripts/seed_sox_deviations.js](server/scripts/seed_sox_deviations.js). The script is deterministic from `--seed`, takes `--fraction` (default 0.1) and `--dry-run`, and clears and regenerates on every run. **55 deviations on 55 of 547 controls.** Controls are sampled weighted by audit risk.
  - Categories, near-even: Control Not Sufficient / Issue Found During Audit / Missing Control / Insufficient Evidence.
  - Severity: 15 High, 25 Medium, 15 Low.
  - Classification: Control Deficiency, Significant Deficiency, or Potential Material Weakness (capped at 2).
- Each deviation records the source and auditor: 7 sources, all fictional orgs and people. They are the FY2025 year-end and FY2026 interim external audits ("Calder Whitmore LLP", year-end findings marked as repeats), two internal audits, the Q2 management self-assessment, continuous controls monitoring and an incident post-mortem.
- Each also records the affected process, flow, task, applications, databases, servers and APIs, taken from the control's real scope. Process-level controls get infrastructure from their app's AC03 ITGC scope; app-level ITGCs list the flows/tasks that rely on them. Also stored: condition, criteria, cause, effect, recommendation, management response, testing sample/exceptions, and remediation owner/target/status/repeat.
- Writes `deviationIds`/`openDeviationCount` onto SoxControl. **Re-run this after `seed_sox_controls.js`**, which recreates the controls.
- Routes: every SOX control response now includes `deviations`; new `GET /api/sox-controls/deviations` (filters: severity, category, status, controlId, auditId).
- Canvas: a severity-colored "!"/count dot on task and app shields, "⚠ n" on the title badge. Clicking the title badge lists the flow-level controls plus every control on the diagram with open deviations. In the panel, controls with deviations sort first, the top one auto-expands, and deviation cards show audit/auditor/date, affected objects, an overdue target date and expandable criteria/cause/effect.
- Verified in-browser on "Warehouse Inventory Management" (4 High deviations). Fixed three formatting bugs found that way: "$2000,000", UTC-midnight audit dates showing a day early, and a duplicated DB version. `tsc`: same 5 baseline errors. Not committed.

### 2026-10-03 — SOX controls collection + shield icons on the diagram canvas
- User asked for a new collection of SOX controls over the IT apps, business flows and system components an auditor would realistically target, each with a unique control ID, attached to components and shown on the diagram with a new icon whose click shows details in the right column.
- New [server/models/SoxControl.js](server/models/SoxControl.js) (`soxcontrols` collection) + generator [server/scripts/seed_sox_controls.js](server/scripts/seed_sox_controls.js) (clears and regenerates, `--dry-run` supported). **547 controls**: 287 ITGCs, 104 business-process, 70 IT-application, 86 interface. Covers 50 in-scope flows across 9 cycles (P2P/O2C/R2R/FIN/WAR/INV/H2R/INC/ITG) and 40 in-scope apps. Scoping is a curated, tiered list (Tier 1 key financial systems such as FINANCE-HUB, ORDER-MGMT and WARRANTY-360 … Tier 3 ITGC-supporting such as IT-SERVICE), anchored by the 8 apps whose own `COMPLIANCE_REQUIREMENTS` already say SOX.
- **Control ID formats:** `SOX-ITGC-<AC01..PD01>-<APP>` (application ITGC), `SOX-<cycle>-<nnn>` (process control, numbered by flow name then task order) and `SOX-ITAC-IF-<APIID>` (interface control on a cross-application API that supports a controlled task).
- **Observations come from real data, not invented test results:** server patching/compliance/critical-vuln counts, weekly backups on DB servers, DB software known issues, upgrade windows (`NEXT_MAJOR_UPGRADE`), SaaS hosting (→ SOC 1 / CUEC carve-out), and APIs flagged "mapping required". Segregation-of-duties conflicts are detected from real task→actor assignments (e.g. AP Clerk enters invoices *and* verifies goods receipt; Warranty Salesman generates contracts *and* takes payment). **Scoping gap worth knowing:** several apps used by in-scope flows aren't in the application catalog (PARTS-INVENTORY, SUPPLIER-MGT, HR-CENTRAL, PARTS-ORDER, PRICE-MASTER, PARTS-CATALOG, RECALL-COMMAND). They're kept in scope with a reduced ITGC set and flagged as gaps.
- Control IDs are also stamped as `soxControlIds` on the components: 50 Diagrams and CanonicalData (56 Applications, 86 APIs, 1,026 Servers, 123 Software). This is a new optional schema field on both models. Task-level linkage stays in `SoxControl.anchors.taskKeys` (`diagramId|normalized task name`), *not* on `Diagram.tasks[]`, because `PUT /diagrams/:id` rebuilds tasks from XML and would wipe it.
- New route [server/routes/soxControls.js](server/routes/soxControls.js) at `/api/sox-controls`: list with filters, `/:controlId`, and `/for-diagram/:id` (returns `diagramControls` / `byTaskName` / `byApplicationName`).
- `BpmnEditor.tsx` fetches controls itself per diagramId (composite sections too, mapping `stack_N_` element-id prefixes to their section's diagram) behind a new `showSoxControls` prop that defaults to `showProperties`. It shows a purple shield with a count on tasks (red ring if any control is high audit risk), on application rows (ITGCs) and on the title banner ("SOX n", flow-level review control). Clicking any of them opens a SOX details column that sits over the properties panel, expands it if collapsed and widens it to at least 400px. Cards expand to show activity, objective, risk, assertions, accounts, owner, observations, test procedure, sample size, scope (apps/APIs/servers/DBs) and clickable related-control chips (fetched by id if not on screen). No App.tsx change was needed.
- Verified live via `browser-automation` on "Warranty Contract Execution": the title badge, 4 task shields and 11 app shields render, and all three open the panel with real data. One fix came out of a screenshot: the panel was semi-transparent over the properties panel. `tsc --noEmit`: same 5 pre-existing baseline errors. Not committed.

### 2026-09-27 (5) — Optimizer proposals highlighted directly on the What-If canvas
- User asked for the What-If (bottom) canvas to redraw with the Process Optimizer's proposed changes highlighted on the diagram itself, not just described in the drawer.
- Had to establish a real link back to canvas elements first: confirmed `Diagram.tasks[]._id` (what `get_business_flow`'s tool output calls `taskId`, and what the agent echoes back in `taskDiff` entries) has **no relationship** to the actual `bpmn:task` XML element's own `id` attribute — `extractTasks()` in [diagrams.js](server/routes/diagrams.js) builds task subdocuments from parsed XML without ever preserving the element id, so Mongoose just assigns each one a fresh ObjectId. Task **name** is the only reliable link, same reason the existing Jira-impact overlays (`impactByApplicationName`) already match by name, not id.
- Added a new `optimizerFindingByTaskName`/`onOptimizerFindingClick` prop pair to [BpmnEditor.tsx](client/src/components/BpmnEditor.tsx), keyed by normalized task name, plus a `renderOptimizerOverlays()` function that's a close sibling of the existing `renderImpactOverlays()` — same remove-then-add-per-task loop, same bpmn-js `overlays.add()` API, wired into the same three re-render points (post-command-stack-change, post-XML-import, and a dedicated `useEffect` keyed on the prop). Made the badge deliberately louder than the small Jira count-badge — a colored, labeled pill (red "✕ Remove", blue "⇄ Retarget", green "+ Add", gray "✎ Rename") rather than just a number, since highlighting *is* the point here rather than a secondary signal. Exported a new minimal `OptimizerFindingLike` type, same pattern as the existing `ImpactIssueLike`.
- `QuantitativeModeling.tsx` builds this map from `proposal.taskDiff` (memoized, keyed by normalized `taskName`) and passes it — together with a click handler that opens the same result drawer — only to the What-If `ComparisonPanel`, never Baseline, matching "the bottom diagram" from the request.
- Verified live via `browser-automation` against the real "Witness and Verify Signature" finding from the earlier live agent run: queried the rendered DOM directly (screenshots didn't have the flagged task in frame) and confirmed the badge exists with the exact real reason text as its tooltip and the correct red background (`rgb(245, 34, 45)`) for a `remove` op. `tsc --noEmit`: same 5 pre-existing baseline errors, nothing new. Not committed.

### 2026-09-27 (7) — Backfilled Feature Dev Cost coverage (no per-app cap)
- User asked why "Lost Sales Recovery" showed $0 cost in Quantitative Modeling. Root cause: `scripts/seed_application_feature_dev_costs.js` (pre-existing, not from today) caps how many (flow, task) lineage contexts it seeds per application at `MAX_CONTEXTS_PER_APP = 5` — a deliberate size limit from whenever it was first run. This flow's only application, CRM-360, had all 5 of its slots already claimed by 3 other flows (Customer Warranty Interest Qualification, Warranty Customer Onboarding & Documentation, Digital Lead Capture & Qualification) before the original seeding run ever reached Lost Sales Recovery's 6 tasks — a coverage gap, not a "this flow really costs nothing" result.
- Re-ran the same script with `--max-contexts-per-app=1000` (effectively uncapped — checked first via `--dry-run` that this wouldn't blow up in size: 760 total lineage contexts across 73 applications, 285 already seeded, 475 new). Script is idempotent (unique-indexed combined key, skips existing) so this was safe to just re-run rather than needing a separate backfill path — existing data untouched, 475 new combined-key documents + 4,763 new feature entries created.
- Verified: Lost Sales Recovery now has all 6 of its tasks covered (CRM-360, $1.07M-$2.59M each across 2021-2025) and `GET /api/dashboard/feature-cost-3d` returns real 2025 data for it ($2,633,000 total) — Quantitative Modeling's Cost gauge for this flow will show real numbers instead of $0 now. Not committed (this is a data change, not code — nothing to commit besides the CLAUDE.md note).

### 2026-09-27 (6) — Made What-If cost task-aware (security/defect/Jira explained, not changed)
- User expected the gauges to improve when they manually apply a proposed change (e.g. delete "Witness and Verify Signature") on the What-If canvas. Investigated whether that would actually happen for the real "Warranty Contract Execution" proposal from earlier — it wouldn't have, for a real reason worth recording: all 4 gauges are computed from the *set of applications* currently in use across the whole flow, not per-task, and DEALER-NET (the app "Witness and Verify Signature" uses) is also used by 2 other tasks in the same flow ("Select Payment Method", "Manager Final Review & Approval") — so removing just this one task would never drop DEALER-NET out of the set, and every gauge is computed per-application.
- **Cost was fixable and worth fixing**: confirmed `ApplicationFeatureDevCost` documents already have a real, unique-indexed `task` field per (domain, subdomain, businessFlow, task, application) — genuine per-task granularity that `GET /api/dashboard/feature-cost-3d` was discarding by grouping only on `businessFlow|application|year|quarter` (not `task`). Added `task` to that route's projection/grouping/output, to `FeatureCostPoint` (client type), and rewrote `computeAggregateCost` in [quantitativeModel.ts](client/src/utils/quantitativeModel.ts) to take the live per-task app list (`CostTaskEntry[]`, from `getTaskApplications()` — already fetched every edit, previously flattened away) and filter cost points by (task, application) pairs actually present, not just application names. `QuantitativeModeling.tsx` now tracks `baselineTaskApps`/`liveTaskApps` alongside the existing flat app-name arrays.
- **Proved the fix with real data**, not just code review (bpmn-js canvas automation stayed unreliable all session — a delete+click simulation actually corrupted the live DOM mid-test rather than cleanly deleting, so verification moved to isolated logic testing instead): baseline 2025 cost for this flow is $2,000,500. Removing "Witness and Verify Signature" (DEALER-NET, genuinely $0 tracked spend) correctly still shows $2,000,500 under the new model — an honest result, not a bug. Removing a *different* real task, "Submit Contract to VSC Administrator" (VSC-ADMIN, same app as 2 other still-present tasks), now correctly drops to $1,345,500 — a real $655K reduction the old app-set-only model would have shown as *zero change*, which was the actual bug.
- **Security risk, defect risk, and Jira Activity were left as-is, deliberately, not overlooked**: these are inherently application-level properties (a server/software fleet's risk profile, or Jira's issue backlog) that don't have a "per-task" attribution anywhere in the data model — Jira in particular was designed with a "Task" custom field in mind back on 2026-09-14 but that field was never actually wired (only Business Process Flow/Application/API field IDs exist in `.env`). Faking a task-level split for these (e.g. weighting by how many tasks reference an app) would show a number that isn't a real risk/backlog reduction — explained this to the user rather than building a misleading number. Adding real Jira task-level attribution would need a new custom field set up on their actual Jira instance first.
- `tsc --noEmit`: same 5 pre-existing baseline errors, nothing new. Not committed.

### 2026-09-27 (4) — Root-caused and fixed "diagrams don't display" in Quantitative Modeling
- User reported the Quantitative Modeling screen not showing diagrams after selecting a flow. Root-caused to **two separate, compounding bugs**, both now fixed and verified live via `browser-automation`.
- **Bug 1 (real, small, first hit)**: `getDiagram(id)` (in [client/src/api.ts](client/src/api.ts)) has no per-request neighborhood scoping of its own — it relies on the shared axios instance's global `x-neighborhood-name` default. Quantitative Modeling's sidebar lists flows from every neighborhood at once (`getDiagramsForNeighborhood('__all__')`), so that global default doesn't necessarily match the diagram just clicked — confirmed directly via curl (same request 404s with no header, 200s with `x-neighborhood-name: LLM AMI`). Fixed in `QuantitativeModeling.tsx`'s `selectDiagram` by calling `setApiNeighborhoodScope()` before AND after the fetch (using the sidebar meta's `neighborhoodName` first, then the fetched diagram's own, as a safety net) — the exact same pattern `App.tsx`'s `onToggleDiagram` already uses for the main Diagrams tab; `getDiagram` itself was never touched.
- **Bug 2 (real, large, found while chasing why the fix was still hard to verify)**: isolated MongoDB query timing (bypassing the app/browser entirely) showed two [dashboard.js](server/routes/dashboard.js) routes — `business-flow-security-risk` and `business-flow-defect-risk` — taking **90+ seconds each (one measured at 2m30s)**, because their shared context loader fetched the ENTIRE Servers (3,630 docs) and Software (16,984 docs) CanonicalData collections in full just to evaluate a handful of boolean fields per row. Confirmed the underlying connection is transfer-bound, not scan-bound (latency scaled ~linearly with result size: Applications 95→3.3s, APIs 763→5.3s, Servers 3,630→55s, Software 16,984→152s). Compounded by the default outer tab ("Analytics" → the big `Dashboard.tsx`) firing both routes on every login, React StrictMode doubling every effect in dev mode, and nothing aborting in-flight requests on tab-unmount — the two multi-minute requests plus their StrictMode duplicates clogged the browser's per-origin connection pool, so *any* later request (including the now-fixed diagram fetch) could queue for minutes behind them.
- **Fix**: rewrote both routes (plus the pre-existing `/application-risk` route, which had the identical full-fleet-fetch pattern a third time) to push the exact same trigger-function logic (`isServerAtRisk`/`isServerDefectRisk`/`isSoftwareAtRisk`/`isSoftwareDefectRisk`, left completely unchanged) into a MongoDB aggregation pipeline, grouped straight to `Map<appId, {count, atRiskSecurityCount, atRiskDefectCount}>` — the server now returns ~95 tiny summary rows instead of ~20,600 full documents. New `loadAssetRiskAggregatesByApp()` (5-minute TTL cache, since both routes and `/application-risk` want the same numbers within moments of each other) and `fkAppIdFieldExpr()`/`excelDateAggExpr()` helpers using `$getField` (required because the FK field's name contains a literal "." , which breaks normal Mongo dot-path addressing) and `$toDate` on Excel-serial numbers. Split the old `loadSecurityRiskContext()` into `loadFlowAppMap()` (cheap, unchanged) + a new `loadAssetDetailsForApps(appIds)` for the two `/apps` detail routes, which still need real per-record fields for display — that's now a `$match` scoped to just the flow's own handful of apps (via `$expr`+`$getField`+`$in`) instead of the whole fleet, so the original per-record JS trigger/summary functions keep running completely unchanged, just on a far smaller, correctly-targeted result set.
- **Result, measured end-to-end via curl**: `business-flow-security-risk`/`business-flow-defect-risk`/`application-risk` went from 90s+ (often timing out entirely) to a consistent **~3.2s** each — the remaining time is `loadFlowAppMap`'s own (uncached, unchanged) Component+Applications fetch, not the asset risk computation anymore. **Correctness validated**, not just assumed: `application-risk`'s WARRANTY-SALES entry came back byte-for-byte identical to the value captured earlier this session (`assetCount:35, atRiskCountSecurity:20, atRiskCountDefect:9`) before any of today's changes; spot-checked several individual at-risk servers returned by both `/apps` detail routes against their raw field values to confirm each one genuinely satisfies its trigger condition (patching status, compliance status, warranty+firmware combination, CPU overutilization, warranty+weekly-backup combination).
- Verified the original complaint is actually resolved, not just the isolated routes: fresh login → Quantitative Modeling → search → select "Warranty Contract Execution" → both Baseline and What-If BPMN canvases render (`djsContainers: 2`), gauges show real numbers, "Optimizer result [1]" / "Re-run optimizer" both present. `tsc --noEmit`: same 5 pre-existing baseline errors. Not committed.

### 2026-09-27 (3) — Process Optimizer wired into Quantitative Modeling
- User asked for a user-initiated control on Quantitative Modeling to run the currently selected flow through the Process Optimizer, rather than only via curl/the raw API. Added a header toolbar control (not the live what-if edit — "the selected business flow" reads as the saved diagram, same as the Baseline panel, so it posts `selectedDiagramId` regardless of any in-progress unsaved what-if edit) plus a result Drawer.
- New [client/src/components/ProcessOptimizerDrawer.tsx](client/src/components/ProcessOptimizerDrawer.tsx): renders one `ProcessOptimizationProposal` — confidence/model/timestamp tags, summary, rationale bullets, a card per taskDiff entry (op badge — remove/retarget_application/add/rename, each a distinct color — task name, actor, reason), the agent's own rough projected-impact deltas if non-zero, and a collapsed "agent's investigation" section listing the full `toolCallLog` (tool + args per call) for transparency. Always states plainly that nothing on the canvas has changed — advisory only.
- `QuantitativeModeling.tsx` changes: `selectDiagram` now also fires an independent, best-effort `getProcessOptimizerProposals(diagramId)` fetch (mirrors the reference-data fetches' already-established "don't block the canvas on this" pattern) so re-selecting a previously-analyzed flow shows its last result immediately, no re-run needed. New header controls: "Optimizer result" (badge = finding count, opens the drawer — only shown once a proposal exists) and "Run Process Optimizer" / "Re-run optimizer" (posts to `/api/process-optimizer/analyze/:id`, `loading` state on the button since this is a real 1-3 minute call with no artificial timeout override — the shared `api` axios instance already has none set). An inline `Alert` explains the wait while it's running.
- New types (`ProcessOptimizationProposal`, `ProcessOptimizerTaskDiffEntry`, `ProcessOptimizerProjectedImpact`, `ProcessOptimizerToolCall`) in [types.ts](client/src/types.ts); `runProcessOptimizerAnalysis`/`getProcessOptimizerProposals` in [api.ts](client/src/api.ts). No server changes needed — the routes from Phase 2 already covered this exactly.
- Verified live via `browser-automation`, real data throughout (no mocks): selected "Warranty Contract Execution" (already analyzed in the earlier live-run entry below), confirmed both "Optimizer result [1]" and "Re-run optimizer" render, clicked through to the drawer and confirmed it shows the exact real proposal (62% confidence, claude-sonnet-5, full summary text). One pre-existing, unrelated snag hit along the way and worth remembering: `getDiagramsForNeighborhood('__all__')` (the sidebar's flow list) is genuinely slow on this connection — 19-35s observed directly via curl and in-browser, not a hang, just slow — several automation attempts timed out at 30-60s before a long-enough wait confirmed it always does resolve. Nothing about this session's changes caused or fixed that; flagged here in case a future session decides it's worth paginating/optimizing. `tsc --noEmit`: same 5 pre-existing baseline errors, nothing new. Not committed.

### 2026-09-27 (2) — Process Optimizer: first real live run
- User supplied a real `ANTHROPIC_API_KEY`; added it to `server/.env`, restarted, and ran `POST /api/process-optimizer/analyze/:id` for real against "Warranty Contract Execution" (`claude-sonnet-5`, ~3 min, 20 real tool calls).
- Result was genuinely good, not a rubber stamp: correctly rejected duplicate_functionality on 4 investigated candidates (recognized `find_overlapping_apis` was only surfacing sibling tasks within the same flow, not real cross-application duplicates) and found one real redundant_process_step — "Witness and Verify Signature" (DEALER-NET) immediately following "Customer Signs Contract Electronically" (DIGITAL-RETAIL, whose e-sign API already provides cryptographic verification/audit trail) — backed by a real corroborating signal it pulled itself: `get_feature_cost` shows $0 of this flow's $8.03M tracked spend going to DEALER-NET/WARRANTY-SALES, i.e. nobody's actively investing in that manual step. Confidence 62. Full 20-call tool audit trail persisted in `toolCallLog` on the saved proposal, as designed.
- Phase 1+2 both now confirmed working end-to-end for real, not just structurally. Next: the review UI (Phase 3) and, if wanted, the background sweep across all 111 flows (Phase 4). Cost note for future runs: this single-flow analysis used a moderate number of round trips (20 tool calls + conversation growth per Claude's tool-use loop) — worth keeping an eye on spend before running a full-landscape sweep. Not committed (the .env key change is gitignored and never touched git).

### 2026-09-27 — Per-domain trend charts on the Heat Map
- User asked for each domain on the Process Change Heat Map to have its own trend chart, sorted by criticality. Kept the existing whole-landscape "Trend" chart at the top and added a smaller per-domain one inside each domain section, right above that domain's tile grid — reusing the domain-group order that already existed for the tiles (`groups`, sorted by worst rag then max jeopardy ratio), so "sorted by criticality" came for free rather than needing new sort logic.
- [server/models/ProcessChangeSnapshot.js](server/models/ProcessChangeSnapshot.js) gained a `byDomain: [{domain, totalFlows, redCount, amberCount, greenCount}]` array alongside the existing aggregate counts (additive, not a replacement — the global chart still reads the top-level fields). [server/routes/processChangeRadar.js](server/routes/processChangeRadar.js)'s `POST /snapshot` explicitly destructures and sanitizes `byDomain` the same way it already did for the other fields (it's a real allowlist, not a schema-less passthrough, so this needed an explicit change, not just a model change).
- [ProcessChangeTrendChart.tsx](client/src/components/ProcessChangeTrendChart.tsx) gained optional `domain`/`height`/`showLegend` props — one component now serves both the big aggregate chart (no `domain` prop, reads top-level counts) and the small per-domain ones (reads that day's `byDomain` entry; a history row from before this field existed just has no entry for a domain, shown as "no data" via the existing empty state rather than a false zero).
- [ProcessChangeHeatMap.tsx](client/src/components/ProcessChangeHeatMap.tsx)'s `load()` now also computes the per-domain rag breakdown inline from `computedFlows` (not from the `groups` memo, which wouldn't have re-derived yet in the same tick) and includes it in the posted snapshot. Added a small worst-rag color dot next to each domain's name in the section header, next to the existing flow count.
- Verified live via `browser-automation`: logged in, opened the Heat Map tab, confirmed real data (72 flows, 12 critical/38 amber/22 green) and the per-domain chart under "Sales & Distribution" (correctly sorted first — it has red flows) showing the expected "only one day recorded" state, since `byDomain` history naturally starts accumulating only from today forward. `tsc --noEmit`: same 5 pre-existing unrelated baseline errors, nothing new. Not committed.

### 2026-09-26 (4) — Process Optimizer agent switched to Anthropic
- User asked about OpenAI API cost, then separately confirmed a Claude Pro subscription does NOT include API access/billing (verified via web search — Pro and the Claude API/console are billed entirely separately) and asked to switch the agent to Anthropic instead, once they get a console.anthropic.com API key.
- Rewrote [server/services/processOptimizerAgent.js](server/services/processOptimizerAgent.js) from OpenAI's Chat Completions tool-calling shape to Anthropic's Messages API tool-use shape: `system` is a top-level param (not a message), the model's turn comes back as a `content` block array (`text` + `tool_use` blocks, check `stop_reason`/block presence instead of `message.tool_calls`), and tool results go back as a `user`-role message with `tool_result` content blocks (not `role: 'tool'`). Added `@anthropic-ai/sdk`; the `openai` dependency stays — `capabilityMatcher.js` (the separate, pre-existing TMF capability-matching feature) still uses it, untouched.
- Tool-schema conversion (zod raw shape → JSON schema via zod v4's native `z.toJSONSchema`, from Phase 2) needed no changes — it's a plain JSON Schema either way; Anthropic's `input_schema` just takes it directly (stripped the `$schema` key for cleanliness). One shared [mcp/toolRegistry.js](server/mcp/toolRegistry.js) now feeds all three consumers: MCP server, and (twice, differently shaped) the agent.
- Config guard renamed `OPENAI_NOT_CONFIGURED` → `ANTHROPIC_NOT_CONFIGURED` (env var `ANTHROPIC_API_KEY`, model override `PROCESS_OPTIMIZER_MODEL` defaulting to `claude-sonnet-5`), placeholders added to `server/.env`. Re-verified the same way as Phase 2 without a real key: syntax-checked, confirmed `/api/process-optimizer/analyze/:id` now returns the new `400 ANTHROPIC_NOT_CONFIGURED` shape. **Still not run for real** — waiting on the user's own Anthropic API key. Not committed.

### 2026-09-26 (3) — Process Optimizer agent, Phase 2
- Built the actual agent loop: [server/services/processOptimizerAgent.js](server/services/processOptimizerAgent.js) — `analyzeBusinessFlow(diagramId)` runs an OpenAI (`gpt-4o`, function-calling, up to 25 iterations) ReAct-style loop over the exact same tool set Phase 1's MCP server exposes. Refactored the 9 tool definitions (name/description/zod schema/handler) out of `mcp/server.js` into a single shared [mcp/toolRegistry.js](server/mcp/toolRegistry.js) so the MCP server and the embedded agent both consume one source of truth — the agent calls the handlers directly in-process (no reason to round-trip through stdio for code in the same repo; MCP stays the interface for external clients only).
- Schema-conversion snag caught immediately by testing before building on it: added `zod-to-json-schema` first (the usual choice), but it silently produced an EMPTY schema (`{}`) — it doesn't understand zod v4's internal schema representation (built for v3's `_def` shape) and the MCP SDK itself pulls in zod v4. Removed that dependency; zod v4 ships its own native `z.toJSONSchema()`, which produces a correct schema (verified `required`/`properties`/nested-object cases directly before trusting it).
- System prompt keeps the same category scoping from the design proposal (duplicate_functionality + redundant_process_step only; server consolidation stays out of scope, that's the Ledger's job) and explicitly never gives the agent a tool to read the seeded `EfficiencyFinding` collection — reserved as a hidden eval set. The agent must call `save_optimization_proposal` exactly once at the end (even with an empty taskDiff, to document "reviewed, nothing found") rather than just describing findings in prose; a one-time nudge message handles the case where the model tries to stop without calling it.
- Defensive design in the loop: when the model calls `save_optimization_proposal`, the orchestrator overwrites whatever `diagramId`/`diagramName`/`businessFlow` the model supplied with the values already fetched at the start (never trust the model not to hallucinate an id), and injects the full `toolCallLog` + model name itself — the model was never asked to report its own call history. Added `toolCallLog`/`model` fields to [ProcessOptimizationProposal.js](server/models/ProcessOptimizationProposal.js) for this audit trail.
- New routes in [server/routes/processOptimizer.js](server/routes/processOptimizer.js) (mounted at `/api/process-optimizer`, session-guarded like everything else): `POST /analyze/:diagramId` (on-demand trigger, per the user's phase-1 choice — runs synchronously, can take a while), `GET /proposals` (optionally `?diagramId=`), `GET /proposals/:id`.
- Verified everything reachable without a real key: syntax-checked all new/changed files, confirmed `yarn dev`'s server picked up the new mount, hit `/proposals` for a real (empty) list, and confirmed `/analyze/:id` returns a clean `400 OPENAI_NOT_CONFIGURED` — same shape as the Jira `JIRA_NOT_CONFIGURED` pattern already established. **Not yet run for real**: `OPENAI_API_KEY` is still unset in `server/.env` — needed before the actual agent loop can be exercised against a live flow. Not committed.

### 2026-09-26 (2) — Process Optimizer MCP server, Phase 1
- Designed (with the user, as forked decisions) and started building an AI-agent feature that reads an existing business flow, discovers inefficiencies on its own (not by reading the seeded `EfficiencyFinding` data — that's reserved as a hidden eval set so the agent has to actually find things, not parrot the answer key), and proposes an alternative flow. Scoped it down first: only `duplicate_functionality` and `redundant_process_step` are flow-shaped (a diagram edit); `server_consolidation` stays an infrastructure-level advisory (the Rationalization Ledger already serves that), so the agent's proposed-alternative-diagram output only ever concerns the first two.
- User picked, from 3 forked questions: **(1)** a real standalone MCP server (not an embedded-only tool-loop) — reusable by Claude Desktop/Code independent of the automated bot; **(2)** OpenAI as the LLM vendor — matches [server/services/capabilityMatcher.js](server/services/capabilityMatcher.js), an existing-but-dormant two-prompt GPT-4o chain (BPMN → summary → TMF capability match) already in the codebase (openai@6.37.0 dependency, no `OPENAI_API_KEY` set yet, never appeared in a session log before today) that this feature now has real precedent from; **(3)** on-demand trigger only for the MVP (a background sweep across all 111 flows is a later phase).
- **Phase 1 built and verified today**: `server/mcp/` — a real MCP server (`@modelcontextprotocol/sdk` + `zod`, both newly added deps) exposing 9 tools over stdio: 8 read tools (`list_business_flows`, `get_business_flow`, `get_application_profile`, `search_apis`, `find_overlapping_apis`, `search_servers`, `get_feature_cost`, `get_jira_activity`) and 1 write tool (`save_optimization_proposal`). Deliberate design discipline: every tool is a thin wrapper — most (`get_business_flow`, `get_application_profile`, `get_feature_cost`, `get_jira_activity`, `list_business_flows`) proxy over HTTP to the already-running Express API via a small internal client ([mcp/apiClient.js](server/mcp/apiClient.js), logs in once as a `process-optimizer-agent` service user and reuses the session cookie); only `search_apis`/`find_overlapping_apis`/`search_servers` query `CanonicalData` directly, since no existing route returns the raw API/Server catalogs. `find_overlapping_apis` reuses the exact domain+API-type grouping from `seed_efficiency_findings.js`, factored into a new shared [server/services/apiOverlap.js](server/services/apiOverlap.js) — the deterministic pre-filter an agent calls instead of brute-forcing 763×763 API pairs itself.
- New [server/models/ProcessOptimizationProposal.js](server/models/ProcessOptimizationProposal.js): `save_optimization_proposal` is the *only* write path, and it never touches the live `Diagram` — proposals persist separately (status proposed/accepted/rejected) for human review. Accepting one, whenever that review UI gets built, would be the first real use of `Diagram.version`/`changeHistory`, which have existed unused since early in this project.
- Two real bugs caught and fixed while smoke-testing over the actual MCP protocol (not just calling the underlying functions directly — this is what surfaced both): **(1)** the MCP SDK's stdio client transport only inherits a curated env-var allowlist by default (a deliberate security default, documented in the SDK itself) — too little for a Node child process reaching out over HTTP in practice; fixed by passing `env: process.env` explicitly when spawning, and left a comment noting any real MCP client config for this server needs to do the same. **(2)** `list_business_flows` came back empty even for known flow names — `Diagram` documents live under `neighborhoodName: 'LLM AMI'` (confirmed via direct Mongo query — there's exactly one distinct value), not `'System Components'` (that's `CanonicalData`'s separate scope), and the existing diagrams routes require an `x-neighborhood-name` header or they silently return zero rows (`buildNeighborhoodFilter` only matches null/empty when the header's absent) — the same header `client/src/api.ts` already sets from the UI's selected model. Fixed by adding that header (`MCP_NEIGHBORHOOD_NAME` env override, default `'LLM AMI'`) to every `apiClient.js` request.
- Verified end-to-end over the real protocol via [server/mcp/smoke_test.js](server/mcp/smoke_test.js) (a real `@modelcontextprotocol/sdk` `Client` + `StdioClientTransport` spawning the server, not a direct function call) — all 9 tools called with real arguments against live data: found "Warranty Contract Execution" and 4 sibling flows by name search, pulled its full task list, got WARRANTY-SALES's real risk profile, found 3 ranked candidate APIs overlapping a Finance & Insurance Task Support API in 2 other applications, found the 5 lowest-utilization servers (15-25% avg), pulled real Feature Dev Cost ($8.03M across 4 apps) and real live Jira activity (58 issues, 5 overdue) for that flow, and wrote + deleted a test proposal record. `npm run mcp:smoke-test` reruns this anytime.
- **Not yet built** (later phases, per the plan): the actual agent loop (OpenAI function-calling over these tools, producing a structured task-diff + rationale), the review UI (dual-`BpmnEditor` + `SpeedometerGauge` reuse from Quantitative Modeling), and the background-sweep trigger. `OPENAI_API_KEY` is still not set in `server/.env` — needed before the agent loop phase can run for real. Not committed.

### 2026-09-26
- Seeded a new `EfficiencyFinding` collection ([server/models/EfficiencyFinding.js](server/models/EfficiencyFinding.js)) recording randomized-but-grounded "inefficiency" findings across 3 categories, per user request: 107 `duplicate_functionality` (pairs of APIs, in different applications, sharing the same business domain + API type — grouped from the real Endpoint Qualifier/API Type Aggregate fields in CanonicalData; used APIs rather than "databases" literally since the Databases componentType/collection is empty in this dataset), 27 `redundant_process_step` (one flagged task per randomly-selected Diagram, with a templated elimination rationale), and 617 `server_consolidation` (the lowest-avg-utilization 17% of all 3630 Server CanonicalData rows — `(CPU_UTIL_AVG_PCT+MEMORY_UTIL_AVG_PCT)/2` — each paired with a same-role survivor as a consolidation target, or the nearest available role when a server's own role has too few members to leave a same-role survivor, e.g. the 3-total "Backup Server" role).
- Generator script: [server/scripts/seed_efficiency_findings.js](server/scripts/seed_efficiency_findings.js) — deterministic seeded RNG (same pattern as `seed_application_feature_dev_costs.js`), `--dry-run`/`--no-clear`/`--seed=` flags, clears+regenerates by default (collection has no other writer yet). Verified exact target counts (107/27/617) via `--dry-run` before writing anything, then ran for real: 751 docs inserted, ~$26.75M total estimated annual savings across all findings combined.
- **Bug caught and fixed before this note was written**: the server_consolidation description text unconditionally said "same role" for the consolidation target even on the fallback path (used when a retiring server's own role has zero surviving members left of that role) — fixed by tracking `sameRoleTarget` and only asserting "same role" when actually true, otherwise naming the target's real role. Re-ran after the fix; spot-checked the 9 affected cross-role findings render correctly.
- Purely a data-layer deliverable per the request ("create new data documents... keep a record of the details") — no new route or UI was added; the collection is queryable directly (`category`/`status`/`batchId` indexed) if/when a report screen is requested later. Not yet committed.

### 2026-09-25 (3)
- Built **Quantitative Modeling** (new outer tab, `ExperimentOutlined` icon, next to Process Change Heat Map): a what-if sandbox — pick a flow (search + domain-grouped tile sidebar, own lightweight implementation rather than reusing `DiagramBrowser`, whose API is shaped around the Diagrams tab's multi-select composite canvas), and it renders two side-by-side canvases of that same flow — left read-only baseline, right live-editable — each with 4 speedometer gauges (Cost, Security Risk, Defect Risk, Jira Activity) above the canvas. Both panels start with identical gauge readings; editing the right canvas (add/remove tasks, change which application a task uses) recomputes *only* its own gauges in real time, so the on-screen delta between the two panels is the direct answer to "what does this change cost/risk."
- Spent real research effort (via a research subagent) up front mapping what cost/risk/Jira data already exists before writing anything, then checked back with the user on two genuinely consequential forks rather than guessing: **which cost dataset** (Feature Dev Cost — per business-flow×app×year, already fully client-fetchable — vs. Annual Op/Dev/Total Cost — per-app×year, coarser, not app-exclusive to one flow, needs a new endpoint) and **which risk model** (the Dashboard's own real breach/failure-probability formula vs. an already-client-available but different "regulatory exposure" score). User picked Feature Dev Cost, and the real risk model with defect/security kept independently computed (confirmed this was already true regardless — they use different trigger conditions under the hood).
- New `GET /api/dashboard/application-risk` in [dashboard.js](server/routes/dashboard.js): returns per-application `{assetCount, atRiskCountSecurity, atRiskCountDefect, internetFacing, securitySeverityRank, defectCriticalityRank}` for every app in the System Components neighborhood — the same trigger functions (`isServerAtRisk`, `applicationSeverityRank`, etc.) the existing `business-flow-security-risk`/`business-flow-defect-risk` routes use, just exposing the raw per-app ingredients instead of a flow-lineage-baked rollup, so the client can re-aggregate over *any* app-name set (including a live, unsaved diagram edit with no lineage data of its own). Verified the join key works before writing any aggregation: confirmed directly against Mongo that `CanonicalData` "Applications" rows' `primaryKey`/`APP_ACRONYM` *is* the exact string a `Diagram.tasks[].applications[].name` stores (e.g. both "WARRANTY-SALES"), and `APP_ID Qualifier` equals the separate `ReferenceData` Application's `correlationId` — two independently-built app catalogs that happen to share IDs, evidently from one seeding pass.
- New [client/src/utils/quantitativeModel.ts](client/src/utils/quantitativeModel.ts): pure aggregation functions (`computeAggregateSecurityRisk`/`computeAggregateDefectRisk` re-implementing the server's exact probability/severity formula client-side; `computeAggregateCost` filtering Feature Dev Cost points by flow+app-name-set+year; `computeLiveJiraActivity` mirroring `processChangeRadar.js`'s own issue-matching — business-flow-sourced issues stay in the count regardless of task edits, application-sourced issues track the live app set) — all pure, React-independent, safe to re-run on every debounced edit.
- `BpmnEditor.tsx` gained a `getTaskApplications()` handle method (reads live off `elementRegistry`, no save/XML round-trip) — the one new capability needed to make "live" real; wired to the edit panel's `onDirty` (fires on every `commandStack.changed`, debounced 400ms).
- New [SpeedometerGauge.tsx](client/src/components/SpeedometerGauge.tsx) using Plotly's native `indicator` (`gauge+number+delta`) trace — already a project dependency (`react-plotly.js`), so no new library. Delta mode shows red-for-worse/green-for-better vs. the baseline on the edit panel only; both panels' matching gauge share one fixed axis max (computed once from the baseline reading) so they stay visually comparable as the live needle moves.
- **Known, deliberately-accepted limitation**: `readOnly` on `BpmnEditor` still doesn't make the underlying bpmn-js Modeler non-interactive (same pre-existing gap noted for Process Change Radar back on 2026-09-14) — the baseline canvas could technically still be dragged. Judged low-risk *specifically for this feature* because the baseline gauges are computed once from the freshly-fetched server record, not re-read from the left editor's live state, so stray canvas fiddling can't skew the numbers, only the drawing cosmetically.
- Caught one real bug via live browser testing before calling this done: the sidebar's diagram list was gated on a combined `loadingDiagrams || refLoading` flag, so it kept spinning (with no visible reason) until the *unrelated*, sometimes-slow live-Jira reference fetch also finished — unnecessarily blocking flow selection on something that has nothing to do with populating the list. Split them; sidebar now gates on `loadingDiagrams` alone.
- Verified end-to-end against live data via `browser-automation`: selected "Battery Replacement Service," confirmed both panels' four gauges render **identical** baseline readings by extracting the actual rendered Plotly text (`$930k` / `9%` / `4%` / `39 issues`, matching on both sides) rather than eyeballing a screenshot — session's image-attachment budget was exhausted by this point, so numeric DOM extraction stood in for a visual check. Did not attempt to automate a real bpmn-js canvas edit (drag/delete a task) to verify the live-recompute path visually — bpmn-js canvas interactions have proven unreliable to script reliably all session; the wiring (`onDirty` → `getTaskApplications()` → recompute) reuses already-proven-reliable primitives instead.
- `tsc --noEmit`: same pre-existing unrelated baseline errors all week, none new. Not committed.

### 2026-09-25 (2) — data fix, not code
- User reported selecting "Warranty Contract Execution" in the Diagrams tab showed 3 flows. Root-caused (not a filtering/UI bug): one of its two DB records, mislabeled `name: "Vehicle Data Analytics"` (22 tasks vs. the other's clean 11), turned out to be **three separate flows merged into one saved diagram** — its element/lane IDs were literally prefixed `stack_1_`/`stack_2_`, this app's own internal naming for the multi-select composite canvas (`composeStackedDiagramXml`). At some point that transient stacked *view* got persisted as a real diagram instead of staying display-only: base layer (lanes Warranty Salesman/Customer/Manager, genuinely warranty-related) + `stack_1_` (Customer/System/Delivery Agent, a delivery flow) + `stack_2_` (System/Data Analyst — source of the stray "Vehicle Data Analytics" name).
- Checked whether this was systemic: 3 other flow names have duplicate diagram records too (Prototype Vehicle Build/Dealer Staff Training Program/Customer Complaint Resolution, 4 each), but confirmed those are legitimate intentional variant copies (matching task counts, sensible "(Variant 1)/(Variant 2)" names, **no** `stack_` prefixes in their XML) — this corruption was isolated to the one Warranty Contract Execution record.
- Deleted the corrupted record (`_id 6a71367dbb42b57871f0e359`) via `DELETE /api/diagrams/:id`, **deliberately without** `cascadeComponent=true` — that flag deletes the shared "Business Process Flow" catalog row by flow *name*, and since both records shared the name, cascading would have wiped the catalog entry out from under the clean diagram being kept. Verified after: 111→110 diagrams total, exactly 1 match for "Warranty Contract Execution" now (the clean 11-task record).
- Diagnosis required real browser reproduction attempts (DiagramBrowser's filter dropdowns/list aren't in the accessibility tree — plain divs, no ARIA roles — several automation attempts came back empty before switching to reading the DOM/XML directly) before landing on the actual cause by inspecting the suspect diagram's raw XML.
- No code changes this entry — purely a one-off data cleanup. Worth knowing if another diagram someday shows the same "extra flows stacked in one canvas" symptom: check its XML for `stack_\d+_`-prefixed element IDs first, before assuming it's a UI bug.

### 2026-09-25
- Built **Process Change Heat Map** (new outer tab, next to Process Change Radar, `FireOutlined` icon): a grid of uniform tiles, one per business flow Process Change Radar has matched at least one Jira issue to, grouped by domain, colored red/amber/green by jeopardy. New [client/src/components/ProcessChangeHeatMap.tsx](client/src/components/ProcessChangeHeatMap.tsx). Factored the jeopardy classification (on-track/due-soon/overdue points → red/amber/green) out of [domainExposure.ts](client/src/utils/domainExposure.ts)'s domain-rollup-only `computeDomainExposure` into a shared `classifyIssues()`, plus a new `computeFlowExposure()` for the per-flow version, and centralized `RAG_COLOR`/`RAG_LABEL`/`RAG_TEXT_COLOR` there too (both this and [ChangeExposureBoard.tsx](client/src/components/ChangeExposureBoard.tsx) now import the same palette instead of each hardcoding its own copy).
- **Caught before shipping**: first pass colored tiles on a continuous green→amber→red gradient (0→0.5→1.0 stops), but the red *threshold* is `jeopardyRatio >= 0.15` — nowhere near the gradient's red end — so a flow the legend called "critical" could render as barely-tinted green. Screenshotted it, saw the mismatch, switched to flat categorical fill matching the legend exactly (a discrete rag judgment doesn't deserve a continuous ramp's implied precision anyway).
- Clicking a tile jumps to Process Change Radar with that *exact* flow selected, not just its domain — `ProcessChangeRadar.tsx` gained an `initialDiagramId` prop (checked before `initialDomainFilter` in the default-selection logic; both are one-time-read-on-mount, consistent with `destroyInactiveTabPane` always remounting fresh). App.tsx's `radarDiagramFocus`/`radarDomainFocus` clear together the moment the user leaves the Radar tab, so a later direct tab click never inherits a stale selection.
- Followed up same day: added a **trend chart above the heat map** — stacked area (on track/needs attention/critical, recharts `AreaChart`, already a project dependency) showing the flow-count trend over time. No cron job: new [server/models/ProcessChangeSnapshot.js](server/models/ProcessChangeSnapshot.js) (one row per UTC day, unique-indexed on `date`) is upserted by the heat map itself every time it's opened (`POST /api/process-change-radar/snapshot` in [processChangeRadar.js](server/routes/processChangeRadar.js), `GET .../history` reads it back, capped at 180 days) — a visit *is* the snapshot, same "fresh on open" philosophy as the rest of this feature family. The rag/points math is computed client-side and posted as-is; the route is a dumb store, not a second implementation of the jeopardy classification. New [ProcessChangeTrendChart.tsx](client/src/components/ProcessChangeTrendChart.tsx) shows a "come back tomorrow" empty state below 2 data points rather than rendering a degenerate one-point chart.
- **Major unrelated saga, same session, worth remembering**: spent most of the day debugging why Process Change Radar returned "Jira fields not found" despite the three custom fields (Business Process Flow/Impacted Applications/Impacted APIs) visibly existing and correctly scoped in Jira's admin UI. Root-caused to a genuine Jira Cloud platform bug — the fields' values were indexed and JQL-filterable (`cf[10079] is not EMPTY` correctly matched issues) but unretrievable through *any* REST path (`/field`, `/field/search` fully paginated, `editmeta`, direct issue fetch, even `fields=*all`) — confirmed identical across three separately-created API tokens, ruling out token/scope entirely. Added a `JIRA_*_FIELD_ID` override mechanism to [jiraClient.js](server/services/jiraClient.js) (bypasses by-name lookup when set) and a TTL on the previously-permanent field-name cache (a stale cache had been silently masking the live breakage for days — only surfaced once this session's repeated token-reload restarts forced a fresh lookup). Wrote up a detailed Atlassian support ticket with the full evidence trail — **then the underlying Jira bug appears to have resolved itself** partway through the session (same fields, same tokens, suddenly returning real data) — real overdue issues now exist (`overduePoints: 83` in today's first snapshot) where there were none before. Support ticket presumably no longer needed but wasn't filed either way; worth a sanity check if this recurs.
- Verified end-to-end against live data via `browser-automation` (had to `npx playwright install chromium` once, no binary present): heat map renders real counts matching a direct history-endpoint check exactly (`redCount:12, amberCount:39, greenCount:22, totalFlows:73`), tile click → Radar selection confirmed by screenshot (badge counts match between views), snapshot write confirmed via direct API call after a single tab visit.
- `tsc --noEmit`: same pre-existing unrelated baseline errors all week, one new one caught and fixed (recharts `Tooltip formatter` typing). Not committed.

### 2026-09-19
- Built a new top-level **Dashboard** tab (outer `Tabs` item `execDashboard` in [App.tsx](client/src/App.tsx), placed first/leftmost) whose first widget is a **Change Exposure Board**: one row per business domain, bar length = story points in flight, color = on-track/due-soon/overdue split, answering "is my area OK or do I need to act" at a glance for an exec audience. Followed a design mockup the user reacted to first (a standalone artifact at `https://claude.ai/artifact/RgvE52xvcRkrKE7aQzznNe`, built with the `dataviz`/`artifact-design` skills against a real Process Change Radar snapshot) — this session ported that design into the real app as live React/Tailwind, matching the app's own established styling (antd `Tag`/`Tooltip`, `RISK_COLORS`-family green/amber/red rather than the artifact's separate validated palette) instead of copying the artifact's CSS.
- New [client/src/utils/domainExposure.ts](client/src/utils/domainExposure.ts): `computeDomainExposure()`, a pure rollup of a `ProcessChangeRadarResponse` into per-domain `{totalPoints, onTrackPoints, dueSoon7Points, overduePoints, rag}` (rag = red if overdue points exist and jeopardy ratio ≥15%, amber if any overdue-or-due-soon, else green — jeopardy ratio weights due-in-≤7-days issues at half an overdue issue). Also relocated `normalizeDomainLabel` here from `ProcessChangeRadar.tsx` (the `&amp;`-vs-`&` domain-spelling fix from 2026-09-17) so both the board and the radar sidebar agree on what a "domain" is — `ProcessChangeRadar.tsx` now imports it instead of defining its own copy.
- New [client/src/components/ChangeExposureBoard.tsx](client/src/components/ChangeExposureBoard.tsx) (the widget: KPI strip + sorted stacked-bar-per-domain + table-view toggle, fetches its own fresh `getProcessChangeRadar()` independent of the Radar tab's own fetch) and [client/src/components/ExecutiveDashboard.tsx](client/src/components/ExecutiveDashboard.tsx) (the tab container — deliberately thin, just stacks widget `<section>`s, so a second widget later is a one-block addition, not a refactor).
- Click-through wiring: a domain row's `onSelectDomain` callback threads up to `App.tsx`'s new `handleDashboardDomainSelect`, which sets `radarDomainFocus` state and switches `activeOuterTab` to `'processChangeRadar'`; `ProcessChangeRadar.tsx` gained an `initialDomainFilter` prop that seeds its sidebar search box on mount (it already fully remounts on every tab visit via `destroyInactiveTabPane`, so a one-time `useState` initializer is sufficient — no effect needed) and its default-selection logic now prefers the top-ranked flow *within* that domain over the globally top-ranked one. `radarDomainFocus` is cleared via a `useEffect` the moment `activeOuterTab` leaves `'processChangeRadar'`, so a later *direct* click on that tab (not via the dashboard) doesn't inherit a stale filter from an earlier dashboard visit.
- Verified end-to-end against the live dev server + real Jira data via the `browser-automation` skill (had to `npx playwright install chromium` first — no browser binary was present): screenshotted the Dashboard tab rendering real numbers (700 pts in flight, 9/10 domains amber, matches the numbers independently verified via curl), then scripted a click on the "After-Sales & Service" bar and confirmed it landed on Process Change Radar with the search box reading "After-Sales & Service", the sidebar showing only that domain's 18 flows, and its top-ranked flow ("Warranty Claim Submission") auto-selected on the canvas.
- `tsc --noEmit`: same pre-existing unrelated errors as every prior session this week, none new. Not committed.

### 2026-09-17
- Found and fixed the actual cause of "no issue counts next to application names" from the 2026-09-16 entry below (that entry's client-side badge/highlight code was correct — the data feeding it was empty). Jira's now-real, configured instance (`server/.env` `JIRA_*` filled in since 2026-09-14) let this be verified directly: started `yarn dev`, logged in via `POST /api/auth/login` with a throwaway `userId` (no password required — auto-registers), and hit `/api/process-change-radar` and `/api/diagrams/:id` with curl.
- Root cause, in [server/routes/processChangeRadar.js](server/routes/processChangeRadar.js): Jira's "Impacted Applications" field stores `"Display Name (ACRONYM)"` (e.g. `"Extended Warranty & Protection Product Sales (WARRANTY-SALES)"`), but `Diagram.tasks[].applications[].name` stores just the acronym (`"WARRANTY-SALES"`) — confirmed by pulling a real diagram's tasks. `fanOutByName()` only indexed `issuesByApplicationName` under the normalized full Jira string, so `normalizeName("WARRANTY-SALES")` never matched — every application-level lookup silently returned zero issues. The diagram still showed up in the Radar at all only because its Business Flow name matched directly (a separate, working code path) — that's why the diagram-level badge appeared to work while every application-level one (task-corner badge from 2026-09-14, and the app-row badge from 2026-09-16) stayed empty.
- Fix: added `extractParentheticalAcronym()` and had `fanOutByName()` also index each issue under the normalized trailing `(...)` acronym, so both spellings resolve. Verified via curl before/after: `issuesByApplicationName["warranty-sales"]` went from absent to 22 issues, and that diagram's `applicationImpact` breakdown populated correctly across all 4 of its real applications.
- Not committed. `server/.env` Jira credentials were used locally to verify but never echoed into chat. Left the `yarn dev` instance started for this running afterward, since the user's own browser tab was already making live requests against it mid-session.
- Same session, follow-up: with real data live, the Radar was matching 73 flows — too many for the "stack everything onto one canvas" design (already capped at 25 for exactly this reason). Reworked [ProcessChangeRadar.tsx](client/src/components/ProcessChangeRadar.tsx): removed the composite-stacking path entirely (no longer imports `composeStackedDiagramXml`/`diagramComposite.ts` — that util is still used by App.tsx's Diagrams tab, untouched) in favor of a left sidebar (search box + domain-grouped, collapsible `antd Collapse`) next to a canvas that now shows **one diagram at a time**, fetched on demand via `getDiagram()` only when selected (not all 73 up front) — scales to any count instead of hitting another hard cap. Default selection is the top-ranked (most at-risk) flow; selection is preserved across Refresh if it's still impacted.
- Grouping field was `domain` (Diagram.domain) per user's choice over neighborhoodName/lineOfBusiness/no-grouping — added to [server/routes/processChangeRadar.js](server/routes/processChangeRadar.js)'s projection and each summary object (wasn't previously returned), and to `ProcessChangeRadarDiagramSummary` in [types.ts](client/src/types.ts). While verifying via curl, found the same domain string exists in the data in both a clean ("Warranty & Protection Services") and HTML-escaped ("Warranty &amp; Protection Services") spelling — an upstream import artifact, not something introduced this session — which would've split one domain into two sidebar groups; added `normalizeDomainLabel()` (strips `&amp;` → `&`) used for both the group key and search matching. Verified via curl: 73 flows collapse into exactly 10 real domains, counts sum correctly.
- Mid-session ops note: two rapid-fire edits to `processChangeRadar.js` triggered a nodemon double-restart race on Windows (new child hit `EADDRINUSE` while an old child was still finishing startup) — nodemon gave up ("waiting for file changes"), but the orphaned old child kept serving on :3001 with stale code and no way to auto-restart on further edits. Diagnosed via `Get-NetTCPConnection -LocalPort 3001`, killed that specific PID, and touched `index.js` to let nodemon rebind cleanly. Worth knowing about if a future session sees "changes applied but the server isn't reflecting them" on this Windows setup.
- Verified: `tsc --noEmit` still only the same pre-existing unrelated errors. Not committed.

### 2026-09-16
- Follow-up on Process Change Radar (uncommitted, same feature as 2026-09-14). User reported two issues: (1) applications on the Radar canvas all rendered orange as if invalid, even ones known-valid; (2) impacted applications weren't visually distinguished on the diagram, and clicking one didn't show its issues.
- Root cause of (1): [ProcessChangeRadar.tsx](client/src/components/ProcessChangeRadar.tsx) never passed `allApplications` to `BpmnEditor`, so its validity check (`buildExactApplicationIdentifierSet` in `renderAppOverlays`, [BpmnEditor.tsx](client/src/components/BpmnEditor.tsx)) ran against an empty catalog and everything read as invalid. Fixed by fetching the application catalog the same way [App.tsx](client/src/App.tsx) does (`getApplicationReferenceForNeighborhood('System Components')`) in a new effect in `ProcessChangeRadar.tsx` and passing it through. Also had to loosen the re-render gate in `BpmnEditor.tsx`'s "re-render overlays when application reference data loads" effect — it only fired on `allApplicationNames.length` (autocomplete-only, never populated by this caller) — to fire on `allApplications.length` too, since the fetch resolves asynchronously after the diagram's first import.
- For (2): `renderAppOverlays` in `BpmnEditor.tsx` now looks up each application row's Jira issues via the existing `impactByApplicationName` prop (same lookup `renderImpactOverlays` uses for the task-level badge) and, when present, gives that row an amber/red background+border (red if any issue is overdue), a small issue-count badge, and redirects its click handler to `onImpactIndicatorClick` (opening the same right-hand Jira drawer the task/diagram badges use) instead of the normal `setSelectedApp` edit-panel flow. Non-impacted rows and the normal Diagrams tab (no `impactByApplicationName` passed) are unaffected. Also added `renderAppOverlaysRef.current()` alongside the existing `renderImpactOverlaysRef.current()` call in the effect that fires when `impactByApplicationName` changes, since per-app styling now depends on it too.
- Verified: `tsc --noEmit` shows the same pre-existing unrelated errors as `main` (confirmed via `git stash`/`stash pop`) plus none new from these two files. **Not manually clicked through in the browser** — no live Jira instance available in this session, same limitation as 2026-09-14.

### 2026-09-14
- Built "Process Change Radar": a new top-level tab (outer `Tabs` item `processChangeRadar` in [App.tsx](client/src/App.tsx), before "System Components") showing every business process flow diagram currently touched by in-flight Jira work, most-impacted first, with click-through Jira detail. Uncommitted; **no real Jira instance to test against in this session** — needs the user's actual credentials/field names to verify end-to-end.
- Design decisions the user made when asked: (1) linkage is via **new custom Jira fields** named "Task"/"Application"/"API" (not the existing `jiraFeatureKey`/dev-cost data) — field IDs are resolved by display name at runtime via `/rest/api/3/field`, not hardcoded, since they vary per Jira site; (2) Jira Cloud, Basic Auth (email + API token); (3) "impacted" = `statusCategory != Done`; (4) impact is measured by **story points converted to dev-days** (default ratio 1:1) and by **missed due dates** ("at risk"), not dollar cost — user explicitly said to skip the dev-cost/`jiraFeatureKey` approach from the sticky-notes-era `ApplicationFeatureDevCost` model. Remaining specifics (exact field names, due-date field, SP-to-days ratio, project scope) were left at sensible defaults after the user said "ok" — see the `JIRA_*` block appended to [server/.env](server/.env) for what to fill in/adjust.
- Backend: [server/services/jiraClient.js](server/services/jiraClient.js) (new) — Jira REST client: resolves the 3 custom fields + a story-points field by name, builds JQL (`statusCategory != Done AND (cf[..] is not EMPTY OR ...)`), paginates `/rest/api/3/search`, normalizes each issue (dueDate/isOverdue/storyPoints/devDays/taskNames/applicationNames/apiNames). [server/routes/processChangeRadar.js](server/routes/processChangeRadar.js) (new, mounted at `/api/process-change-radar` in [index.js](server/index.js)) — fans issues out by every name they reference, matches against `Diagram.tasks[].name`/`.applications[].name`, ranks diagrams by (at-risk count desc, dev-days desc). API-only issues (no Task/Application) surface only via whichever Application they're also tied to — there's no separate "API" element on a diagram.
- Client: `JiraImpactIssue`/`ProcessChangeRadarDiagramSummary`/`ProcessChangeRadarResponse` types in [types.ts](client/src/types.ts); `getProcessChangeRadar()` in [api.ts](client/src/api.ts) (no caching — called fresh every mount). Extracted the Diagrams tab's stacked-diagram-composition logic (`composeStackedDiagramXml`, `CompositeSectionTitle`, etc. — previously private to App.tsx) into a shared [client/src/utils/diagramComposite.ts](client/src/utils/diagramComposite.ts) so the new [ProcessChangeRadar.tsx](client/src/components/ProcessChangeRadar.tsx) component can reuse it (App.tsx now imports from there instead of defining it locally). `ProcessChangeRadar.tsx` fetches on every mount (the outer Tabs already had `destroyInactiveTabPane`, so opening the tab = pressing the button), stacks up to 25 ranked diagrams, and renders one read-only `BpmnEditor` (no search panel/tiles, `showProperties=false`) with a right-side antd `Drawer` for Jira details.
- `BpmnEditor.tsx` gained 3 new optional props — `impactByTaskName`/`impactByApplicationName` (`Record<normalizedName, JiraImpactIssue[]>`) and `onImpactIndicatorClick` — used by nothing except this new feature, so the normal Diagrams tab is unaffected when they're omitted. A new `renderImpactOverlays()` (parallel to the existing `renderAppOverlays()`) adds a small red (overdue)/amber count badge via bpmn-js's own overlay API on every task whose name, or one of its applications' names, matches an issue; click opens the drawer. Exported a new minimal `ImpactIssueLike` type for this.
- **Known gap, not fixed here**: `readOnly` on `BpmnEditor` hides editing UI (New Diagram button, sticky-note add controls) but does NOT put the underlying bpmn-js Modeler into a non-interactive mode — a user could still drag/edit shapes on the Radar canvas. Existing sticky notes on radar-displayed diagrams DO render (read-only) as a side effect of reusing `BpmnEditor`, which seems fine but wasn't explicitly requested.
- Follow-up, same session: user shared their real Jira layout (project `BI82`, board `34`, agile board+sprint+calendar endpoints) and asked "does this help?" — yes: refined the "currently or planned to be impacted" definition in [jiraClient.js](server/services/jiraClient.js) from plain `statusCategory != Done` to sprint-aware when a board is configured — an issue in the board's **active** sprint = "currently", **future** sprint = "planned" (backlog items with no sprint no longer count as either); falls back to status-only if the sprint fetch fails, but returns *zero* issues (not a fallback) if the board genuinely has no active/future sprint, since that's a real "nothing scheduled" signal, not an error. New `JIRA_BOARD_ID` env var (set to `34`); `JIRA_PROJECT_KEYS` set to `BI82` in [server/.env](server/.env) since the user's message implied that's their real project — `JIRA_BASE_URL`/`JIRA_EMAIL`/`JIRA_API_TOKEN` are still blank (real secrets, never shared) and must be filled in before any of this runs.
- Verified: `tsc --noEmit` clean (same 3 pre-existing unrelated errors as `main`), all new/changed server files load via `node --check`/`require`. **Not yet run against a live Jira instance** (no credentials available in this session) and not manually clicked through in the browser.

### 2026-09-09 (2)
- Added Diagrams-tab sticky notes, uncommitted alongside the row-band work below. Scope: click a diagram title to select it (composite/stacked canvas titles in [BpmnEditor.tsx](client/src/components/BpmnEditor.tsx) were display-only before — now clickable, highlighting the selected section as the note target; single-diagram title selection already existed via `diagramSelected`); right-click empty canvas or a toolbar "Add Note" button creates a Post-it-style note (color swatches, drag via pointer events, edit text, delete); a "Notes (N)" toggle appears whenever any are on screen to minimize all notes to small pins or restore them.
- Data model: `notes: [{id, text, color, dx, dy, createdBy, createdAt, updatedBy, updatedAt}]` added to [server/models/Diagram.js](server/models/Diagram.js) — `dx`/`dy` are relative to the diagram's own content anchor (the same anchor its title banner uses), not absolute canvas coords, so a note stays put whether its diagram is viewed alone or stacked with others. New isolated routes `GET/PUT /api/diagrams/:id/notes` in [diagrams.js](server/routes/diagrams.js) (kept separate from the existing `PUT /:id` to avoid touching its large sync/validation logic and to avoid round-tripping the full XML on every note edit). Client: `DiagramNote` type in [types.ts](client/src/types.ts), `getDiagramNotes`/`saveDiagramNotes` in [api.ts](client/src/api.ts). `CompositeSectionTitle` in [App.tsx](client/src/App.tsx) gained `diagramId` so composite sections can be targeted individually.
- Verified: `tsc --noEmit` clean (only 2 pre-existing unrelated errors on `main`), model/route load without syntax errors. Not yet manually exercised in the running app (add/drag/color/delete/minimize a note, single + composite) or committed.
- Follow-up fixes on the same feature, same session: (1) selecting a diagram title now gets an actual visual highlight (blue border + glow ring on the title banner) in both single and composite mode — it previously only opened the properties drawer/set internal state with no visible change. (2) Fixed the "×" delete button doing nothing: it and the color swatches sit inside the note header, whose `onPointerDown` starts a drag and captures the pointer before the button's own click can fire — added `onPointerDown={(e) => e.stopPropagation()}` to both so they get a normal click. (3) Added a per-note audit trail: `history: [{userId, date, change}]` appended to the note subdocument in [Diagram.js](server/models/Diagram.js) (`DiagramNoteHistoryEntry` in [types.ts](client/src/types.ts)); `BpmnEditor` now takes a `currentUserId` prop (wired from `user.userId` in [App.tsx](client/src/App.tsx)) and logs one entry per create/text-edit/color-change/real-drag via a shared `appendNoteHistory` helper (edits are diffed — no-op focus/blur or a click-without-drag don't add noise). The note footer shows "👤 creator · created-date", an "✎ editor · date" line once edited, and a "🕘 N ▼" toggle that expands the full chronological log inline.

### 2026-09-09
- Repo state at session start: working tree had an in-progress, uncommitted rework of [client/src/components/Dashboard.tsx](client/src/components/Dashboard.tsx) — replacing the per-card "SHOWING: X" `Tag` badge (`dependentCardTitle`) in `FlowDashboard`'s driver/dependent row layout with a bordered "row-band" grouping: col 1 gets a warm "input" frame, col 2+3 share one blue "output" frame, and a single "driven by `<flow>`" eyebrow caption sits once above the band instead of being repeated per cell. New style consts: `INPUT_ACCENT`/`OUTPUT_ACCENT` (+ bg/border variants), `rowBandStyle`, `rowEyebrowStyle`, `arrowBadgeStyle`, `siblingDividerStyle`; new `renderRowEyebrow()` fn. Not yet committed — verify the row-band layout renders correctly (all three driver/dependent rows: Security Risk, Defect Risk, YoY Feature Cost / diagram) before committing.
- Also untracked at session start: [mongodb-collection-inventory.html](mongodb-collection-inventory.html) at repo root — a generated/standalone inventory doc, not yet reviewed for whether it belongs in the repo or was a scratch export.
- Established this file as the running session-memory log per user request ("use CLAUDE.md to remember sessions") — update the log above at the end of future sessions with what shipped/what's left uncommitted, rather than relying on chat history.
