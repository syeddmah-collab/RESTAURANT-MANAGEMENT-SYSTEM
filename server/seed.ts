import { and, eq } from "drizzle-orm";
import { closeDb, getDb } from "./db";
import { hashPassword } from "./_core/staffAuth";
import {
  auditEvents, branches, ingredients, menuCategories, menuItemIngredients, menuItems,
  orderItems, orders, payments, ratings, restaurantSettings, restaurantTables, seedState, staffAccounts,
} from "../drizzle/schema";

const menu = [
  { key: "karahi", category: 3, name: "Chicken Karahi", ur: "چکن کڑاہی", description: "Wok-tossed chicken, ripe tomatoes, green chilli and fresh ginger.", descriptionUr: "ٹماٹر، ہری مرچ اور تازہ ادرک کے ساتھ کڑاہی چکن۔", price: 1850, image: "/images/chicken-karahi.jpg", stock: 30, reorder: 5, ingredient: "Chicken", spice: true },
  { key: "handi", category: 3, name: "Chicken Handi", ur: "چکن ہانڈی", description: "Creamy handi simmered with warm spices and a touch of kasuri methi.", descriptionUr: "خوشبودار مصالحوں اور کسوری میتھی کے ساتھ کریمی ہانڈی۔", price: 1690, image: "/images/chicken-handi.jpg", stock: 24, reorder: 4, ingredient: "Chicken", spice: true },
  { key: "zinger", category: 1, name: "Zinger Burger", ur: "زنگر برگر", description: "Crispy chicken, house sauce, lettuce and pickled onion in a toasted bun.", descriptionUr: "کرسپی چکن، ہاؤس ساس، سلاد اور اچار والے پیاز کے ساتھ۔", price: 790, image: "/images/zinger-burger.jpg", stock: 26, reorder: 5, ingredient: "Burger buns", spice: false },
  { key: "deal", category: 2, name: "Deal 1", ur: "ڈیل ۱", description: "Two zinger burgers, fries and two chilled drinks — made for sharing.", descriptionUr: "دو زنگر برگر، فرائز اور دو ٹھنڈے مشروبات — ساتھ بانٹنے کے لیے۔", price: 1890, image: "/images/zinger-burger.jpg", stock: 18, reorder: 3, ingredient: "Burger buns", spice: false },
  { key: "margarita", category: 4, name: "Mint Margarita", ur: "منٹ مارگریٹا", description: "Fresh mint, citrus and crushed ice. Bright, cool and alcohol-free.", descriptionUr: "تازہ پودینہ، ترش پھل اور برف — ٹھنڈا اور بغیر الکحل۔", price: 480, image: "/images/mint-margarita.jpg", stock: 40, reorder: 8, ingredient: "Fresh mint", spice: false },
  { key: "cooler", category: 4, name: "Lemon Mint Cooler", ur: "لیموں پودینہ کولر", description: "Lemon, mint and sparkling soda over ice.", descriptionUr: "برف کے ساتھ لیموں، پودینہ اور سوڈا۔", price: 420, image: "/images/lemon-lime.jpg", stock: 42, reorder: 8, ingredient: "Fresh mint", spice: false },
  { key: "biryani", category: 1, name: "Chicken Biryani", ur: "چکن بریانی", description: "Aromatic basmati rice, tender chicken and our slow-cooked masala.", descriptionUr: "خوشبودار باسمتی چاول، نرم چکن اور ہمارا دم والا مصالحہ۔", price: 690, image: "/images/chicken-karahi.jpg", stock: 32, reorder: 6, ingredient: "Basmati rice", spice: true },
  { key: "bbq", category: 3, name: "BBQ Platter", ur: "باربی کیو پلیٹر", description: "Smoky grilled chicken tikka with naan, chutney and onion salad.", descriptionUr: "چکن تکہ، نان، چٹنی اور پیاز کے سلاد کے ساتھ۔", price: 2390, image: "/images/chicken-handi.jpg", stock: 16, reorder: 3, ingredient: "Chicken", spice: true },
] as const;

const categories = [
  ["Signature Best Sellers", "مشہور کھانے"],
  ["Deals", "ڈیلز"],
  ["Karahi & BBQ", "کڑاہی اور باربی کیو"],
  ["Beverages", "مشروبات"],
] as const;

async function seed() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_URL is unavailable; cannot seed Dastarkh.");
  const existing = await db.select().from(seedState).where(eq(seedState.version, "dastarkh-demo-v1")).limit(1);
  if (existing.length) {
    console.log("Dastarkh demo seed already applied; preserving existing restaurant data.");
    return;
  }

  await db.transaction(async tx => {
    await tx.insert(branches).values([
      { id: 1, name: "Main Branch", city: "Lahore", address: "Gulberg III, Lahore" },
      { id: 2, name: "Rooftop / Branch 2", city: "Lahore", address: "MM Alam Road, Lahore" },
    ]);
    await tx.insert(restaurantSettings).values([{ branchId: 1, lateOrderMinutes: 15 }, { branchId: 2, lateOrderMinutes: 15 }]);
    await tx.insert(restaurantTables).values([
      ...Array.from({ length: 5 }, (_, index) => ({ id: index + 1, branchId: 1, tableNumber: index + 1, capacity: index < 2 ? 2 : 4 })),
      ...Array.from({ length: 5 }, (_, index) => ({ id: index + 6, branchId: 2, tableNumber: index + 6, capacity: index < 2 ? 2 : 4 })),
    ]);

    for (const branchId of [1, 2]) {
      const base = (branchId - 1) * 10;
      await tx.insert(menuCategories).values(categories.map(([name, nameUr], index) => ({ id: base + index + 1, branchId, name, nameUr, sortOrder: index + 1 })));
      const ingredientNames = ["Chicken", "Burger buns", "Fresh mint", "Basmati rice", "Naan", "Cheese", "Potatoes"];
      await tx.insert(ingredients).values(ingredientNames.map((name, index) => ({ id: base + index + 1, branchId, name, unit: "portions", stockQuantity: [80, 65, 60, 72, 80, 48, 70][index], reorderThreshold: [12, 10, 10, 12, 12, 8, 12][index] })));
      const rows = menu.map((item, index) => ({
        id: base + index + 1,
        branchId,
        categoryId: base + item.category,
        name: item.name,
        nameUr: item.ur,
        description: item.description,
        descriptionUr: item.descriptionUr,
        price: item.price,
        discountPercent: item.key === "deal" ? 5 : 0,
        imagePath: item.image,
        stockQuantity: item.stock,
        reorderThreshold: item.reorder,
        modifiersJson: JSON.stringify(item.spice
          ? [{ id: "spice", name: "Spice level", options: ["Mild", "Medium", "Hot"] }, { id: "naan", name: "Add naan", options: ["None", "1 naan + Rs. 90"] }]
          : item.key === "zinger" ? [{ id: "cheese", name: "Extra cheese", options: ["No", "Add + Rs. 120"] }]
          : []),
      }));
      await tx.insert(menuItems).values(rows);
      const ingredientIds: Record<string, number> = Object.fromEntries(ingredientNames.map((name, index) => [name, base + index + 1]));
      await tx.insert(menuItemIngredients).values(menu.map((item, index) => ({ menuItemId: base + index + 1, ingredientId: ingredientIds[item.ingredient], quantityRequired: 1 })));
    }

    const accounts = [
      { branchId: null, name: "Ayesha Mahmood", email: "owner@dastarkh.pk", password: "Owner123!", role: "owner" as const },
      { branchId: 1, name: "Bilal Ahmed", email: "cashier@dastarkh.pk", password: "Cashier123!", role: "cashier" as const },
      { branchId: 1, name: "Sana Iqbal", email: "kitchen@dastarkh.pk", password: "Kitchen123!", role: "kitchen" as const },
      { branchId: 1, name: "Hamza Raza", email: "waiter@dastarkh.pk", password: "Waiter123!", role: "waiter" as const },
    ];
    await tx.insert(staffAccounts).values(accounts.map(({ password, ...account }) => ({ ...account, passwordHash: hashPassword(password) })));

    const today = new Date();
    for (const branchId of [1, 2]) {
      const base = (branchId - 1) * 10;
      for (let index = 0; index < 14; index++) {
        const dayOffset = index % 7;
        const createdAt = new Date(today.getTime() - dayOffset * 24 * 60 * 60 * 1000 - (index % 4) * 60 * 60 * 1000);
        const menuIndex = [0, 2, 6, 4, 3, 0, 1, 7, 2, 6, 0, 5, 2, 3][index];
        const item = menu[menuIndex];
        const quantity = index % 5 === 0 ? 2 : 1;
        const unitPrice = Math.round(item.price * (100 - (item.key === "deal" ? 5 : 0)) / 100);
        const orderCode = `ORD-DEMO-${branchId}-${index + 1}`;
        await tx.insert(orders).values({
          orderCode, branchId, tableId: branchId === 1 ? (index % 5) + 1 : (index % 5) + 6,
          serviceType: "dine_in", customerName: ["Sara Khan", "Usman Ali", "Mariam Siddiqui", "Omar Shah"][index % 4],
          customerPhone: "0300-1234567", status: "served", paymentMethod: (["cash", "jazzcash", "easypaisa", "card"] as const)[index % 4], paymentStatus: "paid",
          subtotal: unitPrice * quantity, total: unitPrice * quantity, discountAmount: 0, estimatedMinutes: 15,
          createdAt, updatedAt: createdAt,
        });
        const inserted = await tx.select({ id: orders.id }).from(orders).where(eq(orders.orderCode, orderCode)).limit(1);
        const orderId = inserted[0]!.id;
        await tx.insert(orderItems).values({ orderId, menuItemId: base + menuIndex + 1, itemName: item.name, unitPrice, quantity, modifiers: "[]", specialNotes: null });
        await tx.insert(payments).values({ orderId, method: (["cash", "jazzcash", "easypaisa", "card"] as const)[index % 4], amount: unitPrice * quantity, status: "paid", simulated: index % 4 !== 0, createdAt });
        if (index % 5 === 0) await tx.insert(ratings).values({ orderId, stars: 4 + (index % 2), comment: index % 2 ? "Loved the karahi and quick service." : "Fresh, generous portions.", createdAt });
      }
    }
    await tx.insert(auditEvents).values({ branchId: 1, staffId: null, orderId: null, action: "seed", details: "Dastarkh sample sales and initial demo configuration added.", createdAt: new Date() });
    await tx.insert(seedState).values({ version: "dastarkh-demo-v1" });
  });
  console.log("Dastarkh demo data seeded successfully. Demo logins: owner/cashier/kitchen/waiter@dastarkh.pk.");
}

seed().catch(error => {
  console.error("Dastarkh seed failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(async () => {
  try { await closeDb(); } catch (error) { console.error("Database pool shutdown failed:", error instanceof Error ? error.message : String(error)); }
});
