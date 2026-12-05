import { TRPCError } from "@trpc/server";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
  auditEvents, branches, ingredients, menuCategories, menuItemIngredients, menuItems,
  orderItems, orders, payments, ratings, restaurantSettings, restaurantTables, staffAccounts, waiterRequests,
} from "../drizzle/schema";
import { getDb } from "./db";
import { cashierProcedure, kitchenProcedure, ownerProcedure, publicProcedure, roleProcedure, router, waiterProcedure } from "./_core/trpc";

const orderStatuses = ["pending", "accepted", "preparing", "ready", "served", "rejected", "cancelled"] as const;
const serviceTypes = ["dine_in", "takeaway", "delivery"] as const;
const paymentMethods = ["cash", "jazzcash", "easypaisa", "card"] as const;
const requestTypes = ["need_water", "request_bill", "clean_table"] as const;
const orderSchema = z.object({
  branchId: z.number().int().positive().default(1),
  tableId: z.number().int().positive().optional(),
  serviceType: z.enum(serviceTypes),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().regex(/^03\d{2}-\d{7}$/, "Use phone format 03XX-XXXXXXX."),
  paymentMethod: z.enum(paymentMethods),
  notes: z.string().max(500).optional(),
  items: z.array(z.object({ menuItemId: z.number().int().positive(), quantity: z.number().int().min(1).max(20), modifiers: z.array(z.string().max(80)).max(8).default([]), specialNotes: z.string().max(200).optional() })).min(1).max(30),
});

type OrderInput = z.infer<typeof orderSchema>;

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The restaurant database is temporarily unavailable." });
  return db;
}

function scopeBranch(staff: { role: string; branchId: number | null }, requested?: number) {
  if (staff.role === "owner") return requested;
  if (!staff.branchId) throw new TRPCError({ code: "FORBIDDEN", message: "No branch is assigned to this staff account." });
  if (requested !== undefined && requested !== staff.branchId) throw new TRPCError({ code: "FORBIDDEN", message: "You can only access your assigned branch." });
  return staff.branchId;
}

function pkTodayStart() {
  const now = new Date();
  const pakistanNow = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Karachi" }));
  pakistanNow.setHours(0, 0, 0, 0);
  const offsetMs = now.getTime() - new Date(now.toLocaleString("en-US", { timeZone: "Asia/Karachi" })).getTime();
  return new Date(pakistanNow.getTime() + offsetMs);
}

async function hydrateOrders(db: Awaited<ReturnType<typeof requireDb>>, branchId: number | undefined, statuses?: readonly (typeof orderStatuses)[number][]) {
  const condition = branchId && statuses ? and(eq(orders.branchId, branchId), inArray(orders.status, [...statuses]))
    : branchId ? eq(orders.branchId, branchId)
    : statuses ? inArray(orders.status, [...statuses]) : undefined;
  const rows = await db.select().from(orders).where(condition).orderBy(desc(orders.createdAt)).limit(100);
  if (!rows.length) return [];
  const lines = await db.select().from(orderItems).where(inArray(orderItems.orderId, rows.map(row => row.id)));
  const byOrder = new Map<number, typeof lines>();
  for (const line of lines) byOrder.set(line.orderId, [...(byOrder.get(line.orderId) ?? []), line]);
  return rows.map(row => ({ ...row, items: byOrder.get(row.id) ?? [] }));
}

async function createOrder(input: OrderInput) {
  const db = await requireDb();
  const itemIds = [...new Set(input.items.map(item => item.menuItemId))];
  const result = await db.transaction(async tx => {
    const table = input.tableId ? (await tx.select().from(restaurantTables).where(and(eq(restaurantTables.id, input.tableId), eq(restaurantTables.branchId, input.branchId))).limit(1))[0] : undefined;
    if (input.tableId && !table) throw new TRPCError({ code: "BAD_REQUEST", message: "That table is not part of the selected branch." });
    const menuRows = await tx.select().from(menuItems).where(and(eq(menuItems.branchId, input.branchId), inArray(menuItems.id, itemIds), eq(menuItems.isActive, true))).for("update");
    if (menuRows.length !== itemIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "One or more selected menu items are unavailable." });
    const recipeRows = await tx.select({ menuItemId: menuItemIngredients.menuItemId, ingredientId: ingredients.id, required: menuItemIngredients.quantityRequired, stock: ingredients.stockQuantity, threshold: ingredients.reorderThreshold })
      .from(menuItemIngredients).innerJoin(ingredients, eq(menuItemIngredients.ingredientId, ingredients.id)).where(inArray(menuItemIngredients.menuItemId, itemIds)).for("update");
    const menuById = new Map(menuRows.map(row => [row.id, row]));
    const requestedByItem = new Map<number, number>();
    for (const line of input.items) requestedByItem.set(line.menuItemId, (requestedByItem.get(line.menuItemId) ?? 0) + line.quantity);
    for (const [itemId, quantity] of requestedByItem) {
      const item = menuById.get(itemId)!;
      if (item.stockQuantity < quantity || item.stockQuantity <= 0) throw new TRPCError({ code: "CONFLICT", message: `${item.name} is out of stock. Please update your cart.` });
    }
    const ingredientUsage = new Map<number, number>();
    for (const recipe of recipeRows) ingredientUsage.set(recipe.ingredientId, (ingredientUsage.get(recipe.ingredientId) ?? 0) + recipe.required * (requestedByItem.get(recipe.menuItemId) ?? 0));
    for (const recipe of recipeRows) {
      const usage = ingredientUsage.get(recipe.ingredientId) ?? 0;
      if (recipe.stock - usage <= recipe.threshold) {
        const linkedItem = menuById.get(recipe.menuItemId);
        throw new TRPCError({ code: "CONFLICT", message: `${linkedItem?.name ?? "A menu item"} is temporarily unavailable because an ingredient is low.` });
      }
    }
    const items = input.items.map(line => {
      const item = menuById.get(line.menuItemId)!;
      let modifierPrice = 0;
      let configuredModifiers: { name: string; options: string[] }[] = [];
      try { configuredModifiers = JSON.parse(item.modifiersJson) as typeof configuredModifiers; } catch { configuredModifiers = []; }
      for (const selected of line.modifiers) {
        const separator = selected.indexOf(":");
        const groupName = separator < 0 ? "" : selected.slice(0, separator).trim();
        const optionName = separator < 0 ? "" : selected.slice(separator + 1).trim();
        const group = configuredModifiers.find(candidate => candidate.name === groupName);
        if (!group || !group.options.includes(optionName)) throw new TRPCError({ code: "BAD_REQUEST", message: `Invalid option selected for ${item.name}.` });
        modifierPrice += Number(optionName.match(/Rs\.?\s*(\d+)/i)?.[1] ?? 0);
      }
      const unitPrice = Math.max(0, Math.round(item.price * (100 - item.discountPercent) / 100)) + modifierPrice;
      return { ...line, item, unitPrice, total: unitPrice * line.quantity, modifierPrice };
    });
    const originalSubtotal = items.reduce((sum, line) => sum + (line.item.price + Number(line.modifiers.join(" ").match(/Rs\.?\s*(\d+)/i)?.[1] ?? 0)) * line.quantity, 0);
    const total = items.reduce((sum, line) => sum + line.total, 0);
    const code = `ORD-${nanoid(8).toUpperCase()}`;
    const estimatedMinutes = Math.min(45, 10 + items.reduce((sum, line) => sum + line.quantity, 0) * 2);
    await tx.insert(orders).values({
      orderCode: code, branchId: input.branchId, tableId: input.tableId ?? null, serviceType: input.serviceType,
      customerName: input.customerName, customerPhone: input.customerPhone, status: "pending", paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentMethod === "cash" ? "pending" : "paid", subtotal: originalSubtotal,
      discountAmount: originalSubtotal - total, total, estimatedMinutes, notes: input.notes ?? null,
    });
    const order = (await tx.select().from(orders).where(eq(orders.orderCode, code)).limit(1))[0]!;
    await tx.insert(orderItems).values(items.map(line => ({ orderId: order.id, menuItemId: line.item.id, itemName: line.item.name, unitPrice: line.unitPrice, quantity: line.quantity, modifiers: JSON.stringify(line.modifiers), specialNotes: line.specialNotes ?? null })));
    await tx.insert(payments).values({ orderId: order.id, method: input.paymentMethod, amount: total, status: input.paymentMethod === "cash" ? "pending" : "paid", simulated: input.paymentMethod !== "cash" });
    for (const [itemId, quantity] of requestedByItem) await tx.update(menuItems).set({ stockQuantity: sql`${menuItems.stockQuantity} - ${quantity}` }).where(eq(menuItems.id, itemId));
    for (const [ingredientId, quantity] of ingredientUsage) await tx.update(ingredients).set({ stockQuantity: sql`${ingredients.stockQuantity} - ${quantity}` }).where(eq(ingredients.id, ingredientId));
    if (input.tableId) await tx.update(restaurantTables).set({ status: "occupied" }).where(eq(restaurantTables.id, input.tableId));
    return { ...order, items: (await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id))) };
  });
  return result;
}

async function transitionOrder(orderId: number, nextStatus: (typeof orderStatuses)[number], actor: { id: number; role: string }, reason?: string) {
  const db = await requireDb();
  const row = (await db.select().from(orders).where(eq(orders.id, orderId)).limit(1))[0];
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
  const allowed: Record<string, string[]> = { pending: ["accepted", "rejected", "cancelled"], accepted: ["preparing", "rejected", "cancelled"], preparing: ["ready", "rejected", "cancelled"], ready: ["served"] };
  if (!(allowed[row.status] ?? []).includes(nextStatus)) throw new TRPCError({ code: "CONFLICT", message: `Cannot move an order from ${row.status} to ${nextStatus}.` });
  if ((nextStatus === "rejected" || nextStatus === "cancelled") && !reason?.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "A reason is required to reject or cancel an order." });
  await db.update(orders).set({ status: nextStatus, reason: reason?.trim() || null }).where(eq(orders.id, orderId));
  await db.insert(auditEvents).values({ branchId: row.branchId, staffId: actor.id, orderId, action: nextStatus === "cancelled" ? "void" : nextStatus === "rejected" ? "reject" : "status", details: reason?.trim() ? `${row.orderCode}: ${nextStatus} — ${reason.trim()}` : `${row.orderCode}: marked ${nextStatus}` });
  if (nextStatus === "served" && row.tableId) await db.update(restaurantTables).set({ status: "occupied" }).where(eq(restaurantTables.id, row.tableId));
  return { success: true, status: nextStatus };
}

async function getTableOverview(db: Awaited<ReturnType<typeof requireDb>>, branchId?: number) {
  const tableRows = await db.select().from(restaurantTables).where(branchId ? eq(restaurantTables.branchId, branchId) : undefined).orderBy(restaurantTables.branchId, restaurantTables.tableNumber);
  const activeOrders = await db.select().from(orders).where(inArray(orders.status, ["pending", "accepted", "preparing", "ready", "served"]));
  const openRequests = await db.select().from(waiterRequests).where(eq(waiterRequests.status, "open"));
  const branchesRows = await db.select().from(branches);
  return tableRows.filter(table => !branchId || table.branchId === branchId).map(table => ({
    ...table,
    branchName: branchesRows.find(branch => branch.id === table.branchId)?.name ?? "Branch",
    order: table.status === "free" ? null : activeOrders.filter(order => order.tableId === table.id).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
    requests: openRequests.filter(request => request.tableId === table.id),
  }));
}

export const restaurantRouter = router({
  branches: publicProcedure.query(async () => {
    const db = await requireDb();
    return db.select({ id: branches.id, name: branches.name, city: branches.city }).from(branches).where(eq(branches.isActive, true)).orderBy(branches.id);
  }),
  menu: router({
    list: publicProcedure.input(z.object({ branchId: z.number().int().positive().default(1) }).optional()).query(async ({ input }) => {
      const branchId = input?.branchId ?? 1;
      const db = await requireDb();
      const branch = (await db.select().from(branches).where(and(eq(branches.id, branchId), eq(branches.isActive, true))).limit(1))[0];
      if (!branch) throw new TRPCError({ code: "NOT_FOUND", message: "Branch not found." });
      const categories = await db.select().from(menuCategories).where(and(eq(menuCategories.branchId, branchId), eq(menuCategories.isActive, true))).orderBy(menuCategories.sortOrder);
      const items = await db.select().from(menuItems).where(and(eq(menuItems.branchId, branchId), eq(menuItems.isActive, true))).orderBy(menuItems.id);
      const ids = items.map(item => item.id);
      const recipes = ids.length ? await db.select({ menuItemId: menuItemIngredients.menuItemId, ingredientName: ingredients.name, stock: ingredients.stockQuantity, threshold: ingredients.reorderThreshold })
        .from(menuItemIngredients).innerJoin(ingredients, eq(menuItemIngredients.ingredientId, ingredients.id)).where(inArray(menuItemIngredients.menuItemId, ids)) : [];
      return {
        branch,
        categories,
        items: items.map(item => {
          let modifiers: { id: string; name: string; options: string[] }[] = [];
          try { modifiers = JSON.parse(item.modifiersJson) as typeof modifiers; } catch { modifiers = []; }
          const ingredientShort = recipes.some(recipe => recipe.menuItemId === item.id && recipe.stock <= recipe.threshold);
          return { ...item, modifiers, outOfStock: item.stockQuantity <= 0 || ingredientShort, lowStock: item.stockQuantity <= item.reorderThreshold || ingredientShort };
        }),
      };
    }),
  }),
  orders: router({
    create: publicProcedure.input(orderSchema).mutation(({ input }) => createOrder(input)),
    byCode: publicProcedure.input(z.object({ orderCode: z.string().min(5).max(32) })).query(async ({ input }) => {
      const db = await requireDb();
      const row = (await db.select().from(orders).where(eq(orders.orderCode, input.orderCode)).limit(1))[0];
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      const lines = await db.select().from(orderItems).where(eq(orderItems.orderId, row.id));
      const branch = (await db.select().from(branches).where(eq(branches.id, row.branchId)).limit(1))[0];
      const rating = (await db.select().from(ratings).where(eq(ratings.orderId, row.id)).limit(1))[0] ?? null;
      return { ...row, items: lines, branchName: branch?.name ?? "Dastarkh", rating };
    }),
    rate: publicProcedure.input(z.object({ orderId: z.number().int().positive(), stars: z.number().int().min(1).max(5), comment: z.string().max(1000).optional() })).mutation(async ({ input }) => {
      const db = await requireDb();
      const row = (await db.select().from(orders).where(eq(orders.id, input.orderId)).limit(1))[0];
      if (!row || row.status !== "served") throw new TRPCError({ code: "BAD_REQUEST", message: "Feedback is available after an order is served." });
      const existing = await db.select().from(ratings).where(eq(ratings.orderId, input.orderId)).limit(1);
      if (existing.length) throw new TRPCError({ code: "CONFLICT", message: "Feedback was already submitted for this order." });
      await db.insert(ratings).values({ orderId: input.orderId, stars: input.stars, comment: input.comment?.trim() || null });
      return { success: true };
    }),
  }),
  waiterCall: publicProcedure.input(z.object({ branchId: z.number().int().positive(), tableId: z.number().int().positive(), orderId: z.number().int().positive().optional(), requestType: z.enum(requestTypes) })).mutation(async ({ input }) => {
    const db = await requireDb();
    const table = (await db.select().from(restaurantTables).where(and(eq(restaurantTables.id, input.tableId), eq(restaurantTables.branchId, input.branchId))).limit(1))[0];
    if (!table) throw new TRPCError({ code: "NOT_FOUND", message: "Table not found." });
    if (input.orderId) {
      const order = (await db.select().from(orders).where(and(eq(orders.id, input.orderId), eq(orders.branchId, input.branchId), eq(orders.tableId, input.tableId))).limit(1))[0];
      if (!order) throw new TRPCError({ code: "BAD_REQUEST", message: "That order does not belong to this table." });
    }
    await db.insert(waiterRequests).values({ branchId: input.branchId, tableId: input.tableId, orderId: input.orderId ?? null, requestType: input.requestType });
    await db.update(restaurantTables).set({ status: input.requestType === "request_bill" ? "bill_requested" : "waiter_called" }).where(eq(restaurantTables.id, input.tableId));
    return { success: true };
  }),
  staff: router({
    me: publicProcedure.query(({ ctx }) => ctx.staff),
  }),
  tables: router({
    map: roleProcedure("owner", "cashier", "waiter").input(z.object({ branchId: z.number().int().positive().optional() }).optional()).query(async ({ ctx, input }) => getTableOverview(await requireDb(), scopeBranch(ctx.staff, input?.branchId))),
    settle: cashierProcedure.input(z.object({ orderId: z.number().int().positive(), paymentMethod: z.enum(paymentMethods).optional() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const order = (await db.select().from(orders).where(eq(orders.id, input.orderId)).limit(1))[0];
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      scopeBranch(ctx.staff, order.branchId);
      if (order.status !== "served") throw new TRPCError({ code: "CONFLICT", message: "An order can be settled after it is served." });
      const method = input.paymentMethod ?? order.paymentMethod;
      await db.update(orders).set({ paymentMethod: method, paymentStatus: "paid" }).where(eq(orders.id, order.id));
      await db.update(payments).set({ method, status: "paid", simulated: method !== "cash" }).where(eq(payments.orderId, order.id));
      if (order.tableId) {
        const open = await db.select().from(waiterRequests).where(and(eq(waiterRequests.tableId, order.tableId), eq(waiterRequests.status, "open")));
        await db.update(restaurantTables).set({ status: open.length ? "waiter_called" : "free" }).where(eq(restaurantTables.id, order.tableId));
      }
      await db.insert(auditEvents).values({ branchId: order.branchId, staffId: ctx.staff.id, orderId: order.id, action: "payment", details: `${order.orderCode} settled for Rs. ${order.total}` });
      return { success: true };
    }),
  }),
  cashier: router({
    orders: cashierProcedure.input(z.object({ branchId: z.number().int().positive().optional(), activeOnly: z.boolean().default(false) }).optional()).query(async ({ ctx, input }) => {
      const branchId = scopeBranch(ctx.staff, input?.branchId);
      const active = input?.activeOnly ? ["pending", "accepted", "preparing", "ready"] as const : undefined;
      return hydrateOrders(await requireDb(), branchId, active);
    }),
    applyDiscount: cashierProcedure.input(z.object({ orderId: z.number().int().positive(), amount: z.number().int().positive(), reason: z.string().trim().min(3).max(300) })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const order = (await db.select().from(orders).where(eq(orders.id, input.orderId)).limit(1))[0];
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      scopeBranch(ctx.staff, order.branchId);
      if (order.paymentStatus === "paid" || input.amount > order.total) throw new TRPCError({ code: "BAD_REQUEST", message: "Discount exceeds the unpaid balance or the bill is already settled." });
      await db.update(orders).set({ discountAmount: order.discountAmount + input.amount, total: order.total - input.amount }).where(eq(orders.id, order.id));
      await db.update(payments).set({ amount: order.total - input.amount }).where(eq(payments.orderId, order.id));
      await db.insert(auditEvents).values({ branchId: order.branchId, staffId: ctx.staff.id, orderId: order.id, action: "discount", details: `${order.orderCode}: Rs. ${input.amount} discount — ${input.reason}` });
      return { success: true, total: order.total - input.amount };
    }),
    voidOrder: cashierProcedure.input(z.object({ orderId: z.number().int().positive(), reason: z.string().trim().min(3).max(300) })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const order = (await db.select().from(orders).where(eq(orders.id, input.orderId)).limit(1))[0];
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      scopeBranch(ctx.staff, order.branchId);
      if (order.paymentStatus === "paid") throw new TRPCError({ code: "CONFLICT", message: "Refund settled orders through the owner refund workflow." });
      return transitionOrder(order.id, "cancelled", ctx.staff, input.reason);
    }),
  }),
  kitchen: router({
    activeOrders: kitchenProcedure.input(z.object({ branchId: z.number().int().positive().optional() }).optional()).query(async ({ ctx, input }) => hydrateOrders(await requireDb(), scopeBranch(ctx.staff, input?.branchId), ["pending", "accepted", "preparing", "ready"])),
    setStatus: kitchenProcedure.input(z.object({ orderId: z.number().int().positive(), status: z.enum(["accepted", "preparing", "ready", "rejected"]), reason: z.string().max(300).optional() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const order = (await db.select().from(orders).where(eq(orders.id, input.orderId)).limit(1))[0];
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      scopeBranch(ctx.staff, order.branchId);
      return transitionOrder(order.id, input.status, ctx.staff, input.reason);
    }),
    lateThreshold: kitchenProcedure.input(z.object({ branchId: z.number().int().positive().optional() }).optional()).query(async ({ ctx, input }) => {
      const branchId = scopeBranch(ctx.staff, input?.branchId);
      const db = await requireDb();
      const row = branchId ? (await db.select().from(restaurantSettings).where(eq(restaurantSettings.branchId, branchId)).limit(1))[0]
        : (await db.select().from(restaurantSettings).limit(1))[0];
      return row?.lateOrderMinutes ?? 15;
    }),
  }),
  waiter: router({
    feed: waiterProcedure.input(z.object({ branchId: z.number().int().positive().optional() }).optional()).query(async ({ ctx, input }) => {
      const db = await requireDb();
      const branchId = scopeBranch(ctx.staff, input?.branchId);
      const requests = await db.select().from(waiterRequests).where(eq(waiterRequests.status, "open")).orderBy(desc(waiterRequests.createdAt));
      const ready = await db.select().from(orders).where(eq(orders.status, "ready")).orderBy(desc(orders.createdAt));
      const tables = await db.select().from(restaurantTables);
      const filteredRequests = requests.filter(row => !branchId || row.branchId === branchId).map(row => ({ ...row, tableNumber: tables.find(table => table.id === row.tableId)?.tableNumber ?? 0 }));
      const filteredReady = ready.filter(row => (!branchId || row.branchId === branchId) && row.serviceType === "dine_in").map(row => ({ ...row, tableNumber: tables.find(table => table.id === row.tableId)?.tableNumber ?? null }));
      return { requests: filteredRequests, readyOrders: filteredReady };
    }),
    resolveRequest: waiterProcedure.input(z.object({ requestId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const request = (await db.select().from(waiterRequests).where(eq(waiterRequests.id, input.requestId)).limit(1))[0];
      if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Request not found." });
      scopeBranch(ctx.staff, request.branchId);
      await db.update(waiterRequests).set({ status: "resolved", resolvedAt: new Date() }).where(eq(waiterRequests.id, request.id));
      const open = await db.select().from(waiterRequests).where(and(eq(waiterRequests.tableId, request.tableId), eq(waiterRequests.status, "open")));
      const table = (await db.select().from(restaurantTables).where(eq(restaurantTables.id, request.tableId)).limit(1))[0];
      if (table && !open.length && table.status !== "free") await db.update(restaurantTables).set({ status: "occupied" }).where(eq(restaurantTables.id, table.id));
      return { success: true };
    }),
    markDelivered: waiterProcedure.input(z.object({ orderId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const order = (await db.select().from(orders).where(eq(orders.id, input.orderId)).limit(1))[0];
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      scopeBranch(ctx.staff, order.branchId);
      return transitionOrder(order.id, "served", ctx.staff);
    }),
  }),
  owner: router({
    branches: ownerProcedure.query(async () => (await requireDb()).select().from(branches).orderBy(branches.id)),
    analytics: ownerProcedure.input(z.object({ branchId: z.number().int().positive().optional() }).optional()).query(async ({ input }) => {
      const db = await requireDb();
      const allOrders = await db.select().from(orders).where(input?.branchId ? eq(orders.branchId, input.branchId) : undefined).orderBy(desc(orders.createdAt)).limit(2000);
      const start = pkTodayStart();
      const today = allOrders.filter(row => row.createdAt >= start);
      const paidToday = today.filter(row => row.paymentStatus === "paid");
      const grossSales = paidToday.reduce((sum, row) => sum + row.total + row.discountAmount, 0);
      const netSales = paidToday.reduce((sum, row) => sum + row.total, 0);
      const paidIds = paidToday.map(row => row.id);
      const itemRows = paidIds.length ? await db.select().from(orderItems).where(inArray(orderItems.orderId, paidIds)) : [];
      const byItem = new Map<string, { name: string; quantity: number; sales: number }>();
      for (const line of itemRows) {
        const record = byItem.get(line.itemName) ?? { name: line.itemName, quantity: 0, sales: 0 };
        record.quantity += line.quantity; record.sales += line.unitPrice * line.quantity; byItem.set(line.itemName, record);
      }
      const paymentsByMethod = paymentMethods.map(method => ({ method, amount: paidToday.filter(row => row.paymentMethod === method).reduce((sum, row) => sum + row.total, 0) }));
      const audit = await db.select().from(auditEvents).where(input?.branchId ? eq(auditEvents.branchId, input.branchId) : undefined).orderBy(desc(auditEvents.createdAt)).limit(12);
      const feedbackRows = await db.select({ rating: ratings, order: orders }).from(ratings).innerJoin(orders, eq(ratings.orderId, orders.id)).where(input?.branchId ? eq(orders.branchId, input.branchId) : undefined).orderBy(desc(ratings.createdAt)).limit(12);
      const settings = input?.branchId ? (await db.select().from(restaurantSettings).where(eq(restaurantSettings.branchId, input.branchId)).limit(1))[0] : null;
      const allSettings = !input?.branchId ? await db.select().from(restaurantSettings) : [];
      return {
        grossSales, netSales, totalOrders: today.length, averageOrderValue: today.length ? Math.round(netSales / today.length) : 0,
        paymentsByMethod, topDishes: [...byItem.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5),
        audit, feedback: feedbackRows.map(row => ({ ...row.rating, orderCode: row.order.orderCode })),
        lateOrderMinutes: settings?.lateOrderMinutes ?? Math.min(...allSettings.map(row => row.lateOrderMinutes), 15),
        allOrders: allOrders.slice(0, 12),
      };
    }),
    inventory: ownerProcedure.query(async () => {
      const db = await requireDb();
      const ingredientRows = await db.select({ ingredient: ingredients, branchName: branches.name }).from(ingredients).innerJoin(branches, eq(ingredients.branchId, branches.id)).orderBy(ingredients.branchId, ingredients.name);
      const itemRows = await db.select({ item: menuItems, branchName: branches.name }).from(menuItems).innerJoin(branches, eq(menuItems.branchId, branches.id)).where(eq(menuItems.isActive, true)).orderBy(menuItems.branchId, menuItems.name);
      return { ingredients: ingredientRows.map(row => ({ ...row.ingredient, branchName: row.branchName, lowStock: row.ingredient.stockQuantity <= row.ingredient.reorderThreshold })), items: itemRows.map(row => ({ ...row.item, branchName: row.branchName, lowStock: row.item.stockQuantity <= row.item.reorderThreshold })) };
    }),
    updateStock: ownerProcedure.input(z.object({ kind: z.enum(["ingredient", "menu_item"]), id: z.number().int().positive(), quantity: z.number().int().min(0).max(100000), reason: z.string().max(300).optional() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      let branchId: number;
      let itemName: string;
      if (input.kind === "ingredient") {
        const row = (await db.select().from(ingredients).where(eq(ingredients.id, input.id)).limit(1))[0];
        if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Ingredient not found." });
        branchId = row.branchId; itemName = row.name;
        await db.update(ingredients).set({ stockQuantity: input.quantity }).where(eq(ingredients.id, input.id));
      } else {
        const row = (await db.select().from(menuItems).where(eq(menuItems.id, input.id)).limit(1))[0];
        if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Menu item not found." });
        branchId = row.branchId; itemName = row.name;
        await db.update(menuItems).set({ stockQuantity: input.quantity }).where(eq(menuItems.id, input.id));
      }
      await db.insert(auditEvents).values({ branchId, staffId: ctx.staff.id, action: "stock", details: `${itemName} stock set to ${input.quantity}${input.reason ? ` — ${input.reason}` : ""}` });
      return { success: true };
    }),
    categories: ownerProcedure.input(z.object({ branchId: z.number().int().positive() })).query(async ({ input }) => (await requireDb()).select().from(menuCategories).where(eq(menuCategories.branchId, input.branchId)).orderBy(menuCategories.sortOrder)),
    saveCategory: ownerProcedure.input(z.object({ id: z.number().int().positive().optional(), branchId: z.number().int().positive(), name: z.string().trim().min(2).max(100), nameUr: z.string().trim().min(1).max(120), sortOrder: z.number().int().min(0).max(100).default(0) })).mutation(async ({ input }) => {
      const db = await requireDb();
      if (input.id) await db.update(menuCategories).set({ branchId: input.branchId, name: input.name, nameUr: input.nameUr, sortOrder: input.sortOrder }).where(eq(menuCategories.id, input.id));
      else await db.insert(menuCategories).values({ branchId: input.branchId, name: input.name, nameUr: input.nameUr, sortOrder: input.sortOrder });
      return { success: true };
    }),
    deleteCategory: ownerProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input }) => {
      const db = await requireDb();
      const items = await db.select().from(menuItems).where(eq(menuItems.categoryId, input.id)).limit(1);
      if (items.length) throw new TRPCError({ code: "CONFLICT", message: "Move or remove the category’s menu items first." });
      await db.delete(menuCategories).where(eq(menuCategories.id, input.id));
      return { success: true };
    }),
    saveMenuItem: ownerProcedure.input(z.object({ id: z.number().int().positive().optional(), branchId: z.number().int().positive(), categoryId: z.number().int().positive(), name: z.string().trim().min(2).max(120), nameUr: z.string().trim().min(1).max(160), description: z.string().max(1000), descriptionUr: z.string().max(1000), price: z.number().int().min(0).max(500000), discountPercent: z.number().int().min(0).max(90).default(0), imagePath: z.string().startsWith("/").max(255), stockQuantity: z.number().int().min(0).max(100000), reorderThreshold: z.number().int().min(0).max(100000), modifiersJson: z.string().max(5000).default("[]") })).mutation(async ({ input }) => {
      const db = await requireDb();
      const category = (await db.select().from(menuCategories).where(and(eq(menuCategories.id, input.categoryId), eq(menuCategories.branchId, input.branchId))).limit(1))[0];
      if (!category) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a category from the same branch." });
      const values = { branchId: input.branchId, categoryId: input.categoryId, name: input.name, nameUr: input.nameUr, description: input.description, descriptionUr: input.descriptionUr, price: input.price, discountPercent: input.discountPercent, imagePath: input.imagePath, stockQuantity: input.stockQuantity, reorderThreshold: input.reorderThreshold, modifiersJson: input.modifiersJson, isActive: true };
      if (input.id) await db.update(menuItems).set(values).where(eq(menuItems.id, input.id));
      else await db.insert(menuItems).values(values);
      return { success: true };
    }),
    deleteMenuItem: ownerProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input }) => {
      const db = await requireDb();
      await db.update(menuItems).set({ isActive: false }).where(eq(menuItems.id, input.id));
      return { success: true };
    }),
    staff: ownerProcedure.query(async () => {
      const db = await requireDb();
      return db.select({ id: staffAccounts.id, branchId: staffAccounts.branchId, name: staffAccounts.name, email: staffAccounts.email, role: staffAccounts.role, isActive: staffAccounts.isActive }).from(staffAccounts).orderBy(staffAccounts.id);
    }),
    updateStaffRole: ownerProcedure.input(z.object({ staffId: z.number().int().positive(), role: z.enum(["owner", "cashier", "kitchen", "waiter"]) })).mutation(async ({ input }) => {
      const db = await requireDb();
      await db.update(staffAccounts).set({ role: input.role }).where(eq(staffAccounts.id, input.staffId));
      return { success: true };
    }),
    setLateThreshold: ownerProcedure.input(z.object({ branchId: z.number().int().positive(), minutes: z.number().int().min(5).max(120) })).mutation(async ({ input }) => {
      const db = await requireDb();
      await db.insert(restaurantSettings).values({ branchId: input.branchId, lateOrderMinutes: input.minutes }).onDuplicateKeyUpdate({ set: { lateOrderMinutes: input.minutes } });
      return { success: true };
    }),
  }),
});
