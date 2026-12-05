import type { OrderDraft } from "./restaurant";

const QUEUE_KEY = "dastarkh.pending-orders.v1";
const MENU_PREFIX = "dastarkh.menu.v1.";
export type QueuedOrder = { localId: string; payload: OrderDraft; queuedAt: string };

export function readQueuedOrders(): QueuedOrder[] {
  try {
    const rows = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]") as QueuedOrder[];
    return Array.isArray(rows) ? rows : [];
  } catch { return []; }
}
export function saveQueuedOrders(rows: QueuedOrder[]) {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(rows)); } catch { /* storage may be full/private */ }
}
export function enqueueOrder(payload: OrderDraft) {
  const rows = readQueuedOrders();
  const entry = { localId: `LOCAL-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, payload, queuedAt: new Date().toISOString() };
  saveQueuedOrders([...rows, entry]);
  return entry;
}
export function cacheMenu(branchId: number, menu: unknown) {
  try { localStorage.setItem(`${MENU_PREFIX}${branchId}`, JSON.stringify({ savedAt: new Date().toISOString(), menu })); } catch { /* keep ordering usable if quota is unavailable */ }
}
export function readCachedMenu<T>(branchId: number): T | null {
  try {
    const saved = JSON.parse(localStorage.getItem(`${MENU_PREFIX}${branchId}`) ?? "null") as { menu: T } | null;
    return saved?.menu ?? null;
  } catch { return null; }
}
export function useConnectionStatus(setOnline: (online: boolean) => void) {
  if (typeof window === "undefined") return () => undefined;
  const online = () => setOnline(true);
  const offline = () => setOnline(false);
  window.addEventListener("online", online);
  window.addEventListener("offline", offline);
  return () => { window.removeEventListener("online", online); window.removeEventListener("offline", offline); };
}
