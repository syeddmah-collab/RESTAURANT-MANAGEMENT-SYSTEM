import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { auditEvents, orders } from "../../drizzle/schema";
import { getDb } from "../db";

export function registerReceiptHooks(app: Express) {
  app.post("/api/receipt/share", async (req: Request, res: Response) => {
    const orderCode = typeof req.body?.orderCode === "string" ? req.body.orderCode.trim() : "";
    if (!/^ORD-[A-Z0-9-]{5,25}$/.test(orderCode)) {
      res.status(400).json({ error: "A valid order code is required." });
      return;
    }
    try {
      const db = await getDb();
      if (!db) { res.status(503).json({ error: "Receipt service unavailable." }); return; }
      const order = (await db.select().from(orders).where(eq(orders.orderCode, orderCode)).limit(1))[0];
      if (!order) { res.status(404).json({ error: "Order not found." }); return; }
      await db.insert(auditEvents).values({ branchId: order.branchId, orderId: order.id, action: "receipt_share", details: `${order.orderCode}: WhatsApp receipt share requested.` });
      res.json({ success: true, webhookReady: true });
    } catch (error) {
      console.error("Receipt share hook failed", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "Unable to record receipt share." });
    }
  });
}
