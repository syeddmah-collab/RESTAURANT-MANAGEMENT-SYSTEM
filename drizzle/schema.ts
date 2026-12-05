import { boolean, index, int, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/** Starter platform-account table retained for the host OAuth compatibility surface. */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const branches = mysqlTable("branches", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  city: varchar("city", { length: 80 }).notNull().default("Lahore"),
  address: text("address"),
  isActive: boolean("isActive").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const restaurantSettings = mysqlTable("restaurant_settings", {
  id: int("id").autoincrement().primaryKey(),
  branchId: int("branchId").notNull().references(() => branches.id).unique(),
  lateOrderMinutes: int("lateOrderMinutes").notNull().default(15),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const restaurantTables = mysqlTable("restaurant_tables", {
  id: int("id").autoincrement().primaryKey(),
  branchId: int("branchId").notNull().references(() => branches.id),
  tableNumber: int("tableNumber").notNull(),
  capacity: int("capacity").notNull().default(4),
  status: mysqlEnum("status", ["free", "occupied", "bill_requested", "waiter_called"]).notNull().default("free"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ branchTableUnique: uniqueIndex("restaurant_tables_branch_table_uq").on(table.branchId, table.tableNumber) }));

export const menuCategories = mysqlTable("menu_categories", {
  id: int("id").autoincrement().primaryKey(),
  branchId: int("branchId").notNull().references(() => branches.id),
  name: varchar("name", { length: 100 }).notNull(),
  nameUr: varchar("nameUr", { length: 120 }).notNull(),
  sortOrder: int("sortOrder").notNull().default(0),
  isActive: boolean("isActive").notNull().default(true),
});

export const ingredients = mysqlTable("ingredients", {
  id: int("id").autoincrement().primaryKey(),
  branchId: int("branchId").notNull().references(() => branches.id),
  name: varchar("name", { length: 100 }).notNull(),
  unit: varchar("unit", { length: 30 }).notNull().default("portion"),
  stockQuantity: int("stockQuantity").notNull().default(0),
  reorderThreshold: int("reorderThreshold").notNull().default(0),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({ branchNameUnique: uniqueIndex("ingredients_branch_name_uq").on(table.branchId, table.name) }));

export const menuItems = mysqlTable("menu_items", {
  id: int("id").autoincrement().primaryKey(),
  branchId: int("branchId").notNull().references(() => branches.id),
  categoryId: int("categoryId").notNull().references(() => menuCategories.id),
  name: varchar("name", { length: 120 }).notNull(),
  nameUr: varchar("nameUr", { length: 160 }).notNull(),
  description: text("description").notNull(),
  descriptionUr: text("descriptionUr").notNull(),
  price: int("price").notNull(),
  discountPercent: int("discountPercent").notNull().default(0),
  imagePath: varchar("imagePath", { length: 255 }).notNull(),
  stockQuantity: int("stockQuantity").notNull().default(0),
  reorderThreshold: int("reorderThreshold").notNull().default(0),
  modifiersJson: text("modifiersJson").notNull(),
  isActive: boolean("isActive").notNull().default(true),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({ branchMenuIdx: index("menu_items_branch_active_idx").on(table.branchId, table.isActive) }));

export const menuItemIngredients = mysqlTable("menu_item_ingredients", {
  id: int("id").autoincrement().primaryKey(),
  menuItemId: int("menuItemId").notNull().references(() => menuItems.id, { onDelete: "cascade" }),
  ingredientId: int("ingredientId").notNull().references(() => ingredients.id),
  quantityRequired: int("quantityRequired").notNull().default(1),
}, table => ({ recipeUnique: uniqueIndex("menu_item_ingredient_uq").on(table.menuItemId, table.ingredientId) }));

export const staffAccounts = mysqlTable("staff_accounts", {
  id: int("id").autoincrement().primaryKey(),
  branchId: int("branchId").references(() => branches.id),
  name: varchar("name", { length: 100 }).notNull(),
  email: varchar("email", { length: 180 }).notNull().unique(),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  role: mysqlEnum("role", ["owner", "cashier", "kitchen", "waiter"]).notNull(),
  isActive: boolean("isActive").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const staffSessions = mysqlTable("staff_sessions", {
  id: int("id").autoincrement().primaryKey(),
  staffId: int("staffId").notNull().references(() => staffAccounts.id, { onDelete: "cascade" }),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ staffExpiryIdx: index("staff_sessions_staff_expiry_idx").on(table.staffId, table.expiresAt) }));

export const orders = mysqlTable("orders", {
  id: int("id").autoincrement().primaryKey(),
  orderCode: varchar("orderCode", { length: 32 }).notNull().unique(),
  branchId: int("branchId").notNull().references(() => branches.id),
  tableId: int("tableId").references(() => restaurantTables.id),
  serviceType: mysqlEnum("serviceType", ["dine_in", "takeaway", "delivery"]).notNull(),
  customerName: varchar("customerName", { length: 120 }).notNull(),
  customerPhone: varchar("customerPhone", { length: 20 }).notNull(),
  status: mysqlEnum("status", ["pending", "accepted", "preparing", "ready", "served", "rejected", "cancelled"]).notNull().default("pending"),
  paymentMethod: mysqlEnum("paymentMethod", ["cash", "jazzcash", "easypaisa", "card"]).notNull().default("cash"),
  paymentStatus: mysqlEnum("paymentStatus", ["pending", "paid", "refunded"]).notNull().default("pending"),
  subtotal: int("subtotal").notNull(),
  discountAmount: int("discountAmount").notNull().default(0),
  total: int("total").notNull(),
  estimatedMinutes: int("estimatedMinutes").notNull().default(15),
  notes: text("notes"),
  reason: text("reason"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({ branchStatusIdx: index("orders_branch_status_idx").on(table.branchId, table.status), orderCreatedIdx: index("orders_created_idx").on(table.createdAt) }));

export const orderItems = mysqlTable("order_items", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("orderId").notNull().references(() => orders.id, { onDelete: "cascade" }),
  menuItemId: int("menuItemId").references(() => menuItems.id),
  itemName: varchar("itemName", { length: 120 }).notNull(),
  unitPrice: int("unitPrice").notNull(),
  quantity: int("quantity").notNull(),
  modifiers: text("modifiers").notNull(),
  specialNotes: text("specialNotes"),
});

export const payments = mysqlTable("payments", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("orderId").notNull().references(() => orders.id, { onDelete: "cascade" }),
  method: mysqlEnum("method", ["cash", "jazzcash", "easypaisa", "card"]).notNull(),
  amount: int("amount").notNull(),
  status: mysqlEnum("status", ["pending", "paid", "refunded"]).notNull().default("pending"),
  simulated: boolean("simulated").notNull().default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const waiterRequests = mysqlTable("waiter_requests", {
  id: int("id").autoincrement().primaryKey(),
  branchId: int("branchId").notNull().references(() => branches.id),
  tableId: int("tableId").notNull().references(() => restaurantTables.id),
  orderId: int("orderId").references(() => orders.id),
  requestType: mysqlEnum("requestType", ["need_water", "request_bill", "clean_table"]).notNull(),
  status: mysqlEnum("status", ["open", "resolved"]).notNull().default("open"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  resolvedAt: timestamp("resolvedAt"),
});

export const ratings = mysqlTable("ratings", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("orderId").notNull().references(() => orders.id).unique(),
  stars: int("stars").notNull(),
  comment: text("comment"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const auditEvents = mysqlTable("audit_events", {
  id: int("id").autoincrement().primaryKey(),
  branchId: int("branchId").references(() => branches.id),
  staffId: int("staffId").references(() => staffAccounts.id),
  orderId: int("orderId").references(() => orders.id),
  action: varchar("action", { length: 60 }).notNull(),
  details: text("details").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ auditCreatedIdx: index("audit_created_idx").on(table.createdAt) }));

export const seedState = mysqlTable("seed_state", {
  version: varchar("version", { length: 64 }).primaryKey(),
  appliedAt: timestamp("appliedAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type StaffAccount = typeof staffAccounts.$inferSelect;
export type StaffRole = StaffAccount["role"];
export type StaffSessionUser = Pick<StaffAccount, "id" | "branchId" | "name" | "email" | "role">;
