import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import QRCode from "qrcode";
import { Activity, ArrowLeft, ArrowRight, BarChart3, Bell, Check, ChefHat, CircleDollarSign, ClipboardList, Clock3, Download, LayoutDashboard, LogOut, MapPinned, Package, Printer, QrCode, RefreshCw, Search, ShieldCheck, ShoppingBag, Star, Table2, Users, UtensilsCrossed, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { trpc } from "@/lib/trpc";
import type { AppRouter } from "../../../server/routers";
import type { inferRouterOutputs } from "@trpc/server";
import { enqueueOrder, readQueuedOrders, saveQueuedOrders, useConnectionStatus } from "@/lib/offline";
import { elapsedMinutes, formatElapsed, money, type OrderDraft, type ServiceType } from "@/lib/restaurant";

const roleLabel = { owner: "Owner", cashier: "Cashier", kitchen: "Kitchen", waiter: "Waiter" } as const;
const rolePath = { owner: "/owner", cashier: "/cashier", kitchen: "/kitchen", waiter: "/waiter" } as const;
const roleIcon = { owner: ShieldCheck, cashier: ClipboardList, kitchen: ChefHat, waiter: UtensilsCrossed } as const;
const statusLabel: Record<string, string> = { pending: "Pending", accepted: "Accepted", preparing: "Preparing", ready: "Ready", served: "Served", rejected: "Rejected", cancelled: "Cancelled" };
const requestLabel: Record<string, string> = { need_water: "Need water", request_bill: "Request bill", clean_table: "Clean table" };
const methodLabel: Record<string, string> = { cash: "Cash", jazzcash: "JazzCash", easypaisa: "Easypaisa", card: "Card" };
const chartColors = ["#17483b", "#d4a548", "#d06b4d", "#79a390"];

type RouterOutputs = inferRouterOutputs<AppRouter>;
type Staff = NonNullable<RouterOutputs["restaurant"]["staff"]["me"]>;
type MenuItem = RouterOutputs["restaurant"]["menu"]["list"]["items"][number];
type OrderRow = RouterOutputs["restaurant"]["cashier"]["orders"][number];
type TableRow = RouterOutputs["restaurant"]["tables"]["map"][number];
type MenuDraft = { id?: number; branchId: number; categoryId: number; name: string; nameUr: string; description: string; descriptionUr: string; price: number; discountPercent: number; imagePath: string; stockQuantity: number; reorderThreshold: number; modifiersJson: string };

export default function Workspace({ expectedRole }: { expectedRole: Staff["role"] }) {
  const [, setLocation] = useLocation();
  const staffQuery = trpc.restaurant.staff.me.useQuery(undefined, { retry: false, refetchOnWindowFocus: false, refetchInterval: 30_000 });
  const staff = staffQuery.data;
  useEffect(() => {
    if (!staffQuery.isLoading && !staff) setLocation("/login");
    else if (staff && staff.role !== expectedRole) setLocation(rolePath[staff.role]);
  }, [staff, staffQuery.isLoading, expectedRole, setLocation]);
  if (staffQuery.isLoading) return <main className="workspace-loading"><span className="loading-orbit" />Checking staff session…</main>;
  if (!staff) return null;
  return <WorkspaceFrame staff={staff} onLogout={async () => { await fetch("/api/staff/logout", { method: "POST", credentials: "include" }); await staffQuery.refetch(); setLocation("/"); }}>
    {staff.role === "owner" ? <OwnerDashboard staff={staff} /> : staff.role === "cashier" ? <CashierDashboard staff={staff} /> : staff.role === "kitchen" ? <KitchenDashboard staff={staff} /> : <WaiterDashboard staff={staff} />}
  </WorkspaceFrame>;
}

function WorkspaceFrame({ staff, onLogout, children }: { staff: Staff; onLogout: () => void; children: React.ReactNode }) {
  const Icon = roleIcon[staff.role];
  return <div className={`workspace-shell role-${staff.role}`}>
    <aside className="workspace-sidebar">
      <a href="/" className="brand-lockup"><span className="brand-mark"><UtensilsCrossed size={19} /></span><span><strong>Dastarkh</strong><small>RESTAURANT OPS</small></span></a>
      <div className="workspace-nav-label">WORKSPACE</div><a href={rolePath[staff.role]} className="workspace-nav active"><Icon size={17} />{roleLabel[staff.role]}<span className="nav-current" /></a>
      <a href="/" className="workspace-nav"><ShoppingBag size={17} />Customer menu<ArrowRight size={14} className="nav-arrow" /></a>
      <div className="sidebar-bottom"><div className="staff-profile"><span className="staff-avatar">{staff.name.slice(0, 1).toUpperCase()}</span><span><strong>{staff.name}</strong><small>{roleLabel[staff.role]} · {staff.email}</small></span></div><button className="signout-button" onClick={onLogout}><LogOut size={15} />Sign out</button><div className="sidebar-branch"><span className="connection-dot" />Dastarkh · Lahore</div></div>
    </aside>
    <main className="workspace-main"><header className="workspace-topbar"><div className="mobile-brand"><span className="brand-mark"><UtensilsCrossed size={17} /></span><b>Dastarkh</b></div><div><p className="eyebrow">RESTAURANT MANAGEMENT</p><h1>{roleLabel[staff.role]} workspace</h1></div><div className="topbar-right"><span className={`live-indicator ${navigator.onLine ? "" : "offline"}`}><span />{navigator.onLine ? "Live" : "Offline"}</span><span className="topbar-date">{new Intl.DateTimeFormat("en-PK", { weekday: "short", day: "numeric", month: "short" }).format(new Date())}</span></div></header>{children}</main>
  </div>;
}

function OwnerDashboard({ staff }: { staff: Staff }) {
  const [branch, setBranch] = useState("all");
  const [tab, setTab] = useState("overview");
  const branchesQuery = trpc.restaurant.owner.branches.useQuery(undefined, { staleTime: 60_000 });
  const branchId = branch === "all" ? undefined : Number(branch);
  const analytics = trpc.restaurant.owner.analytics.useQuery(branchId ? { branchId } : undefined, { refetchInterval: 5_000 });
  const branchRows = branchesQuery.data ?? [];
  const tabs = [{ id: "overview", label: "Overview", icon: LayoutDashboard }, { id: "menu", label: "Menu & categories", icon: UtensilsCrossed }, { id: "inventory", label: "Inventory", icon: Package }, { id: "tables", label: "Tables", icon: Table2 }, { id: "staff", label: "Staff & settings", icon: Users }, { id: "qr", label: "QR codes", icon: QrCode }];
  return <section className="dashboard-page">
    <div className="dashboard-toolbar"><div className="dashboard-tabs">{tabs.map(item => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}><item.icon size={15} />{item.label}</button>)}</div><label className="branch-switcher"><MapPinned size={15} /><select value={branch} onChange={event => setBranch(event.target.value)}><option value="all">All branches</option>{branchRows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label></div>
    {tab === "overview" && <OwnerOverview analytics={analytics.data} loading={analytics.isLoading} branchId={branchId} />}
    {tab === "menu" && <MenuManager branchId={branchId ?? branchRows[0]?.id ?? 1} />}
    {tab === "inventory" && <InventoryManager />}
    {tab === "tables" && <TableMap branchId={branchId} canSettle />}
    {tab === "staff" && <StaffAndSettings staff={staff} branchRows={branchRows} />}
    {tab === "qr" && <QrManager branchId={branchId} />}
  </section>;
}

function OwnerOverview({ analytics, loading, branchId }: { analytics?: RouterOutputs["restaurant"]["owner"]["analytics"]; loading: boolean; branchId?: number }) {
  const top = analytics?.topDishes ?? [];
  return <>
    <div className="section-intro-row"><div><p className="eyebrow">A clear view of every service</p><h2>Today at a glance</h2></div><span className="refresh-hint"><Activity size={14} />Live refresh · 5 sec</span></div>
    <div className="kpi-grid"><KpiCard label="Gross sales" amount={money(analytics?.grossSales ?? 0)} detail="Before discounts" icon={CircleDollarSign} tone="green" loading={loading} /><KpiCard label="Net sales" amount={money(analytics?.netSales ?? 0)} detail="Paid orders" icon={BarChart3} tone="gold" loading={loading} /><KpiCard label="Total orders" amount={String(analytics?.totalOrders ?? 0)} detail="Pakistan time · today" icon={ShoppingBag} tone="rust" loading={loading} /><KpiCard label="Average order" amount={money(analytics?.averageOrderValue ?? 0)} detail="Net sales ÷ today’s orders" icon={Activity} tone="blue" loading={loading} /></div>
    <div className="analytics-grid"><section className="panel-card chart-panel"><div className="panel-heading"><div><p className="eyebrow">PAYMENT MIX</p><h3>Sales by payment method</h3></div><span className="panel-muted">PKR · Rs.</span></div><div className="chart-wrap">{analytics?.paymentsByMethod.some(row => row.amount > 0) ? <ResponsiveContainer width="100%" height="100%"><BarChart data={analytics.paymentsByMethod} margin={{ top: 8, right: 12, left: 0, bottom: 2 }}><CartesianGrid strokeDasharray="3 3" stroke="#e8e4dc" vertical={false} /><XAxis dataKey="method" tickFormatter={value => methodLabel[value] ?? value} tick={{ fill: "#827e74", fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: "#827e74", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={value => `${Math.round(value / 1000)}k`} /><Tooltip formatter={(value: number) => money(value)} labelFormatter={label => methodLabel[String(label)] ?? label} contentStyle={{ borderRadius: 12, borderColor: "#e6e0d5" }} /><Bar dataKey="amount" radius={[6, 6, 0, 0]}>{analytics.paymentsByMethod.map((row, index) => <Cell key={row.method} fill={chartColors[index % chartColors.length]} />)}</Bar></BarChart></ResponsiveContainer> : <div className="chart-empty">Payment totals will appear as today’s orders are settled.</div>}</div></section>
      <section className="panel-card best-panel"><div className="panel-heading"><div><p className="eyebrow">THE CROWD PLEASERS</p><h3>Best sellers</h3></div><span className="rank-label">TOP 5</span></div>{top.length ? <div className="best-list">{top.map((item, index) => <div className="best-row" key={item.name}><span className={`rank rank-${index + 1}`}>{String(index + 1).padStart(2, "0")}</span><span className="best-name"><strong>{item.name}</strong><small>{item.quantity} sold</small></span><strong>{money(item.sales)}</strong></div>)}</div> : <div className="empty-state compact">No paid dishes today.</div>}</section></div>
    <div className="analytics-grid lower-analytics"><section className="panel-card"><div className="panel-heading"><div><p className="eyebrow">VOICE OF THE GUEST</p><h3>Feedback summary</h3></div><span className="rank-label"><Star size={13} fill="currentColor" /> {analytics?.feedback.length ? (analytics.feedback.reduce((sum, row) => sum + row.stars, 0) / analytics.feedback.length).toFixed(1) : "—"}</span></div>{analytics?.feedback.length ? <div className="feedback-list">{analytics.feedback.slice(0, 4).map(row => <div className="feedback-row" key={row.id}><span className="feedback-stars">{"★".repeat(row.stars)}<i>{"★".repeat(5 - row.stars)}</i></span><span>{row.comment || "No written comment"}</span><small>{row.orderCode}</small></div>)}</div> : <p className="empty-state compact">Guest comments will appear here after their meals.</p>}</section>
      <section className="panel-card"><div className="panel-heading"><div><p className="eyebrow">ACCOUNTABILITY</p><h3>Void & refund log</h3></div><span className="rank-label">RECENT</span></div>{analytics?.audit.filter(row => ["void", "reject", "refund"].includes(row.action)).length ? <div className="audit-list">{analytics.audit.filter(row => ["void", "reject", "refund"].includes(row.action)).map(row => <div className="audit-row" key={row.id}><span className="audit-dot" /><div><strong>{row.action.toUpperCase()}</strong><p>{row.details}</p></div><time>{new Date(row.createdAt).toLocaleTimeString("en-PK", { hour: "numeric", minute: "2-digit" })}</time></div>)}</div> : <p className="empty-state compact">No voids or refunds recorded.</p>}</section></div>
    <div className="owner-footnote"><span><span className="connection-dot" /> Live business data</span><span>{branchId ? "Branch-specific view" : "Aggregated all-branch view"} · PKR</span></div>
  </>;
}

function KpiCard({ label, amount, detail, icon: Icon, tone, loading }: { label: string; amount: string; detail: string; icon: typeof Activity; tone: string; loading: boolean }) {
  return <article className="kpi-card"><div className={`kpi-icon ${tone}`}><Icon size={18} /></div><span className="kpi-label">{label}</span><strong>{loading ? "—" : amount}</strong><small>{detail}</small><span className={`kpi-corner ${tone}`} /></article>;
}

function MenuManager({ branchId }: { branchId: number }) {
  const menuQuery = trpc.restaurant.menu.list.useQuery({ branchId }, { refetchInterval: 10_000 });
  const categoriesQuery = trpc.restaurant.owner.categories.useQuery({ branchId });
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<MenuDraft | null>(null);
  const [message, setMessage] = useState("");
  const saveItem = trpc.restaurant.owner.saveMenuItem.useMutation({ onSuccess: async () => { await utils.restaurant.menu.list.invalidate(); setDraft(null); setMessage("Menu item saved."); } });
  const saveCategory = trpc.restaurant.owner.saveCategory.useMutation({ onSuccess: async () => { await utils.restaurant.owner.categories.invalidate(); setMessage("Category saved."); } });
  const deleteCategory = trpc.restaurant.owner.deleteCategory.useMutation({ onSuccess: async () => { await utils.restaurant.owner.categories.invalidate(); setMessage("Category removed."); }, onError: error => setMessage(error.message) });
  const deleteItem = trpc.restaurant.owner.deleteMenuItem.useMutation({ onSuccess: async () => { await utils.restaurant.menu.list.invalidate(); setMessage("Menu item hidden from guests."); } });
  const categories = categoriesQuery.data ?? [];
  function startEdit(item?: MenuItem) {
    setDraft(item ? { id: item.id, branchId, categoryId: item.categoryId, name: item.name, nameUr: item.nameUr, description: item.description, descriptionUr: item.descriptionUr, price: item.price, discountPercent: item.discountPercent, imagePath: item.imagePath, stockQuantity: item.stockQuantity, reorderThreshold: item.reorderThreshold, modifiersJson: item.modifiersJson } : { branchId, categoryId: categories[0]?.id ?? 0, name: "", nameUr: "", description: "", descriptionUr: "", price: 0, discountPercent: 0, imagePath: "/images/chicken-karahi.jpg", stockQuantity: 0, reorderThreshold: 0, modifiersJson: "[]" });
  }
  async function createCategory() {
    const name = window.prompt("Category name in English"); if (!name) return;
    const nameUr = window.prompt("Category name in Urdu", "نئی قسم"); if (!nameUr) return;
    await saveCategory.mutateAsync({ branchId, name, nameUr, sortOrder: categories.length + 1 });
  }
  return <section className="management-section"><div className="section-intro-row"><div><p className="eyebrow">DISHES, PRICES & DEALS</p><h2>Menu management</h2><p className="section-copy">Changes appear on the guest menu after the next refresh.</p></div><div className="action-cluster"><button className="outline-button" onClick={() => void createCategory()}><PlusIcon />Add category</button><button className="primary-button" onClick={() => startEdit()}><PlusIcon />Add menu item</button></div></div>
    <div className="category-admin-row"><strong>Categories</strong>{categories.map(category => <span className="category-admin-chip" key={category.id}>{category.name}<button title={`Edit ${category.name}`} onClick={async () => { const name = window.prompt("Category name in English", category.name); if (!name) return; const nameUr = window.prompt("Category name in Urdu", category.nameUr); if (!nameUr) return; await saveCategory.mutateAsync({ id: category.id, branchId, name, nameUr, sortOrder: category.sortOrder }); }}>✎</button><button title={`Delete ${category.name}`} onClick={() => deleteCategory.mutate({ id: category.id })}>×</button></span>)}</div>
    {message && <div className="inline-notice"><Check size={15} />{message}<button onClick={() => setMessage("")}><X size={14} /></button></div>}
    <div className="admin-menu-list">{(menuQuery.data?.items ?? []).map(item => <article className="admin-menu-row" key={item.id}><img src={item.imagePath} alt="" /><div className="admin-menu-copy"><strong>{item.name}</strong><small>{categories.find(row => row.id === item.categoryId)?.name} · {item.discountPercent ? `${item.discountPercent}% discount` : "Regular price"}</small></div><span className={item.outOfStock ? "stock-status red" : item.lowStock ? "stock-status amber" : "stock-status green"}>{item.outOfStock ? "Out of stock" : item.lowStock ? `Low · ${item.stockQuantity}` : `${item.stockQuantity} portions`}</span><strong className="admin-price">{money(item.price)}</strong><button className="mini-icon-button" onClick={() => startEdit(item)} aria-label={`Edit ${item.name}`}><Search size={15} /></button><button className="mini-icon-button danger" onClick={() => { if (window.confirm(`Hide ${item.name} from the guest menu?`)) deleteItem.mutate({ id: item.id }); }} aria-label={`Hide ${item.name}`}><X size={15} /></button></article>)}</div>
    {draft && <div className="modal-scrim" onClick={() => setDraft(null)}><section className="editor-modal" onClick={event => event.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">MENU EDITOR</p><h2>{draft.id ? "Edit dish" : "Add a menu item"}</h2></div><button className="icon-button" onClick={() => setDraft(null)}><X size={18} /></button></div><form className="menu-editor-form" onSubmit={event => { event.preventDefault(); if (draft.categoryId) saveItem.mutate(draft); }}>
      <div className="form-two-col"><label>English name<input required value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label><label>Urdu name<input required dir="rtl" value={draft.nameUr} onChange={event => setDraft({ ...draft, nameUr: event.target.value })} /></label></div>
      <label>English description<textarea rows={2} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} /></label><label>Urdu description<textarea rows={2} dir="rtl" value={draft.descriptionUr} onChange={event => setDraft({ ...draft, descriptionUr: event.target.value })} /></label>
      <div className="form-two-col"><label>Category<select value={draft.categoryId || ""} onChange={event => setDraft({ ...draft, categoryId: Number(event.target.value) })}>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Image path<input value={draft.imagePath} onChange={event => setDraft({ ...draft, imagePath: event.target.value })} placeholder="/images/dish.jpg" /></label></div>
      <div className="form-three-col"><label>Price (Rs.)<input type="number" min="0" required value={draft.price} onChange={event => setDraft({ ...draft, price: Number(event.target.value) })} /></label><label>Discount (%)<input type="number" min="0" max="90" value={draft.discountPercent} onChange={event => setDraft({ ...draft, discountPercent: Number(event.target.value) })} /></label><label>Stock<input type="number" min="0" value={draft.stockQuantity} onChange={event => setDraft({ ...draft, stockQuantity: Number(event.target.value) })} /></label></div>
      <div className="form-two-col"><label>Reorder alert threshold<input type="number" min="0" value={draft.reorderThreshold} onChange={event => setDraft({ ...draft, reorderThreshold: Number(event.target.value) })} /></label><label>Modifiers JSON<input value={draft.modifiersJson} onChange={event => setDraft({ ...draft, modifiersJson: event.target.value })} placeholder="[]" /></label></div>
      {saveItem.error && <div className="form-error">{saveItem.error.message}</div>}<button className="primary-button full-button" type="submit" disabled={saveItem.isPending}>{saveItem.isPending ? "Saving…" : "Save menu item"}</button>
    </form></section></div>}
  </section>;
}

function InventoryManager() {
  const inventory = trpc.restaurant.owner.inventory.useQuery(undefined, { refetchInterval: 5_000 });
  const utils = trpc.useUtils();
  const update = trpc.restaurant.owner.updateStock.useMutation({ onSuccess: async () => { await utils.restaurant.owner.inventory.invalidate(); await utils.restaurant.menu.list.invalidate(); } });
  return <section className="management-section"><div className="section-intro-row"><div><p className="eyebrow">INGREDIENTS & PORTIONS</p><h2>Inventory</h2><p className="section-copy">Ingredient thresholds also control linked dishes on the customer menu.</p></div><span className="low-stock-counter"><Bell size={15} />{(inventory.data?.ingredients.filter(row => row.lowStock).length ?? 0) + (inventory.data?.items.filter(row => row.lowStock).length ?? 0)} low-stock alerts</span></div>
    <div className="inventory-group"><div className="inventory-heading"><Package size={16} /><h3>Key ingredients</h3></div>{(inventory.data?.ingredients ?? []).map(row => <StockEditor key={`ingredient-${row.id}`} name={row.name} branch={row.branchName} quantity={row.stockQuantity} threshold={row.reorderThreshold} unit={row.unit} lowStock={row.lowStock} saving={update.isPending} onSave={quantity => update.mutate({ kind: "ingredient", id: row.id, quantity })} />)}</div>
    <div className="inventory-group"><div className="inventory-heading"><UtensilsCrossed size={16} /><h3>Menu item portions</h3></div>{(inventory.data?.items ?? []).map(row => <StockEditor key={`item-${row.id}`} name={row.name} branch={row.branchName} quantity={row.stockQuantity} threshold={row.reorderThreshold} unit="portions" lowStock={row.lowStock} saving={update.isPending} onSave={quantity => update.mutate({ kind: "menu_item", id: row.id, quantity })} />)}</div>
  </section>;
}
function StockEditor({ name, branch, quantity, threshold, unit, lowStock, saving, onSave }: { name: string; branch: string; quantity: number; threshold: number; unit: string; lowStock: boolean; saving: boolean; onSave: (value: number) => void }) {
  const [value, setValue] = useState(String(quantity));
  useEffect(() => setValue(String(quantity)), [quantity]);
  return <div className="stock-row"><div><strong>{name}</strong><small>{branch} · reorder at {threshold} {unit}</small></div><span className={`stock-status ${quantity === 0 ? "red" : lowStock ? "amber" : "green"}`}>{lowStock ? "Low" : "Available"}</span><label className="stock-input"><input type="number" min="0" value={value} onChange={event => setValue(event.target.value)} /><span>{unit}</span></label><button className="outline-button stock-save" onClick={() => onSave(Math.max(0, Number(value) || 0))} disabled={saving || Number(value) === quantity}>{saving ? "Saving…" : "Update"}</button></div>;
}

function TableMap({ branchId, canSettle }: { branchId?: number; canSettle?: boolean }) {
  const [selected, setSelected] = useState<TableRow | null>(null);
  const mapQuery = trpc.restaurant.tables.map.useQuery(branchId ? { branchId } : undefined, { refetchInterval: 3_000 });
  const settle = trpc.restaurant.tables.settle.useMutation({ onSuccess: async () => { setSelected(null); await mapQuery.refetch(); } });
  const rows = mapQuery.data ?? [];
  return <section className="panel-card table-map-panel"><div className="panel-heading"><div><p className="eyebrow">FLOOR VIEW</p><h3>Live table status</h3></div><div className="table-legend"><span><i className="free" />Free</span><span><i className="occupied" />Occupied</span><span><i className="alert" />Alert</span></div></div>{rows.length === 0 ? <p className="empty-state compact">No tables found.</p> : <div className="table-map-grid">{rows.map(table => <button className={`table-tile table-${table.status}`} key={table.id} onClick={() => setSelected(table)}><span className="table-tile-no">{table.tableNumber}</span><span className="table-tile-label">Table</span><small>{table.status.replace("_", " ")}</small>{table.requests.length > 0 && <b className="table-alert-count">{table.requests.length}</b>}</button>)}</div>}
    <p className="map-legend-note">Free · Occupied · Bill requested / waiter called</p>
    {selected && <div className="modal-scrim" onClick={() => setSelected(null)}><section className="table-detail-card" onClick={event => event.stopPropagation()}><button className="icon-button panel-close" onClick={() => setSelected(null)}><X size={18} /></button><p className="eyebrow">{selected.branchName}</p><h2>Table {selected.tableNumber}</h2><StatusBadge status={selected.status} />{selected.order ? <div className="table-order-detail"><strong>#{selected.order.orderCode}</strong><span>{statusLabel[selected.order.status]}</span><span>{selected.order.customerName}</span><strong>{money(selected.order.total)}</strong><small>{selected.order.paymentStatus === "paid" ? "Paid" : "Payment due"}</small></div> : <p className="empty-state compact">No active order attached.</p>}
      {selected.requests.length > 0 && <div className="table-request-list"><b>Open requests</b>{selected.requests.map(request => <span key={request.id}>{requestLabel[request.requestType]}</span>)}</div>}{canSettle && selected.order?.status === "served" && <button className="primary-button full-button" onClick={() => settle.mutate({ orderId: selected.order!.id })} disabled={settle.isPending}>{settle.isPending ? "Settling…" : "Settle payment & free table"}</button>}</section></div>}
  </section>;
}

function StatusBadge({ status }: { status: string }) { return <span className={`status-badge status-${status}`}><span />{statusLabel[status] ?? status.replace("_", " ")}</span>; }

function StaffAndSettings({ branchRows }: { staff: Staff; branchRows: { id: number; name: string }[] }) {
  const staffList = trpc.restaurant.owner.staff.useQuery(undefined, { refetchInterval: 30_000 });
  const branchesQuery = trpc.restaurant.owner.branches.useQuery(undefined);
  const [branchId, setBranchId] = useState(branchRows[0]?.id ?? 1);
  const [minutes, setMinutes] = useState(15);
  const utils = trpc.useUtils();
  const changeRole = trpc.restaurant.owner.updateStaffRole.useMutation({ onSuccess: () => void utils.restaurant.owner.staff.invalidate() });
  const saveThreshold = trpc.restaurant.owner.setLateThreshold.useMutation({ onSuccess: () => setMinutes(Number(minutes)) });
  return <section className="management-section"><div className="section-intro-row"><div><p className="eyebrow">ACCESS & SERVICE RHYTHM</p><h2>Staff & settings</h2><p className="section-copy">Roles are checked by the server on every protected operation.</p></div></div><div className="panel-card staff-panel"><div className="panel-heading"><div><p className="eyebrow">ROLE-BASED ACCESS</p><h3>Staff accounts</h3></div><Users size={19} /></div><div className="staff-table-head"><span>Name</span><span>Email</span><span>Role</span><span>Branch</span></div>{(staffList.data ?? []).map(account => <div className="staff-table-row" key={account.id}><strong>{account.name}</strong><span>{account.email}</span><select value={account.role} onChange={event => changeRole.mutate({ staffId: account.id, role: event.target.value as "owner" | "cashier" | "kitchen" | "waiter" })}><option value="owner">Owner</option><option value="cashier">Cashier</option><option value="kitchen">Kitchen</option><option value="waiter">Waiter</option></select><span>{branchesQuery.data?.find(row => row.id === account.branchId)?.name ?? "All branches"}</span></div>)}</div>
    <div className="panel-card setting-panel"><div><p className="eyebrow">KITCHEN PREP TIMER</p><h3>Late-order alert threshold</h3><p>Orders turn red in the kitchen after this many minutes. Default: 15 minutes.</p></div><label><input type="number" min="5" max="120" value={minutes} onChange={event => setMinutes(Number(event.target.value))} /><span>minutes</span></label><select value={branchId} onChange={event => setBranchId(Number(event.target.value))}>{branchRows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select><button className="primary-button" onClick={() => saveThreshold.mutate({ branchId, minutes })} disabled={saveThreshold.isPending}>Save threshold</button></div>
  </section>;
}

function QrManager({ branchId }: { branchId?: number }) {
  const tableQuery = trpc.restaurant.tables.map.useQuery(branchId ? { branchId } : undefined, { refetchInterval: 30_000 });
  const rows = tableQuery.data ?? [];
  return <section className="management-section"><div className="section-intro-row"><div><p className="eyebrow">SCAN · ORDER · ENJOY</p><h2>Table QR codes</h2><p className="section-copy">Each code opens the bilingual guest menu with the table and branch already selected.</p></div><button className="primary-button" onClick={() => window.print()}><Printer size={16} />Print QR sheets</button></div><div className="qr-grid">{rows.map(table => <QrCard key={table.id} table={table} />)}</div></section>;
}
function QrCard({ table }: { table: TableRow }) {
  const [qr, setQr] = useState("");
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/?branch=${table.branchId}&table=${table.id}`;
  useEffect(() => { let active = true; if (url) QRCode.toDataURL(url, { width: 180, margin: 1, color: { dark: "#17483b", light: "#ffffff" }, errorCorrectionLevel: "M" }).then(value => { if (active) setQr(value); }); return () => { active = false; }; }, [url]);
  return <article className="qr-card print-qr-card">{qr ? <img src={qr} alt={`QR code for Table ${table.tableNumber}`} /> : <span className="qr-placeholder"><QrCode size={28} /></span>}<strong>Table {table.tableNumber}</strong><small>{table.branchName}</small><p>Scan to order</p><code>/?branch={table.branchId}&amp;table={table.id}</code></article>;
}

function CashierDashboard({ staff }: { staff: Staff }) {
  const branchId = staff.branchId ?? 1;
  const [tab, setTab] = useState("pos");
  const ordersQuery = trpc.restaurant.cashier.orders.useQuery({ branchId }, { refetchInterval: 3_000 });
  const menuQuery = trpc.restaurant.menu.list.useQuery({ branchId }, { refetchInterval: 10_000 });
  const tableQuery = trpc.restaurant.tables.map.useQuery({ branchId }, { refetchInterval: 3_000 });
  const [cart, setCart] = useState<{ item: MenuItem; quantity: number }[]>([]);
  const [customerName, setCustomerName] = useState("Walk-in customer");
  const [customerPhone, setCustomerPhone] = useState("0300-0000000");
  const [serviceType, setServiceType] = useState<ServiceType>("dine_in");
  const [tableId, setTableId] = useState<number | undefined>(undefined);
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const createOrder = trpc.restaurant.orders.create.useMutation();
  const settle = trpc.restaurant.tables.settle.useMutation({ onSuccess: async () => { setNotice("Bill settled and table freed."); await ordersQuery.refetch(); await tableQuery.refetch(); } });
  const discount = trpc.restaurant.cashier.applyDiscount.useMutation({ onSuccess: () => void ordersQuery.refetch() });
  const voidOrder = trpc.restaurant.cashier.voidOrder.useMutation({ onSuccess: () => void ordersQuery.refetch() });
  const menu = menuQuery.data?.items ?? [];
  const total = cart.reduce((sum, row) => sum + Math.round(row.item.price * (100 - row.item.discountPercent) / 100) * row.quantity, 0);
  useEffect(() => useConnectionStatus(setOnline), []);
  useEffect(() => {
    if (!online || !readQueuedOrders().length) return;
    let cancelled = false;
    (async () => { for (const entry of readQueuedOrders()) { try { await createOrder.mutateAsync(entry.payload); saveQueuedOrders(readQueuedOrders().filter(row => row.localId !== entry.localId)); if (!cancelled) setNotice("Offline orders synced."); } catch { break; } } await ordersQuery.refetch(); await tableQuery.refetch(); })();
    return () => { cancelled = true; };
  }, [online]);
  function add(item: MenuItem) { setCart(previous => { const found = previous.find(row => row.item.id === item.id); return found ? previous.map(row => row.item.id === item.id ? { ...row, quantity: row.quantity + 1 } : row) : [...previous, { item, quantity: 1 }]; }); }
  async function submitPos(event: React.FormEvent) {
    event.preventDefault();
    if (!cart.length) return;
    const payload: OrderDraft = { branchId, ...(serviceType === "dine_in" && tableId ? { tableId } : {}), serviceType, customerName, customerPhone, paymentMethod: "cash", items: cart.map(row => ({ menuItemId: row.item.id, quantity: row.quantity, modifiers: [] })) };
    if (!navigator.onLine) { enqueueOrder(payload); setOnline(false); setCart([]); setNotice("Offline order queued for sync."); return; }
    try { const result = await createOrder.mutateAsync(payload); setCart([]); setNotice(`${result.orderCode} sent to the kitchen.`); await ordersQuery.refetch(); await tableQuery.refetch(); } catch (error) { setNotice(error instanceof Error ? error.message : "Could not place POS order."); }
  }
  const orders = ordersQuery.data ?? [];
  const activeOrders = orders.filter(row => ["pending", "accepted", "preparing", "ready"].includes(row.status));
  const dueOrders = orders.filter(row => row.status === "served" && row.paymentStatus !== "paid");
  return <section className="dashboard-page"><div className="dashboard-toolbar"><div className="dashboard-tabs"><button className={tab === "pos" ? "active" : ""} onClick={() => setTab("pos")}><ShoppingBag size={15} />POS & billing</button><button className={tab === "tables" ? "active" : ""} onClick={() => setTab("tables")}><Table2 size={15} />Table map</button><button className={tab === "orders" ? "active" : ""} onClick={() => setTab("orders")}><ClipboardList size={15} />Orders <span className="count-bubble">{activeOrders.length}</span></button></div><span className={`connection-status ${online ? "" : "offline"}`}><span />{online ? "Online" : "Offline · queued"}</span></div>
    {notice && <div className="inline-notice"><Check size={15} />{notice}<button onClick={() => setNotice("")}><X size={14} /></button></div>}
    {tab === "pos" && <div className="pos-layout"><section className="panel-card pos-menu-panel"><div className="panel-heading"><div><p className="eyebrow">{menuQuery.data?.branch.name ?? "MAIN BRANCH"}</p><h3>Quick POS order</h3></div><span className="panel-muted">{menu.length} items</span></div><div className="pos-menu-grid">{menu.filter(item => !item.outOfStock).map(item => <button key={item.id} className="pos-menu-item" onClick={() => add(item)}><img src={item.imagePath} alt="" /><span><strong>{item.name}</strong><small>{money(Math.round(item.price * (100 - item.discountPercent) / 100))}</small></span><b><PlusIcon /></b></button>)}</div></section>
      <aside className="panel-card pos-cart-panel"><div className="panel-heading"><div><p className="eyebrow">QUICK CHECKOUT</p><h3>Current bill</h3></div><ShoppingBag size={18} /></div><form onSubmit={submitPos} className="pos-form"><label>Customer name<input value={customerName} onChange={event => setCustomerName(event.target.value)} required minLength={2} /></label><label>Phone<input value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} required pattern="03[0-9]{2}-[0-9]{7}" /></label><label>Order type<select value={serviceType} onChange={event => setServiceType(event.target.value as ServiceType)}><option value="dine_in">Dine-In</option><option value="takeaway">Takeaway</option><option value="delivery">Delivery</option></select></label>{serviceType === "dine_in" && <label>Table<select value={tableId ?? ""} onChange={event => setTableId(event.target.value ? Number(event.target.value) : undefined)}><option value="">Choose a table</option>{(tableQuery.data ?? []).map(table => <option key={table.id} value={table.id}>Table {table.tableNumber} · {table.status.replace("_", " ")}</option>)}</select></label>}
        <div className="pos-cart-lines">{cart.map((row, index) => <div key={row.item.id}><span>{row.quantity}× {row.item.name}</span><strong>{money(Math.round(row.item.price * (100 - row.item.discountPercent) / 100) * row.quantity)}</strong><button type="button" onClick={() => setCart(previous => previous.filter((_, i) => i !== index))}>×</button></div>)}</div><div className="receipt-total"><span>Total</span><strong>{money(total)}</strong></div><button className="primary-button full-button" disabled={!cart.length || createOrder.isPending}>{createOrder.isPending ? "Sending…" : "Create POS order"}</button><small className="pos-pay-note">Cash at table / counter · settle after serving</small></form></aside></div>}
    {tab === "tables" && <TableMap branchId={branchId} canSettle />}
    {tab === "orders" && <div className="staff-order-grid">{orders.length ? orders.slice(0, 32).map(row => <OrderCard key={row.id} order={row} role="cashier" onSettle={() => settle.mutate({ orderId: row.id })} onDiscount={() => { const amount = Number(window.prompt("Discount amount in Rs.", "100")); if (!amount) return; const reason = window.prompt("Reason for discount"); if (!reason) return; discount.mutate({ orderId: row.id, amount, reason }); }} onVoid={() => { const reason = window.prompt("Reason to void this order"); if (reason) voidOrder.mutate({ orderId: row.id, reason }); }} />) : <div className="empty-state">No orders have arrived yet.</div>}</div>}
    <div className="cashier-snapshot"><div><span className="eyebrow">OPEN ORDERS</span><strong>{activeOrders.length}</strong></div><div><span className="eyebrow">PAYMENT DUE</span><strong>{dueOrders.length}</strong></div><div><span className="eyebrow">LOCAL QUEUE</span><strong>{readQueuedOrders().length}</strong></div></div>
  </section>;
}

function KitchenDashboard({ staff }: { staff: Staff }) {
  const branchId = staff.branchId ?? 1;
  const ordersQuery = trpc.restaurant.kitchen.activeOrders.useQuery({ branchId }, { refetchInterval: 2_500 });
  const thresholdQuery = trpc.restaurant.kitchen.lateThreshold.useQuery({ branchId });
  const setStatus = trpc.restaurant.kitchen.setStatus.useMutation({ onSuccess: () => void ordersQuery.refetch() });
  const [now, setNow] = useState(Date.now());
  const [printOrder, setPrintOrder] = useState<OrderRow | null>(null);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(timer); }, []);
  const rows = ordersQuery.data ?? [];
  const threshold = thresholdQuery.data ?? 15;
  function advance(order: OrderRow) {
    const next = order.status === "pending" ? "accepted" : order.status === "accepted" ? "preparing" : "ready";
    setStatus.mutate({ orderId: order.id, status: next });
  }
  return <section className="dashboard-page"><div className="dashboard-toolbar"><div><p className="eyebrow">LIVE PREPARATION QUEUE</p><h2>Kitchen display</h2></div><span className="refresh-hint"><span className="live-pulse" />Refreshes every 2.5 sec</span></div><div className="kitchen-legend"><span>Late alert after {threshold} min</span><span>{rows.length} orders in queue</span></div>{rows.length === 0 ? <div className="empty-state large-empty"><ChefHat size={32} /><h3>No active orders right now.</h3><p>New guest and cashier orders will appear here automatically.</p></div> : <div className="kitchen-grid">{rows.map(order => { const late = elapsedMinutes(order.createdAt) >= threshold && !["ready", "served"].includes(order.status); return <OrderCard key={order.id} order={order} role="kitchen" late={late} elapsed={formatElapsed(order.createdAt)} onAdvance={() => advance(order)} onReject={() => { const reason = window.prompt("Reason to reject this order (required)"); if (reason?.trim()) setStatus.mutate({ orderId: order.id, status: "rejected", reason }); }} onPrint={() => { setPrintOrder(order); setTimeout(() => window.print(), 100); }} />; })}</div>}
    {printOrder && <div className="print-only thermal-print"><div className="thermal-brand">DASTARKH<br /><small>KITCHEN ORDER TICKET</small></div><div className="thermal-divider" /><strong>#{printOrder.orderCode}</strong><div>{printOrder.serviceType === "dine_in" ? `TABLE ${printOrder.tableId ?? "—"}` : printOrder.serviceType.toUpperCase()}</div><div>{printOrder.branchId === 1 ? "MAIN BRANCH" : "ROOFTOP / BRANCH 2"}</div><div className="thermal-divider" />{printOrder.items.map((item, index) => <div key={index} className="thermal-line"><strong>{item.quantity}× {item.itemName}</strong><small>{item.specialNotes}</small></div>)}<div className="thermal-divider" /><div>{new Date(printOrder.createdAt).toLocaleString("en-PK")}</div></div>}
    <span className="sr-only">{now}</span>
  </section>;
}

function WaiterDashboard({ staff }: { staff: Staff }) {
  const branchId = staff.branchId ?? 1;
  const feed = trpc.restaurant.waiter.feed.useQuery({ branchId }, { refetchInterval: 2_500 });
  const resolve = trpc.restaurant.waiter.resolveRequest.useMutation({ onSuccess: () => void feed.refetch() });
  const delivered = trpc.restaurant.waiter.markDelivered.useMutation({ onSuccess: () => void feed.refetch() });
  const requestRows = feed.data?.requests ?? [];
  const readyRows = feed.data?.readyOrders ?? [];
  return <section className="dashboard-page"><div className="section-intro-row"><div><p className="eyebrow">THE FLOOR, IN REAL TIME</p><h2>Waiter desk</h2><p className="section-copy">Ready orders and guest requests refresh automatically.</p></div><span className="refresh-hint"><span className="live-pulse" />Live feed</span></div><div className="waiter-summary"><div><span className="summary-icon ready-icon"><Check size={17} /></span><strong>{readyRows.length}</strong><small>Ready to deliver</small></div><div><span className="summary-icon alert-icon"><Bell size={17} /></span><strong>{requestRows.length}</strong><small>Guest requests</small></div></div>
    <div className="waiter-columns"><section className="panel-card waiter-feed-panel"><div className="panel-heading"><div><p className="eyebrow">ORDER READY</p><h3>Deliver to table</h3></div><span className="count-bubble">{readyRows.length}</span></div>{readyRows.length === 0 ? <p className="empty-state compact">No orders are waiting for delivery.</p> : readyRows.map(order => <article className="waiter-ready-row" key={order.id}><span className="ready-spark"><Check size={16} /></span><div><strong>Order #{order.orderCode}</strong><p>{order.tableNumber ? `Ready for Table ${order.tableNumber}` : "Ready for pickup"} · {order.customerName}</p><small>{formatElapsed(order.createdAt)} elapsed · {money(order.total)}</small></div><button className="primary-button small-button" onClick={() => delivered.mutate({ orderId: order.id })} disabled={delivered.isPending}>Mark delivered</button></article>)}</section>
      <section className="panel-card waiter-feed-panel"><div className="panel-heading"><div><p className="eyebrow">CALL WAITER</p><h3>Guest requests</h3></div><span className="count-bubble amber-count">{requestRows.length}</span></div>{requestRows.length === 0 ? <p className="empty-state compact">All caught up.</p> : requestRows.map(request => <article className="waiter-request-row" key={request.id}><span className="request-bell"><Bell size={16} /></span><div><strong>Table {request.tableNumber}</strong><p>{requestLabel[request.requestType]}</p><small>{formatElapsed(request.createdAt)} ago</small></div><button className="outline-button small-button" onClick={() => resolve.mutate({ requestId: request.id })} disabled={resolve.isPending}>Mark resolved</button></article>)}</section></div><div className="waiter-table-map"><TableMap branchId={branchId} /></div>
  </section>;
}

function OrderCard({ order, role, late, elapsed, onAdvance, onReject, onPrint, onSettle, onDiscount, onVoid }: { order: OrderRow; role: "kitchen" | "cashier"; late?: boolean; elapsed?: string; onAdvance?: () => void; onReject?: () => void; onPrint?: () => void; onSettle?: () => void; onDiscount?: () => void; onVoid?: () => void }) {
  const next = order.status === "pending" ? "Accept" : order.status === "accepted" ? "Start preparing" : order.status === "preparing" ? "Mark ready" : "Ready";
  return <article className={`staff-order-card ${late ? "late-order" : ""}`}><div className="order-card-top"><div><span className="order-code">#{order.orderCode}</span><span className={`service-tag ${order.serviceType}`}>{order.serviceType === "dine_in" ? `TABLE ${order.tableId ?? "—"}` : order.serviceType.toUpperCase()}</span></div><StatusBadge status={order.status} /></div>{late && <div className="late-alert"><Clock3 size={13} />LATE ORDER · {elapsed}</div>}
    <div className="order-card-meta"><span><b>{order.customerName}</b>{order.tableId ? ` · Table ${order.tableId}` : ""}</span><span>{order.branchId === 1 ? "Main Branch" : "Rooftop"}</span></div>
    <div className="order-ticket-lines">{order.items.map((item, index) => <div key={`${item.id}-${index}`}><span><b>{item.quantity}×</b> {item.itemName}</span>{item.specialNotes && <small>Note: {item.specialNotes}</small>}{item.modifiers !== "[]" && item.modifiers && <small>{item.modifiers}</small>}</div>)}</div>{order.notes && <div className="order-kitchen-note">“{order.notes}”</div>}
    {role === "kitchen" ? <div className="order-actions"><span className="elapsed-clock"><Clock3 size={14} />{elapsed ?? formatElapsed(order.createdAt)}</span><button className="primary-button small-button" onClick={onAdvance} disabled={order.status === "ready"}>{next}</button>{!["ready"].includes(order.status) && <button className="reject-button" onClick={onReject}>Reject</button>}<button className="mini-icon-button" onClick={onPrint} title="Print kitchen ticket"><Printer size={15} /></button></div> : <div className="order-actions cashier-actions"><span className="payment-chip">{methodLabel[order.paymentMethod]} · {order.paymentStatus === "paid" ? "Paid" : "Due"}</span>{order.status === "served" && order.paymentStatus !== "paid" && <button className="primary-button small-button" onClick={onSettle}>Settle {money(order.total)}</button>}{order.paymentStatus !== "paid" && <button className="outline-button small-button" onClick={onDiscount}>Discount</button>}{order.paymentStatus !== "paid" && <button className="reject-button" onClick={onVoid}>Void</button>}<button className="mini-icon-button" onClick={() => window.print()} title="Print receipt"><Printer size={15} /></button></div>}
  </article>;
}

function PlusIcon() { return <span className="plus-glyph">+</span>; }
