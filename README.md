# RESTAURANT-MANAGEMENT-SYSTEM

## Dastarkh — Restaurant Management

Dastarkh is a responsive restaurant operations app for Pakistan, built with React, Express, tRPC, Drizzle, and MySQL. It includes guest QR ordering, role-based staff workspaces, owner analytics and inventory tools, simulated payments, bilingual English/Urdu UI, and thermal receipt layouts.

- `pnpm install`: install dependencies.
- `pnpm dev`: run the development server (default port 3000; honors `PORT`).
- `pnpm build` / `pnpm start`: build and serve the production app.
- `pnpm db:migrate`: apply checked-in migrations. `pnpm db:push`: generate and apply schema changes.
- `pnpm check` / `pnpm test`: run TypeScript checks and tests.
- `pnpm exec tsx server/seed.ts`: populate demo branches, menu, inventory, historical sales, and staff accounts (idempotent seed version).

The login page displays demo accounts for Owner, Cashier, Kitchen, and Waiter. Demo credentials are for local/testing use only; replace them and configure a protected database before using this app with real restaurant data.

Private runtime settings belong in environment variables and managed project secrets. Do not commit `.env` files or production credentials.
