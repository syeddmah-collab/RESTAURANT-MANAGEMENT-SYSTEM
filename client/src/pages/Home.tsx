import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { ArrowRight, Check, ChevronDown, Clock3, Languages, Minus, Plus, Search, ShoppingBag, UtensilsCrossed, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import type { AppRouter } from "../../../server/routers";
import type { inferRouterOutputs } from "@trpc/server";
import { cacheMenu, enqueueOrder, readCachedMenu, readQueuedOrders, saveQueuedOrders, useConnectionStatus, type QueuedOrder } from "@/lib/offline";
import { money, tr, strings, type Language, type OrderDraft, type PaymentMethod, type ServiceType, type MessageKey } from "@/lib/restaurant";

type RouterOutputs = inferRouterOutputs<AppRouter>;
type MenuData = RouterOutputs["restaurant"]["menu"]["list"];
type MenuItem = MenuData["items"][number];
type CartLine = { item: MenuItem; quantity: number; modifiers: string[]; specialNotes?: string };
const methods: PaymentMethod[] = ["cash", "jazzcash", "easypaisa", "card"];
const methodLabels: Record<PaymentMethod, MessageKey> = { cash: "cash", jazzcash: "jazzcash", easypaisa: "easypaisa", card: "card" };
const serviceLabels: Record<ServiceType, MessageKey> = { dine_in: "dineIn", takeaway: "takeaway", delivery: "delivery" };

function readLanguage(): Language {
  try { return localStorage.getItem("dastarkh.language") === "ur" ? "ur" : "en"; } catch { return "en"; }
}

export default function Home() {
  const [location, setLocation] = useLocation();
  const searchParams = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const rawTable = Number(searchParams.get("table"));
  const tableId = Number.isInteger(rawTable) && rawTable > 0 ? rawTable : undefined;
  const queryBranch = Number(searchParams.get("branch"));
  const detectedBranch = Number.isInteger(queryBranch) && queryBranch > 0 ? queryBranch : tableId && tableId > 5 ? 2 : 1;
  const [branchId, setBranchId] = useState(detectedBranch);
  const [language, setLanguage] = useState<Language>(readLanguage);
  const [categoryId, setCategoryId] = useState<number | "all">("all");
  const [search, setSearch] = useState("");
  const [serviceType, setServiceType] = useState<ServiceType>(tableId ? "dine_in" : "takeaway");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [selectedModifiers, setSelectedModifiers] = useState<string[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentConfirm, setPaymentConfirm] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [queued, setQueued] = useState<QueuedOrder[]>(readQueuedOrders);
  const [queuedMessage, setQueuedMessage] = useState("");
  const [menuNotice, setMenuNotice] = useState("");
  const pendingSync = useRef(false);
  const menuQuery = trpc.restaurant.menu.list.useQuery({ branchId }, { refetchInterval: online ? 10_000 : false, retry: 1 });
  const branchesQuery = trpc.restaurant.branches.useQuery(undefined, { staleTime: 60_000 });
  const createOrder = trpc.restaurant.orders.create.useMutation();
  const utils = trpc.useUtils();
  const t = (key: MessageKey) => tr(language, key);
  const cachedMenu = readCachedMenu<MenuData>(branchId);
  const menu = menuQuery.data ?? cachedMenu;

  useEffect(() => useConnectionStatus(setOnline), []);
  useEffect(() => { try { localStorage.setItem("dastarkh.language", language); } catch { /* no-op */ } }, [language]);
  useEffect(() => { if (menuQuery.data) cacheMenu(branchId, menuQuery.data); }, [branchId, menuQuery.data]);
  useEffect(() => { if (tableId && serviceType !== "dine_in") setServiceType("dine_in"); }, [tableId, serviceType]);
  useEffect(() => { if (location.startsWith("/order/")) return; }, [location]);

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (menu?.items ?? []).filter(item => (categoryId === "all" || item.categoryId === categoryId) && (!query || `${item.name} ${item.nameUr} ${item.description}`.toLowerCase().includes(query)));
  }, [menu, categoryId, search]);
  const subtotal = cart.reduce((sum, line) => sum + line.quantity * (line.item.price * (100 - line.item.discountPercent) / 100 + modifierExtra(line.modifiers)), 0);
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  function addItem(item: MenuItem, modifiers: string[] = []) {
    setCart(previous => {
      const key = `${item.id}:${modifiers.join("|")}`;
      const existing = previous.find(line => `${line.item.id}:${line.modifiers.join("|")}` === key);
      if (existing) return previous.map(line => `${line.item.id}:${line.modifiers.join("|")}` === key ? { ...line, quantity: line.quantity + 1 } : line);
      return [...previous, { item, quantity: 1, modifiers }];
    });
    setSelectedItem(null); setSelectedModifiers([]); setMenuNotice(`${item.name} ${t("cartAdded").toLowerCase()}`); setTimeout(() => setMenuNotice(""), 1800);
  }

  function changeQuantity(index: number, delta: number) {
    setCart(previous => previous.map((line, row) => row === index ? { ...line, quantity: line.quantity + delta } : line).filter(line => line.quantity > 0));
  }

  async function syncOfflineQueue() {
    if (!navigator.onLine || pendingSync.current) return;
    const saved = readQueuedOrders();
    if (!saved.length) return;
    pendingSync.current = true;
    setQueuedMessage(t("syncing"));
    for (const entry of saved) {
      try {
        const result = await createOrder.mutateAsync(entry.payload);
        const remaining = readQueuedOrders().filter(item => item.localId !== entry.localId);
        saveQueuedOrders(remaining); setQueued(remaining);
        await utils.restaurant.invalidate();
        if (remaining.length === 0) {
          setQueuedMessage(""); setLocation(`/order/${result.orderCode}`); break;
        }
      } catch {
        // Keep the queued order until the network returns or the server accepts it.
        break;
      }
    }
    pendingSync.current = false;
    setQueued(readQueuedOrders());
    if (readQueuedOrders().length === 0) setQueuedMessage("");
  }
  useEffect(() => { if (online && queued.length) void syncOfflineQueue(); }, [online, queued.length]);

  function buildPayload(): OrderDraft {
    return {
      branchId, ...(serviceType === "dine_in" && tableId ? { tableId } : {}), serviceType,
      customerName: customerName.trim(), customerPhone: customerPhone.trim(), paymentMethod, notes: notes.trim() || undefined,
      items: cart.map(line => ({ menuItemId: line.item.id, quantity: line.quantity, modifiers: line.modifiers, specialNotes: line.specialNotes })),
    };
  }

  async function placeOrder() {
    const payload = buildPayload();
    if (!/^03\d{2}-\d{7}$/.test(payload.customerPhone)) { setMenuNotice(t("invalidPhone")); return; }
    if (!navigator.onLine) {
      enqueueOrder(payload); setQueued(readQueuedOrders()); setCart([]); setCheckoutOpen(false); setCartOpen(false); setMenuNotice(t("offline")); return;
    }
    try {
      const result = await createOrder.mutateAsync(payload);
      await utils.restaurant.invalidate();
      setCart([]); setCheckoutOpen(false); setCartOpen(false); setPaymentConfirm(false);
      setLocation(`/order/${result.orderCode}`);
    } catch (error) {
      if (!navigator.onLine || (error instanceof Error && /fetch|network|offline/i.test(error.message))) {
        enqueueOrder(payload); setQueued(readQueuedOrders()); setCart([]); setCheckoutOpen(false); setCartOpen(false); setMenuNotice(t("offline"));
      } else setMenuNotice(error instanceof Error ? error.message : t("failed"));
    }
  }

  function submitCheckout(event: React.FormEvent) {
    event.preventDefault();
    if (customerName.trim().length < 2) { setMenuNotice(t("required")); return; }
    if (!/^03\d{2}-\d{7}$/.test(customerPhone.trim())) { setMenuNotice(t("invalidPhone")); return; }
    if (paymentMethod !== "cash" && !paymentConfirm) return;
    void placeOrder();
  }

  return <main className={`customer-app ${language === "ur" ? "rtl" : ""}`} dir={language === "ur" ? "rtl" : "ltr"}>
    {!online && <div className="connection-banner"><span className="connection-dot offline" />{t("offline")}{queued.length > 0 && <b>{queued.length} queued</b>}</div>}
    {online && queuedMessage && <div className="connection-banner online-banner"><span className="connection-dot" />{queuedMessage}</div>}
    <header className="guest-header">
      <a href="/" className="brand-lockup" aria-label="Dastarkh home"><span className="brand-mark"><UtensilsCrossed size={20} /></span><span><strong>Dastarkh</strong><small>GOOD FOOD, SHARED</small></span></a>
      <div className="header-actions">
        {tableId ? <span className="table-banner"><span className="table-dot" />{t("table")} {tableId} <i>·</i> {t("dineIn")}</span> : <label className="branch-select"><span>{t("branch")}</span><select value={branchId} onChange={event => setBranchId(Number(event.target.value))}>{(branchesQuery.data ?? []).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select><ChevronDown size={14} /></label>}
        <button className="language-button" onClick={() => setLanguage(language === "en" ? "ur" : "en")} aria-label="Toggle language"><Languages size={16} />{language === "en" ? "اردو" : "English"}</button>
        <button className="staff-link" onClick={() => setLocation("/login")}>Team <ArrowRight size={15} /></button>
      </div>
    </header>

    <section className="menu-intro">
      <div className="intro-copy"><p className="eyebrow">{menu?.branch.name ?? "Dastarkh · Lahore"} <span>·</span> {serviceType === "dine_in" ? t("dine") : serviceType === "takeaway" ? t("take") : t("deliveryLabel")}</p><h1>{t("welcome")}<br /><em>From our kitchen to your table.</em></h1><p>{t("signature")}</p>
        {!tableId && <div className="service-pills" aria-label={t("service")}>
          {(["dine_in", "takeaway", "delivery"] as ServiceType[]).map(type => <button key={type} className={serviceType === type ? "selected" : ""} onClick={() => setServiceType(type)}>{t(serviceLabels[type])}</button>)}
        </div>}
      </div>
      <div className="intro-stamp"><span className="stamp-ring">FRESH<br />DAILY</span><span className="stamp-caption">A LITTLE<br />Lahore on<br />your plate</span></div>
      <div className="intro-photo" aria-hidden="true"><img src="/images/chicken-karahi.jpg" alt="" /><span>Slow cooked · made to share</span></div>
    </section>

    <div className="menu-toolbar">
      <div className="category-tabs">
        <button className={categoryId === "all" ? "active" : ""} onClick={() => setCategoryId("all")}>{t("all")}</button>
        {(menu?.categories ?? []).map(category => <button key={category.id} className={categoryId === category.id ? "active" : ""} onClick={() => setCategoryId(category.id)}>{language === "ur" ? category.nameUr : category.name}</button>)}
      </div>
      <label className="menu-search"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder={t("search")} /></label>
    </div>

    <section className="menu-section">
      <div className="section-heading"><div><p className="eyebrow">{t("popular")}</p><h2>{t("menu")}</h2></div><span className="menu-count">{visibleItems.length} {visibleItems.length === 1 ? "dish" : "dishes"}</span></div>
      {!menu && <div className="loading-menu">{menuQuery.isLoading ? t("loading") : t("menuUnavailable")}</div>}
      {menu && visibleItems.length === 0 && <div className="empty-state">{t("noItems")}</div>}
      <div className="dish-list">
        {visibleItems.map((item, index) => <article className={`dish-card ${item.outOfStock ? "sold-out" : ""}`} key={item.id} style={{ animationDelay: `${index * 35}ms` }}>
          <div className="dish-photo"><img src={item.imagePath} alt={language === "ur" ? item.nameUr : item.name} loading={index > 2 ? "lazy" : "eager"} /><span className="dish-number">{String(index + 1).padStart(2, "0")}</span>{item.discountPercent > 0 && <span className="discount-tag">{item.discountPercent}% OFF</span>}</div>
          <div className="dish-content"><div className="dish-title-row"><h3>{language === "ur" ? item.nameUr : item.name}</h3><strong>{money(Math.round(item.price * (100 - item.discountPercent) / 100))}</strong></div><p>{language === "ur" ? item.descriptionUr : item.description}</p><div className="dish-actions"><span className="dish-note">{item.modifiers.length ? t("customize") : "Prepared fresh"}</span><button className="add-button" onClick={() => item.modifiers.length ? (setSelectedItem(item), setSelectedModifiers([])) : addItem(item)} disabled={item.outOfStock}>{item.outOfStock ? t("out") : <><Plus size={15} />{t("add")}</>}</button></div></div>
        </article>)}
      </div>
    </section>

    <footer className="guest-footer"><span>DASTARKH · LAHORE</span><span>Made for the moments around the table.</span><a href="/login">Team access</a></footer>

    {cartCount > 0 && !cartOpen && <button className="floating-cart" onClick={() => setCartOpen(true)}><span className="cart-icon"><ShoppingBag size={18} /><b>{cartCount}</b></span><span>{t("basket")}</span><strong>{money(subtotal)}</strong><ArrowRight size={16} /></button>}
    {menuNotice && <div className="notice-toast" role="status"><Check size={16} />{menuNotice}</div>}

    {selectedItem && <div className="modal-scrim" onClick={() => setSelectedItem(null)}><section className="customize-panel" onClick={event => event.stopPropagation()}><button className="icon-button panel-close" onClick={() => setSelectedItem(null)}><X size={18} /></button><div className="customize-photo"><img src={selectedItem.imagePath} alt="" /></div><p className="eyebrow">{t("customize")}</p><h2>{language === "ur" ? selectedItem.nameUr : selectedItem.name}</h2><p>{language === "ur" ? selectedItem.descriptionUr : selectedItem.description}</p>
      {selectedItem.modifiers.map(modifier => <fieldset className="modifier-group" key={modifier.id}><legend>{modifier.name}</legend>{modifier.options.map(option => { const value = `${modifier.name}: ${option}`; const checked = selectedModifiers.includes(value); return <button type="button" className={`modifier-option ${checked ? "checked" : ""}`} key={option} onClick={() => setSelectedModifiers(previous => checked ? previous.filter(item => item !== value) : [...previous.filter(item => !item.startsWith(`${modifier.name}:`)), value])}><span>{checked ? <Check size={14} /> : null}</span>{option}</button>; })}</fieldset>)}
      <button className="primary-button full-button" onClick={() => addItem(selectedItem, selectedModifiers)}>{t("add")} · {money(Math.round(selectedItem.price * (100 - selectedItem.discountPercent) / 100) + modifierExtra(selectedModifiers))}</button></section></div>}

    {cartOpen && <div className="cart-scrim" onClick={() => { setCartOpen(false); setCheckoutOpen(false); }}><aside className="cart-drawer" onClick={event => event.stopPropagation()}>
      <div className="drawer-top"><div><p className="eyebrow">{t("order")}{tableId ? ` · ${t("table")} ${tableId}` : ""}</p><h2>{checkoutOpen ? t("checkout") : t("basket")}</h2></div><button className="icon-button" onClick={() => { setCartOpen(false); setCheckoutOpen(false); }}><X size={18} /></button></div>
      {!checkoutOpen ? <>
        <div className="cart-lines">{cart.length === 0 ? <div className="empty-cart"><ShoppingBag size={28} /><p>{t("empty")}</p><button className="text-button" onClick={() => setCartOpen(false)}>{t("browse")}</button></div> : cart.map((line, index) => <div className="cart-line" key={`${line.item.id}-${index}`}><img src={line.item.imagePath} alt="" /><div className="cart-line-info"><strong>{language === "ur" ? line.item.nameUr : line.item.name}</strong><small>{line.modifiers.join(" · ")}</small><b>{money(Math.round(line.item.price * (100 - line.item.discountPercent) / 100) + modifierExtra(line.modifiers))}</b></div><div className="quantity-control"><button onClick={() => changeQuantity(index, -1)} aria-label="Decrease quantity"><Minus size={13} /></button><span>{line.quantity}</span><button onClick={() => changeQuantity(index, 1)} aria-label="Increase quantity"><Plus size={13} /></button></div></div>)}</div>
        {cart.length > 0 && <div className="drawer-bottom"><div className="subtotal-row"><span>{t("subtotal")}</span><strong>{money(subtotal)}</strong></div><p className="subtle-note">Taxes and service charges are not included in this demo.</p><button className="primary-button full-button" onClick={() => setCheckoutOpen(true)}>{t("checkout")}<ArrowRight size={16} /></button><button className="clear-button" onClick={() => setCart([])}>{t("clearCart")}</button></div>}
      </> : <form className="checkout-form" onSubmit={submitCheckout}>
        <button type="button" className="text-button back-to-cart" onClick={() => setCheckoutOpen(false)}>← {t("basket")}</button>
        <label>{t("name")}<input value={customerName} onChange={event => setCustomerName(event.target.value)} required minLength={2} maxLength={120} placeholder="e.g. Ali Khan" /></label>
        <label>{t("phone")}<input value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} required pattern="03[0-9]{2}-[0-9]{7}" placeholder="0300-1234567" inputMode="tel" /><small>{t("phoneFormat")}</small></label>
        <label>{t("notes")}<textarea value={notes} onChange={event => setNotes(event.target.value)} rows={2} maxLength={500} placeholder="Less spicy, extra naan…" /></label>
        <div className="form-label">{t("payment")}</div><div className="payment-options">{methods.map(method => <button type="button" key={method} className={`payment-choice ${paymentMethod === method ? "selected" : ""}`} onClick={() => { setPaymentMethod(method); setPaymentConfirm(false); }}><span className={`payment-mark ${method}`}>{method === "cash" ? "Rs" : method === "card" ? "••" : method.slice(0, 2).toUpperCase()}</span><span><strong>{t(methodLabels[method])}</strong><small>{method === "cash" ? t("cashDue") : t("simulated")}</small></span>{paymentMethod === method && <Check size={16} />}</button>)}</div>
        <div className="checkout-total"><span>{t("total")}</span><strong>{money(subtotal)}</strong></div>
        {menuNotice && <div className="form-error" role="alert">{menuNotice}</div>}
        {paymentMethod !== "cash" && paymentConfirm ? <div className="simulation-confirm"><Check size={16} />{t("confirmation")}</div> : null}
        <button type="submit" className="primary-button full-button" disabled={createOrder.isPending}>{createOrder.isPending ? "Placing…" : paymentMethod !== "cash" && !paymentConfirm ? t("confirmPayment") : t("submit")}<ArrowRight size={16} /></button>
        {paymentMethod !== "cash" && !paymentConfirm && <button type="button" className="simulation-link" onClick={() => setPaymentConfirm(true)}>{t("confirmation")}</button>}
      </form>}
    </aside></div>}
  </main>;
}

function modifierExtra(values: string[]) {
  return values.reduce((sum, value) => sum + Number(value.match(/Rs\.?\s*(\d+)/i)?.[1] ?? 0), 0);
}
