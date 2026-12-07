# Dastarkh — implementation plan

## Implementation approach

Build on the initialized React 19 + TypeScript + Tailwind client, Wouter routing, tRPC API, Express server, Drizzle ORM, and the managed MySQL database. Keep the guest ordering surface public. Staff use seeded demo credentials with hashed passwords and a server-validated, HTTP-only session; enforce owner, cashier, kitchen, and waiter permissions on backend procedures as well as in navigation. Keep the guest menu language available in English and Urdu with proper RTL layout.

Model branches, dining tables, categories, menu items, ingredients and recipe links, staff, sessions, orders, order lines, payments, waiter requests, ratings, and void/refund audit events in Drizzle. Use integer Pakistani-rupee amounts, branch-scoped rows, deterministic additive migrations, and versioned/idempotent seed data so startup does not overwrite later edits. Seed two branches and five tables per branch, the requested Pakistani sample dishes, staff demo accounts, inventory, and historical sales. Guest checkout remains available without a login. Cash is recorded as pay-at-table/counter; JazzCash, Easypaisa, and card use clearly simulated confirmations, not live gateway charges.

Expose business operations through typed tRPC routers. Use quick polling on the active staff and tracking screens, together with immediate local query invalidation, so orders, table alerts, waiter requests, and status changes converge across open tabs without a separate realtime infrastructure service. The customer app caches the menu and stores pending guest orders locally; cashier/staff offline order submissions are queued locally, visibly marked offline, and submitted when connectivity returns. Generate table QR codes from each branch’s guest URL. Provide a thermal-printer stylesheet for 80mm KOTs and receipts, a downloadable itemized receipt, and a `wa.me` receipt share with a webhook-ready server hook boundary.

Create responsive task-focused views for the customer menu, staff login, cashier/POS and table map, kitchen display, waiter queue, and owner dashboard. Owner tools cover analytics, inventory, categories/items/prices/discounts, staff roles, branch switching, and printable QR codes. Charts use the installed Recharts package. Use menu photographs as local project assets rather than relying on runtime hotlinks.

## Main project structure

- `client/src/pages/` — customer ordering/tracking, staff login, cashier/POS, kitchen KDS, waiter queue, and owner dashboard routes.
- `client/src/components/` — shared navigation, role-aware dashboard shell, menu item cards, status badges, order/ticket controls, table map, dialogs, and printable receipt/KOT views.
- `client/src/lib/` — tRPC client, formatting and split-bill rounding helpers, bilingual labels, offline cache/queue, and QR helper.
- `client/public/images/` — bundled Pakistani menu photographs.
- `server/_core/` — Express startup and request context with application staff-session lookup.
- `server/routers/` (or focused files imported from `server/routers.ts`) — public menu/order procedures plus owner, cashier, kitchen, and waiter procedures with server-side permission checks.
- `server/db.ts` and `drizzle/schema.ts` — pool-safe database access, typed schema, and restaurant queries.
- `drizzle/` — checked-in additive migrations; `server/seed.ts` — one-time, versioned demo-data initialization.
- `public/manus-routes.json` — source-derived client route manifest served before the first development server start.

The existing web-db-user platform server, health route, and database pool remain the serving foundation. The signed-in staff session is separate from customer identity; no live payment credentials or external payment calls are introduced.

## Design direction

Three compatible style directions considered: warm Pakistani bistro editorial (0.07), dark ember-and-brass grill house (0.03), and bright street-food market (0.05). The selected direction is warm Pakistani bistro editorial, interpreted as a modern hospitality interface rather than a literal heritage pastiche.

- **Design Movement:** Contemporary South Asian restaurant editorial, with the confident typography and food-first photography of a modern Lahore dining room.
- **Core Principles:** Readable at a glance; the dish is the hero; operational urgency is unmistakable; mobile ordering stays effortless.
- **Color Philosophy:** Warm ivory keeps long menus calm; deep evergreen gives Dastarkh an ownable, trustworthy signature; saffron adds appetite and focus; restrained red and blue are reserved for true staff alerts.
- **Layout Paradigm:** Guest pages flow as a compact menu-led column with anchored categories and an always-visible cart action. Staff screens favor wide operational lanes and persistent role navigation on desktop, collapsing to focused bottom/compact navigation on phones.
- **Signature Elements:** An evergreen status-and-table language; a fine saffron “service line” accent on active orders; close-cropped food photography with warm natural light.
- **Interaction Philosophy:** One-tap order and status actions, immediate feedback, clear confirmation for destructive void/reject actions, and no hidden state changes.
- **Animation:** Brief 120–180 ms fades or positional transitions for cart and status updates; use reduced-motion preferences and avoid motion that competes with kitchen timers.
- **Typography System:** A highly legible sans-serif stack for English display, labels, and numbers; a Noto Nastaliq/Noto Naskh Urdu-aware stack for Urdu with larger line-height. Prices and timers use tabular numerals.
- **Brand Essence:** A bilingual, branch-aware ordering and operations system for Pakistani restaurants; warm, dependable, quick.
- **Brand Voice:** Headlines are concise and appetite-led; actions are direct and calm. Examples: “Fresh from the karahi.” “Your table, taken care of.”
- **Wordmark & Logo:** A custom shallow serving-platter outline whose nested rim doubles as a subtle “D”; a clean Dastarkh wordmark rather than plain default text alone.
- **Signature Brand Color:** Deep evergreen `#17483B`.
