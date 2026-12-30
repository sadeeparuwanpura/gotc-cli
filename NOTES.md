# NOTES — decisions, gaps and things deliberately not built

Per `CLAUDE.md`: anything that felt missing is noted here rather than built unasked.
See `gotc-server/NOTES.md` for the backend's equivalent.

---

## Where the spec could not be followed literally

### 1. The sign-in panel's "three live counts" cannot be live

`README.md` §1 describes a hairline-topped row of live counts (styles, operations, cone
orders) on the ink panel. Every read endpoint needs a session, so before sign-in there is
nothing to count. Serving them would mean a new public endpoint, which is a spec addition.

The row keeps its layout and labels and shows the system's own em dash for each figure — the
same convention the garment library uses in its Cones column when nothing is assignable. If
these should be real, the change is one unauthenticated `GET /api/stats`.

### 2. Sign-in lands on the garment **library**, not a garment detail screen

`README.md` §1 says "land on the garment detail screen". There is no notion of a current
garment, and picking one arbitrarily breaks on an empty database. `BUILD_ORDER.md` phase 8's
acceptance says "lands on the garment screen", which the library satisfies. The success
notice — "Signed in as `<name>` · `<role>`." — appears there verbatim.

### 3. Demo affordances dropped, as instructed

The header role switcher and the sign-in page's demo-accounts block are gone rather than
hidden behind a dev flag; the signed-in user's real role is authoritative. The "any password"
copy is replaced with the real failure message, "Email or password is incorrect.", which comes
from the server.

---

## Implementation decisions worth knowing

### An abort is not an error

`api/client.ts` rethrows `AbortError` untouched. Wrapping it in an `ApiError` made TanStack
Query treat a cancelled request as a failed one, and the garment screen sat blank forever
after React's StrictMode double-mount cancelled the first render's requests. This is the kind
of bug that only shows up in the browser, not in a typecheck.

The `net::ERR_ABORTED` lines visible in dev tools on first load are StrictMode cancelling and
immediately refetching. They do not appear in a production build.

### Dates are formatted by hand, not by `Intl`

`Intl.DateTimeFormat('en-GB', { month: 'short' })` renders September as **"Sept"** in current
ICU. The spec's format is `DD MMM YYYY` — "02 Sep 2026" — so `lib/format.ts` uses an explicit
month table. Everything is formatted in UTC, matching what the server stores.

### No global store

`CLAUDE.md` forbids one in phase 1. The only state that has to survive a navigation is the
one-shot notice ("STY-4511 created with 12 operations copied from STY-4471."), which travels
in React Router's location state and is cleared from history on arrival — see `lib/notice.ts`.

### Optimistic editing and the flash

Operations-table inputs update local state on change and `PATCH` ~500ms later. Machine-type
changes and thread assignments persist immediately, since they are single choices rather than
typing. Every figure the calculation derives is a `<Num flash />`, which pulses `--flash` for
0.7s whenever its value changes; a reordered row flashes for 0.75s. Both respect
`prefers-reduced-motion`.

### Skeletons on first load only

The register's filter and search are part of the query key, so every keystroke would otherwise
flash the whole table back to skeletons. It uses `keepPreviousData` and shows skeletons only
when there is genuinely nothing yet.

### The one place a colour is not a token

A machine type's colour is **data**, not design: it is stored on the record precisely so the
frontend does not derive it. It is passed through as an inline custom property on the token
swatch, the operations row and the expanded panel's left border. Every other colour in the app
comes from `tokens.css`.

### Reordering

Drag-and-drop on the row, persisted on drop as one atomic `PATCH .../operations/order`. The
drag handle is also focusable and responds to ↑/↓ as a keyboard fallback, since drag-and-drop
alone is not operable without a mouse.

---

### The page must never scroll sideways

Three things had to be true together, and one of them was wrong:

1. **The 1180px minimum is the whole app, sidebar included.** `.content` was offset by the
   212px sidebar *and* given `min-width: 1180px`, so the real minimum was 1392px — a 1200px
   window was forced to scroll sideways by exactly the width of the sidebar. Because the
   sidebar and top bar are `position: fixed`, they then sat on top of the content instead of
   travelling with it, which is what made it look broken rather than merely tight. It is now
   `min-width: calc(var(--min-app-w) - var(--sidebar-w))`.
2. **A wide table scrolls inside its own box**, never by widening the page — every
   `DataTable`, the operations table and the thread-requirement table sit in a `.scrollX`
   wrapper (a global utility in `global.css`, alongside `.mono`). The table stays a real
   table; nothing is card-ified.
3. **The A4 sheet fills the desk rather than overflowing it.** A4 landscape at 96dpi is
   1123px and the desk is ~940px on a 1200px window, so the printed documents were clipped
   on the right. The sheet is now `width: min(var(--sheet-w), 100%)`. Printing is unaffected
   — the print rules drop the width entirely and `@page` supplies the real geometry.

Verified at a 1200px viewport: `document.documentElement.scrollWidth === clientWidth` on the
register, the order detail, the garment library and the master-data screens, with every action
button inside the viewport.

### Pagination

Every list screen — garments, cone orders, threads, machine types, fabrics, users — pages
server-side through one `<Pagination>` control and one `{ items, total, page, limit }`
envelope, with a server-side search box above the table. Page size defaults to 25 and the
control offers 5 / 10 / 25 / 50 / 100; changing the filter or the page size returns to page one.

The bar always renders, even when everything fits: "Showing 1–4 of 4 styles" is worth reading
on a short list, and the rows-per-page control has to stay reachable.

Screens that need a **whole** set rather than a page ask for it explicitly with
`WHOLE_SET` (`limit: 200`): the machine and thread selects on an operation, the machine
legend, the fabric picker and the copy-operations-from select on the new-garment screen. The
sidebar counts ask for `limit: 1` and read `total`, so they cost one row each.

### Approving a style

The garment sub-header carries one transition button: **Approve style** while the style is a
draft or in development, **Reopen** once it is approved. Both are gated on `approve` — the
same key the cone order uses — and both are disabled rather than hidden, with the hint from
`usePermission`. When the style is approved the meta row gains "Approved by &lt;name&gt; ·
&lt;date&gt;" after Wastage, so the record is readable without opening the information card.

The screen offers only the moves an operator actually makes. `Draft → Approved` and
`In development → Draft` are legal on the server and reachable through
`POST /garments/:id/status`, but no button asks for them; Reopen sends `In development`.
Neither mutation can change a metre or a cone, so they invalidate the garment and the library
but deliberately not `garmentCalculation`.

## Responsive, and what it cost

The handoff spec is explicit: *"this is a desktop factory tool with a 1180px minimum width. Do
not build a mobile layout; below 1180px the content scrolls horizontally. Tables are never
card-ified."* That was overridden deliberately — the app is now usable from 320px up.

**The sidebar becomes a drawer below 900px.** It keeps its `position: fixed` and slides on
`transform`, with a scrim over the content, Escape to close, and an automatic close on
navigation. Above 900px the `menuOpen` flag exists in React but no CSS reads it, so the
desktop shell is byte-for-byte what it was.

**A row becomes a card below 700px.** `DataTable` copies each `<th>`'s text onto the cells
beneath it as `data-label`, and `td::before { content: attr(data-label) }` prints it once the
header row is hidden. Deriving the labels from the table's own headers rather than hand-writing
~60 `data-label` attributes means a renamed column cannot drift from its stacked label, and a
table nobody has touched still works. The element stays a real `<table>`.

**`min-width: 0` is the whole trick.** A grid or flex child defaults to `min-width: auto` —
"never shrink below your content" — so a `.scrollX` wrapper around a wide table grew to the
table's full width, its ancestors grew with it, and `overflow-x` never engaged. The garment
detail screen overflowed by 229px on a phone for exactly this reason. `.scrollX` and
`.sections > *` now opt out of that default.

Verified in a headless browser: **33 checks** — 7 list screens plus 4 detail screens, each at
1440 / 900 / 390px — assert `scrollWidth === clientWidth` and that no visible button sits
outside the viewport. Desktop is asserted unchanged in the same run (`display: table-cell`,
header row visible).

Two things were deliberately not changed: the print sheets (A4 geometry comes from `@page`,
not the screen) and the operations table's desktop column widths.

## Threads and machine types are editable now

The spec made the thread library read-only — *"New threads are created inline from any thread
position on an operation"* — and the machine-types screen editable only in its consumption-ratio
cells. Both now have full create / edit / delete, mirroring the fabric library's form panel.
Inline thread creation from an operation still works and is still mentioned in the footer.

**Editing a machine type's positions is destructive**, and the UI now says so before you do it.
The server mints new position ids for the whole array, which clears the thread map of every
operation on that machine, on every garment. Two guards:

- `MachineTypeDTO` gained `usage: { operations, styles }` so the screen can name the blast
  radius — "12 operations on 3 styles use Four Thread Overlock" — in a warning inside the form.
- The client sends `positions` **only when they actually differ** from the stored record.
  Renaming a machine or changing its colour no longer voids anything.

The colour picker offers exactly the six documented machine colours. The spec says not to
invent additional colours, so it is a swatch row, not a free hex input.

## Users and roles are two screens

`/users` is accounts — create, change role group, remove, with the last-admin refusal.
`/roles` is the permission matrix. They were one screen; splitting them keeps each one to a
single job and gives the matrix room to become a readable stack on a phone. The sidebar lists
both under ADMINISTRATION. `PERMISSION_LABELS` moved to `Roles.tsx` and is exported from there.

## CR-GOTC-01 — colour in the style, two threads, machine setup

- **Thread library lost its Colour field.** A thread's identity is now brand + ticket +
  composition + cone yield; colour moved to the operation (`colourCode`, trimmed + UPPERCASE,
  `''` = not entered yet) with an optional per-position override. The operations table's
  Colour code column is now a `CommitTextInput`, not a read-only chip list, and the thread
  panel gained a Colour column of its own for the override (blank = "use the operation's
  colour code").
- **Two threads per position.** NEEDLE, UPPER_LOOPER, LOWER_LOOPER and SPREADER can each carry
  1 (default) or 2 threads through a two-button control in the thread panel; BOBBIN is fixed
  at 1 and not editable, per the server's rule ("a bobbin always carries one thread").
- **The single "incomplete" chip is now up to three chips** — `no machine`, `incomplete` and
  either `no colour code` or `{n} position(s) have no colour` — read from the operation's new
  `completeness` object rather than the one boolean.
- **A new Machine setup section** sits between Operations and Thread requirement on the
  garment screen (`MachineSetup.tsx`), with a Sample room / Production line toggle. It reads
  `calculation.machineSetup` only — nothing here is computed in the browser — and the
  production-line table's Machines field is the one new editable control, PATCHing
  `operations/:id` and invalidating the operations and calculation queries like every other
  operation edit. The breakdown sheet (`/garments/:id/breakdown`) gained a matching
  "MACHINE SETUP — CONES TO MOUNT" block using the sample-room figures; that sheet now also
  fetches the calculation, additively — the three-column table still does not depend on it.
- **`coneWorking` no longer calls `Math.ceil`.** The consumption floor it compares against
  (`consumptionCones`) now comes from the server; when an older server does not send it yet,
  the working treats the threading floor as not winning rather than recomputing the figure
  client-side. This was the one `Math.ceil` on a cone count the client had, per `CLAUDE.md`'s
  rule against doing that arithmetic here.
- **Thread requirement rows are now keyed by `(threadId, colour)`** (`thread.key`, falling
  back to `thread.threadId` for an older server), and a row with no colour yet shows a
  `no colour` warning chip beside the composition instead of an empty string. Cone order
  purchase lines are keyed the same way.

### R2/R3 — Excel import and two ways to create

- **Parsing happens in the browser, not on the server.** `ImportOperations.tsx` reads the
  uploaded `.xlsx` with `read-excel-file` and turns it into the plain-string rows the import
  contract defines; it does not validate a single cell itself. Every rule — unknown machine
  type, bad colour, a value in a position the machine does not have — is checked by
  `POST /garments/:id/operations/import`, first with `dryRun: true` and then, once the sheet
  passes, with `dryRun: false`. The client could not validate this even if it wanted to: the
  machine-type and thread libraries it would need to check against live on the server.
- **`read-excel-file` is loaded with a dynamic `import()` inside the file-choose handler**,
  never at the top of the module, so it lands in its own chunk (≈68 kB, ≈20 kB gzipped) that
  nobody downloads unless they open the import panel. The main bundle gained the panel's own
  code (~11 kB) but not the parser.
- **`SheetNotFoundError` is matched on `.name`, not `instanceof`.** `read-excel-file` reads in
  a Web Worker by default, and an error thrown there crosses a `postMessage` boundary that
  drops its prototype chain; `.name === 'SheetNotFoundError'` survives that, `instanceof`
  silently does not — the package's own README flags this.
- **The template download has no dedicated UI state of its own.** `downloadOperationsTemplate`
  triggers a save through a temporary `<a download>` and reports a failure through whichever
  notice is nearest — the section's `onError` from the empty state, the panel's own notice
  once it is open.

## Known gaps

- **A failed read leaves the previous rows on screen.** `ErrorNotice` now says so above the
  table, but there is no retry button — reloading the screen is the recovery.
- **The operations table's Thread column** is the spec's 314px and ellipsises a long summary
  such as `LOOPER 2 × 120 Surfilor · NEEDLE 2 × 160 Gramax`. The full string is on the
  expanded panel and the printed sheet.
- **No optimistic rollback UI.** A failed `PATCH` surfaces its message in the screen-level
  notice and the next refetch restores the true value; it does not highlight the offending row.

## Not built in phase 1 (per `CLAUDE.md`)

No PDF service (the browser prints), file uploads, notifications, audit log, soft-delete UI,
i18n, mobile layout, CI, Docker or deployment configuration. No `git init`.

---

## CR-GOTC-02 — client decisions

The rules are the server's; see `gotc-server/NOTES.md` §CR-GOTC-02. On this side:

- **`useDeleteGate` hard-codes its hint** — "Only an admin can delete this". This is the one
  deliberate exception to "never hard-code who may edit": delete is fixed to the Admin role, not
  read from the matrix, so there is nothing to compute.
- **Every delete asks once, inline** (`components/ConfirmDelete.tsx`) — a panel, not a modal,
  like the import panel. Cancel takes focus. A garment's confirmation names the operations and
  orders that go with it.
- **One upload control, two layouts.** `ImportOperations` recognises the GOTC template by its
  `Operations` sheet and otherwise searches every sheet (first 30 rows) for a PLM header row —
  `plmSheet.ts`. `.csv` / `.tsv` exports are read too, including quoted multi-line comments.
- **Files are read by what they are, not what they are called** (`readWorkbook`). A PLM's
  "Excel export" is often an HTML table or an Excel 2003 XML file with an .xls/.xlsx name;
  both are read from their markup. A real .xlsx is read in a web worker, then on the main
  thread if the worker cannot start. A binary Excel 97–2003 .xls cannot be read in a browser
  at all, so it gets a "Save As .xlsx" message instead of "could not be read".
- **Thread stock counts inline.** Each order line under a thread has Count / Edit count:
  enter cones used *or* cones left, and the server works out the other.
- **Thread stock** is its own screen under Planning, with a printable data sheet at
  `/thread-stock/print`. Any order mutation invalidates it, since it is derived from orders.

---

## CR-GOTC-03 — client decisions

The rules are the server's; see `gotc-server/NOTES.md` §CR-GOTC-03. On this side:

- **R1 — Tex counts is its own sidebar tab** under MASTER DATA, after Threads, built like the
  fabric library: form panel, search, `Used on`, Admin-only delete that greys out while a thread
  is set to the size. The thread library gained a Tex column and a Tex count select (the whole
  list, `WHOLE_SET`). Tex also shows on each thread requirement row and in the cone order's
  purchase summary.
- **R2 — the red BLOCKED banner is gone.** `BlockedBanner` became `PartialDataNote`, shown above
  the thread requirement table whenever an order could be made but some operations are not
  complete. It names each one with what it is missing (`describeMissing`, `lib/format.ts`) and
  links to its thread panel. The thread requirement table is the live cone order list: it was
  always built from the data entered so far; now it says so.
- **A partial order is marked everywhere it is read**: the success notice, a screen-only warning
  on the order, "PARTIAL · n OF m OPERATIONS INCOMPLETE" in the sheet head, a printed NOT YET ON
  THIS ORDER block, and a `partial` chip on the register.
- **A no-colour order line prints "—"** in the COLOUR column rather than a blank cell.

---

## CR-GOTC-04 — client decisions

The rules are the server's; see `gotc-server/NOTES.md` §CR-GOTC-04. On this side:

- **R1/R2 — each button asks before it generates.** "Operation breakdown" and "Create thread
  cone order" open an inline panel under the sub-header (`BreakdownOptions`, `OrderOptions`,
  sharing `DocumentOptions.module.css`) — a panel, not a modal, like the import panel and the
  delete confirmation. Opening one closes the other and scrolls to the top, where it sits.
- **Every figure on those cards is the server's.** The breakdown cards read the machines and
  cones to mount from `calculation.machineSetup`; the order cards each fetch
  `GET .../calculation?setupMode=…` (the sample room card with its `quantity`), under the
  garment's calculation key so any edit that moves a number refreshes them. A card shows the
  cones per thread it would buy, so the two orders can be compared before either exists.
- **The breakdown sheet is one route with two versions**: `?mode=sample-room` |
  `?mode=production-line`, anything else (including the old address) being the sample room
  sheet it always was (`lib/setupMode.ts`). A switch in the desk chrome changes it in place
  (`SheetDesk` gained an `extra` slot). The production line version adds a MACHINES column;
  both gained a MACHINES block (per machine type) and the threads to mount on each machine,
  not just the count.
- **The Sample room / Production line toggle is now one component**, `SetupModeSwitch`, used
  by the Machine setup section and the breakdown sheet, so both say the same thing. Its CSS
  moved out of `MachineSetup.module.css` unchanged.
- **The order sheet prints its mode** in the head and the footer, a MACHINES column on a
  production line order, and the frozen threads matching requirements. The register carries
  a grey `sample room` / `production line` chip beside the code; an order made before
  CR-GOTC-04 has neither.
- **R3** — `ThreadMatching.tsx`: empty → "+ Add requirements"; editing → textarea, Save /
  Cancel and a character count against the server's 2,000; saved → the text (line breaks
  kept) with Edit and Delete. Delete asks once (`ConfirmDelete`) and says that orders already
  made keep their copy. Gated by `info`. New garment has the same box, optional. The section
  rail gained "Thread matching" between Fabrics and Operations.
- **R4** — `FabricsSection.tsx` replaced the read-only fabrics table: "+ Add fabric", "Edit
  parts" and "Remove" per row, gated by **`fabrics`** (the permission the Roles screen
  describes as "library CRUD and part assignment"), not `info`. The fabric select offers only
  fabrics not already on the style; Remove greys out on the last fabric.
- **The parts chips are one component**, `PartPicker`, shared with New garment. It reports
  each change as a single patch: adding a typed part must move it into `parts` *and* empty the
  draft in one update — two separate updates each spread the same stale row, and the second
  silently threw the new part away (caught in browser QA before it shipped).
- **R5** — the legend beside the operations heading is `calculation.machineTypesUsed`, not the
  machine-type library. The machine select on each operation still offers the whole library.
- **R2, revised 21 Dec — Production thread requirement.** The factory asked for the Thread
  requirement section to be replaced by a production line one. Every fetch under
  `queryKeys.garmentCalculation(id)` now sends `setupMode: GARMENT_SCREEN_MODE`
  (`PRODUCTION_LINE`, `lib/setupMode.ts`) — the garment screen, the breakdown sheet (which
  shares that cache entry, so it must send the same query) and the new-garment estimate. The
  section is titled "Production thread requirement" (so is its rail link), says which rule it
  uses, and gained a **Cones to mount** column: each thread's cones to thread every operation's
  machines, shown for every thread rather than only in the working line where it wins, totalled
  from the server's production-line machine setup. "Cones to order" says "— production line".
  The order panel's production line card now shows the screen's own figures instead of a second
  request. Machine setup's note under each table says which order counts it as a minimum.

---

## CR-GOTC-05 — client decisions

The rules are the server's; see `gotc-server/NOTES.md` §CR-GOTC-05. On this side:

- **Four tabs on Thread stock** — By thread (the register as it was), By colour, By style, By
  order — styled like the order register's status chips and sitting where they do, left of the
  search. The tab is in the address (`?view=colour`, `screens/ThreadStock/stockView.ts`), so
  Back, a shared link and the printed data sheet keep it. The search carries across tabs.
- **The stats strip reads the active tab's totals**, which the server makes equal on every tab.
- **`StockGroups.tsx` is the grouped table**: a group row (a colour; a style linking to its
  garment; an order linking to its sheet, with its status in place of the Orders count) opens
  onto its lines. The column a grouping makes redundant is left out of its lines — a colour's
  lines do not repeat the colour, an order's lines do not repeat the order.
- **Counting moved to `LineCount.tsx`** — `useLineCount` plus the `CountFigures` / `CountAction`
  cells — so the By thread table and every grouped table count a line through the same code.
  One count is open at a time across the screen, as before; the By thread table's columns and
  copy did not change.
- **A grouped tab never shows another grouping's rows while loading**: its placeholder is the
  previous page only when that page was the same grouping.
- **The data sheet prints the tab**: one row per group with its lines as
  `120 EPIC WHITE TCO-0154 · 6 · running`, minus what the grouping already says.

## CR-GOTC-06 — client decisions

The rules are the server's; see `gotc-server/NOTES.md` §CR-GOTC-06. On this side:

- **Garment thread summary** (`/thread-summary`, under PLANNING after Garments, carrying the
  garments' own count): one row per style with its thread variations as chips, so they read without
  a click. A style opens onto the factory's table — body part, thread, ticket, Tex, composition,
  colour, total metres, cones — and its **Excel** button downloads the same table. All reads, so
  nothing on it is permission-locked.
- **Cones span a thread's rows** (`rowSpan`), on the summary and on the purchase summary: bought
  once per thread and colour, shown once beside every body part it sews. `lib/bodyParts.ts` lays
  both out; it does no arithmetic. *(No longer spanned since CR-GOTC-07.)*
- **What is missing is said**: operations incomplete, without a seam length, or without a body part.
- **The purchase summary has BODY PART in front**, with TICKET, TEX and TOTAL METRES narrowed to
  pay for it. An order without the split (made before this, or from an older server) is one row per
  thread with "—".
- **Body part is a column on the operations table**, not a field in the thread panel, because a
  style that did not come from a PLM sheet needs it on every row. It suggests the parts already used
  on the style and then its fabrics' parts, and takes anything else. A new operation starts blank
  rather than guessing the one above. The other columns each gave up a little: at 1366px Thread
  still shows its first thread whole; below that it clips sooner than it did, and hovering shows it
  in full.
- **OTHER OPERATIONS** heads operations with no body part when they follow a headed group, on the
  table and the breakdown sheet, so they never read as part of the group above
  (`sectionHeading`). The PLM export already used those words.
- **Thread names come from `threadName`** — "Astra 90". Tables with their own Ticket column keep
  the two apart.
- **The summary's query key sits under `garments`**, so whatever refreshes the library refreshes
  it. Machine counts and Tex counts now refresh that prefix too; machine counts already changed the
  library's cones without doing so.

## CR-GOTC-07 — client decisions

The rules are the server's; see `gotc-server/NOTES.md` §CR-GOTC-07. On this side:

- **The summary's rows go body part by body part**, in the operation breakdown's order
  (`bodyPartRows`). A thread's rows no longer sit together, so its cones cannot span them: they show
  on its first row, and its later rows say where they are — "with SLEEVE". A blank there would read
  as missing, most of all on a phone, where each row is a card.
- **The purchase summary is one line per thread**, body parts joined by commas (`bodyPartList`). A
  long list wraps inside its own cell. "—" now means neither the order nor the style knows.
- Both read sensibly from a server that does not send the new fields yet, so the two can be deployed
  in either order.
