import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, Check, Clock3, Download, Printer, Share2, Star, UtensilsCrossed, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import type { AppRouter } from "../../../server/routers";
import type { inferRouterOutputs } from "@trpc/server";
import { formatElapsed, money, splitEqually, tr, strings, type Language, type MessageKey } from "@/lib/restaurant";

const statusOrder = ["pending", "accepted", "preparing", "ready", "served"] as const;
const statusMessages: Record<string, MessageKey> = { pending: "pending", accepted: "accepted", preparing: "preparing", ready: "ready", served: "served", rejected: "cancelOrder", cancelled: "cancelOrder" };
const requestMessages: Record<string, MessageKey> = { need_water: "needWater", request_bill: "requestBill", clean_table: "cleanTable" };

export default function OrderTracking({ orderCode }: { orderCode: string }) {
  const [, setLocation] = useLocation();
  const [language] = useState<Language>(() => { try { return localStorage.getItem("dastarkh.language") === "ur" ? "ur" : "en"; } catch { return "en"; } });
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitMode, setSplitMode] = useState<"equal" | "items">("equal");
  const [people, setPeople] = useState(2);
  const [assignments, setAssignments] = useState<Record<number, number>>({});
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");
  const [notice, setNotice] = useState("");
  const t = (key: MessageKey) => tr(language, key);
  const orderQuery = trpc.restaurant.orders.byCode.useQuery({ orderCode }, { refetchInterval: 3000, retry: 1 });
  const waiterCall = trpc.restaurant.waiterCall.useMutation({ onSuccess: () => setNotice(t("serviceRequestSent")) });
  const rateMutation = trpc.restaurant.orders.rate.useMutation({ onSuccess: () => { setNotice(t("feedbackThanks")); void orderQuery.refetch(); } });
  const order = orderQuery.data;
  const activeIndex = order ? statusOrder.indexOf(order.status as typeof statusOrder[number]) : -1;
  const splitAmounts = useMemo(() => {
    if (!order) return [] as number[];
    if (splitMode === "equal") return splitEqually(order.total, people);
    const totals = Array.from({ length: people }, () => 0);
    order.items.forEach((item, index) => { const recipient = Math.min(people - 1, Math.max(0, assignments[index] ?? 0)); totals[recipient] += item.unitPrice * item.quantity; });
    return totals;
  }, [order, splitMode, people, assignments]);
  const elapsed = order ? formatElapsed(order.createdAt) : "0m";

  async function shareReceipt() {
    if (!order) return;
    const summary = [
      `Dastarkh · ${order.orderCode}`,
      `Branch: ${order.branchName}`,
      ...order.items.map(item => `${item.quantity} × ${item.itemName} — ${money(item.unitPrice * item.quantity)}`),
      `Total: ${money(order.total)}`,
    ].join("\n");
    try { await fetch("/api/receipt/share", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderCode }) }); } catch { /* wa.me remains available when the audit hook is offline */ }
    window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, "_blank", "noopener,noreferrer");
  }

  function downloadReceipt() {
    if (!order) return;
    const text = ["DASTARKH · LAHORE", order.orderCode, new Date(order.createdAt).toLocaleString("en-PK"), `Customer: ${order.customerName}`, "--------------------------------", ...order.items.map(item => `${item.quantity} x ${item.itemName}  ${money(item.unitPrice * item.quantity)}`), "--------------------------------", `Total: ${money(order.total)}`, `Payment: ${order.paymentMethod.toUpperCase()}`].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `${order.orderCode}-receipt.txt`; link.click(); URL.revokeObjectURL(link.href);
  }

  if (orderQuery.isLoading) return <main className="tracking-page"><div className="loading-menu">Loading your order…</div></main>;
  if (!order) return <main className="tracking-page"><div className="empty-state"><h1>We couldn’t find that order.</h1><button className="primary-button" onClick={() => setLocation("/")}>{t("backMenu")}</button></div></main>;

  return <main className="tracking-page">
    <header className="tracking-header"><button className="back-link" onClick={() => setLocation("/")}><ArrowLeft size={16} />{t("backMenu")}</button><a className="brand-lockup" href="/"><span className="brand-mark"><UtensilsCrossed size={20} /></span><span><strong>Dastarkh</strong><small>GOOD FOOD, SHARED</small></span></a><span className="order-eta"><Clock3 size={15} />{order.status === "served" ? t("servedMessage") : `~${Math.max(1, order.estimatedMinutes - Number(elapsed.replace(/\D/g, "")))} mins`}</span></header>
    <section className="tracking-main">
      <div className="tracking-title"><p className="eyebrow">{order.branchName} · {order.serviceType.replace("_", " ")}</p><h1>{t("order")} <em>#{order.orderCode}</em></h1><p>{order.customerName}{order.tableId ? ` · ${t("table")} ${order.tableId}` : ""} · {t("elapsed")} {elapsed}</p>
        {order.paymentMethod !== "cash" && <span className="simulation-pill"><Check size={13} />{t("simulated")}</span>}
      </div>
      {order.status === "rejected" || order.status === "cancelled" ? <div className="order-cancelled"><strong>{order.status === "rejected" ? "The kitchen couldn’t accept this order." : "This order was cancelled."}</strong><p>{order.reason}</p></div> : <section className="progress-card"><div className="progress-head"><span className="live-pulse" />{t(statusMessages[order.status] ?? "pending")}</div><div className="order-progress">{statusOrder.map((step, index) => <div className={`progress-step ${index <= activeIndex ? "done" : ""} ${index === activeIndex ? "current" : ""}`} key={step}><span className="progress-dot">{index < activeIndex ? <Check size={12} /> : index + 1}</span><span>{t(statusMessages[step])}</span></div>)}</div><p className="progress-note">{order.status === "served" ? t("servedMessage") : `Kitchen timing is updated as your order moves through each stage.`}</p></section>}

      {order.tableId && order.status !== "rejected" && order.status !== "cancelled" && <section className="request-card"><div><p className="eyebrow">{t("quickActions")}</p><h2>{t("waiter")}</h2></div><div className="request-actions">{(["need_water", "request_bill", "clean_table"] as const).map(requestType => <button key={requestType} onClick={() => { waiterCall.mutate({ branchId: order.branchId, tableId: order.tableId!, orderId: order.id, requestType }); setTimeout(() => setNotice(""), 2500); }} disabled={waiterCall.isPending}><span>{requestType === "need_water" ? "↗" : requestType === "request_bill" ? "Rs" : "✦"}</span>{t(requestMessages[requestType])}</button>)}</div></section>}

      <div className="tracking-grid"><section className="receipt-card"><div className="receipt-header"><div><p className="eyebrow">{t("receipt")}</p><h2>{order.items.length} {order.items.length === 1 ? "item" : "items"}</h2></div><button className="text-button" onClick={() => setReceiptOpen(!receiptOpen)}>{receiptOpen ? t("close") : t("receipt")}</button></div>
        <div className="receipt-lines">{order.items.map(line => <div className="receipt-line" key={line.id}><span><b>{line.quantity}×</b> {line.itemName}{line.modifiers && line.modifiers !== "[]" && <small>{line.modifiers}</small>}</span><strong>{money(line.unitPrice * line.quantity)}</strong></div>)}</div><div className="receipt-total"><span>{t("total")}</span><strong>{money(order.total)}</strong></div>
        {receiptOpen && <div className="receipt-more"><p>{order.customerName} · {order.customerPhone}</p><p>{new Date(order.createdAt).toLocaleString("en-PK")}</p><p>{t("payment")}: {order.paymentMethod.toUpperCase()} {order.paymentStatus === "paid" ? `· ${t("paymentPaid")}` : `· ${t("paymentPending")}`}</p></div>}
        <div className="receipt-actions"><button className="outline-button" onClick={downloadReceipt}><Download size={15} />Download</button><button className="outline-button" onClick={() => window.print()}><Printer size={15} />{t("print")}</button><button className="outline-button whatsapp-button" onClick={() => void shareReceipt()}><Share2 size={15} />{t("share")}</button></div>
        <button className="split-link" onClick={() => setSplitOpen(true)}>{t("split")} <span>→</span></button>
      </section>
      <aside className="tracking-aside"><div className="support-note"><span className="support-icon"><UtensilsCrossed size={17} /></span><p><strong>We’ve got your table.</strong><br />{order.status === "served" ? "Hope you enjoy every bite." : "We’ll keep this page up to date as the kitchen works."}</p></div>
        {order.status === "served" && (order.rating ? <div className="rating-box"><p className="eyebrow">{t("rating")}</p><div className="stars-display">{"★".repeat(order.rating.stars)}<span>{"★".repeat(5 - order.rating.stars)}</span></div><p>{order.rating.comment || t("feedbackThanks")}</p></div> : <div className="rating-box"><p className="eyebrow">{t("rating")}</p><div className="star-picker">{[1, 2, 3, 4, 5].map(value => <button key={value} aria-label={`${value} stars`} onClick={() => setStars(value)} className={value <= stars ? "selected" : ""}><Star size={20} fill="currentColor" /></button>)}</div><textarea value={comment} onChange={event => setComment(event.target.value)} rows={3} maxLength={1000} placeholder={t("feedback")} /><button className="primary-button full-button" onClick={() => rateMutation.mutate({ orderId: order.id, stars, comment })} disabled={rateMutation.isPending}>{t("send")}</button></div>)}
        <div className="receipt-brand-note"><span>“</span><p>Good food tastes better<br />when it’s shared.</p></div>
      </aside></div>
      {notice && <div className="notice-toast" role="status"><Check size={16} />{notice}</div>}
    </section>

    {splitOpen && <div className="modal-scrim" onClick={() => setSplitOpen(false)}><section className="split-modal" onClick={event => event.stopPropagation()}><button className="icon-button panel-close" onClick={() => setSplitOpen(false)}><X size={18} /></button><p className="eyebrow">{t("split")}</p><h2>{money(order.total)} <span>· {t("total")}</span></h2><div className="split-tabs"><button className={splitMode === "equal" ? "active" : ""} onClick={() => setSplitMode("equal")}>{t("equalSplit")}</button><button className={splitMode === "items" ? "active" : ""} onClick={() => setSplitMode("items")}>{t("itemSplit")}</button></div><label className="people-control">{t("people")}<input type="number" min={1} max={20} value={people} onChange={event => setPeople(Math.max(1, Math.min(20, Number(event.target.value) || 1)))} /></label>
      {splitMode === "items" && <div className="assignment-list">{order.items.map((line, index) => <label key={line.id}><span>{line.quantity}× {line.itemName}<small>{money(line.unitPrice * line.quantity)}</small></span><select value={assignments[index] ?? 0} onChange={event => setAssignments(previous => ({ ...previous, [index]: Number(event.target.value) }))}>{Array.from({ length: people }, (_, person) => <option key={person} value={person}>{t("person")} {person + 1}</option>)}</select></label>)}</div>}
      <div className="share-summary">{splitAmounts.map((amount, index) => <div key={index}><span>{t("person")} {index + 1}</span><strong>{money(amount)}</strong></div>)}</div><p className="subtle-note">{t("splitNote")}</p><button className="primary-button full-button" onClick={() => setSplitOpen(false)}>{t("close")}</button></section></div>}
  </main>;
}
