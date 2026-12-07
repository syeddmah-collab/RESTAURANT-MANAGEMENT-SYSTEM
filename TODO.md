# Dastarkh delivery outcomes

## 1. Guest access, table detection, and bilingual menu
- Guest customers can access the menu without logging in and can select Dine-In, Takeaway, or Delivery.
- A URL such as `/?table=1` automatically detects the table number and shows a banner such as `Table 1 — Dine-In`.
- An English / Urdu toggle translates UI labels, categories, and sample menu items; Urdu uses right-to-left layout support.
- The menu has category tabs including Signature Best Sellers, Deals, Karahi & BBQ, and Beverages; each item has a photo, description, and price in `Rs.` and optional modifiers such as spice level, extra cheese, or naan.
- Menu items marked Out of Stock are hidden or disabled promptly when stock changes.

## 2. Guest cart, checkout, payments, and order follow-through
- Checkout requires a customer name and a valid Pakistani phone number in `03XX-XXXXXXX` form.
- Supported payment choices are Cash (Pay at Table/Counter), JazzCash, Easypaisa, and Card. Digital wallets/cards show simulated payment confirmation for end-to-end testing without live API keys or charges.
- Submitted orders receive a unified ID such as `#ORD-0023` and show progress `Pending` → `Accepted` → `Preparing` → `Ready` → `Served`, with a dynamic estimated preparation time such as `~15 mins`.
- Guests can send one-tap waiter requests for Need Water, Request Bill, or Clean Table; staff receive the request promptly.
- The split-bill tool supports an equal split among N people and a selected-items split, shows exact per-person amounts in `Rs.`, and rounds so all shares reconcile to the bill total.
- Guests can view and download an itemized digital receipt and use a one-click Send Receipt on WhatsApp action with a `wa.me`-formatted bill summary and a webhook-ready backend hook.
- A 1–5 star rating and feedback comment can be submitted after order completion.

## 3. Staff access and role restrictions
- Owner, Cashier, Kitchen, and Waiter have role-specific access. The login screen includes pre-seeded demo credentials for quick testing of every role.
- Owner has access to all branches, sales analytics, inventory, menu management, staff roles, and settings.
- Cashier has access to POS billing, the table map, incoming/active orders, split bills, discounts/voids, and receipt printing.
- Kitchen has access only to the live Kitchen Display System and preparation status controls.
- Waiter has access to the table status map, call-waiter alerts, and Order Ready delivery confirmations.
- Server procedures reject actions not permitted for the active role; the UI also hides or disables unauthorized controls.

## 4. Kitchen Display System and order tickets
- Card-based active-order cards show Order ID, table number or Takeaway/Delivery tag, branch, items, quantities, special notes, and a live elapsed timer.
- Orders exceeding a configurable prep-time threshold (default 15 minutes) are highlighted red with a visible late warning.
- Authorized one-tap status controls support Accept, Start Preparing, Mark Ready, Mark Served, and Reject/Cancel with a mandatory reason.
- KOT and customer receipt print layouts are cleanly formatted for 80mm thermal printers.

## 5. Table map, waiter operations, and offline resilience
- The live floor/table grid shows Free (green), Occupied (amber), and Bill Requested / Waiter Called (red/blue alert) states.
- Selecting a table shows its active order, total bill, and waiter requests, and permits authorized staff to settle payment and reset the table to Free.
- Waiters see a live Order Ready feed (for example, `Order #ORD-0023 ready for Table 5`) and guest Call Waiter alerts, and can mark orders delivered or requests resolved.
- Active menus are cached locally. Cashier/staff offline orders are queued in IndexedDB or local storage with a visible connection status banner and sync automatically to the database when connectivity returns.

## 6. Owner analytics and audit views
- The owner dashboard presents Today’s Gross Sales, Net Sales, Total Orders, Average Order Value, and payment-method breakdown for Cash, JazzCash, Easypaisa, and Card.
- It includes a top-five best-selling dishes chart, void/refund audit log, and customer feedback summary.

## 7. Inventory, menu administration, QR codes, and branches
- Inventory tracks stock quantities for menu items and key ingredients such as Chicken.
- Zero stock or a quantity at/below the reorder alert threshold triggers a low-stock alert; linked menu items are automatically marked Out of Stock on the customer menu.
- Owner can create, read, update, and delete categories, items, prices, stock counts, and discounts.
- A built-in Table QR Code Generator creates printable QR codes per table and branch.
- Multi-Branch switching supports Main Branch and Rooftop / Branch 2, branch-isolated orders, tables, and stock, plus an aggregated All Branches owner view.

## 8. Seed data, consistency, and form edge cases
- The database is populated with realistic Pakistani dishes including Chicken Karahi, Deal 1, Zinger Burger, and Mint Margarita; 10 tables across two branches; sample historical sales for charts; and staff accounts.
- Status changes appear across open customer, kitchen, waiter, cashier, and owner screens through WebSockets, Server-Sent Events, or fast polling.
- Forms and edge cases are validated, including out-of-stock checkout prevention, split-bill rounding accuracy, and role permissions.
