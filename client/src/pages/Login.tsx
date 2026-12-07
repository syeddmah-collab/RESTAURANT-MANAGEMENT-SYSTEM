import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, ChefHat, ClipboardList, CookingPot, ShieldCheck, UtensilsCrossed } from "lucide-react";
import { trpc } from "@/lib/trpc";

const demoAccounts = [
  { role: "Owner", email: "owner@dastarkh.pk", password: "Owner123!", icon: ShieldCheck, tone: "forest" },
  { role: "Cashier", email: "cashier@dastarkh.pk", password: "Cashier123!", icon: ClipboardList, tone: "amber" },
  { role: "Kitchen", email: "kitchen@dastarkh.pk", password: "Kitchen123!", icon: CookingPot, tone: "tomato" },
  { role: "Waiter", email: "waiter@dastarkh.pk", password: "Waiter123!", icon: UtensilsCrossed, tone: "blue" },
];
const rolePaths: Record<string, string> = { owner: "/owner", cashier: "/cashier", kitchen: "/kitchen", waiter: "/waiter" };

export default function Login() {
  const [, setLocation] = useLocation();
  const staffQuery = trpc.restaurant.staff.me.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (staffQuery.data) setLocation(rolePaths[staffQuery.data.role] ?? "/");
  }, [staffQuery.data, setLocation]);

  async function signIn(selectedEmail = email, selectedPassword = password) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/staff/login", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: selectedEmail, password: selectedPassword }),
      });
      const result = await response.json() as { staff?: { role: string }; error?: string };
      if (!response.ok || !result.staff) throw new Error(result.error || "Email or password not recognized.");
      await staffQuery.refetch();
      setLocation(rolePaths[result.staff.role] ?? "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in right now.");
    } finally { setBusy(false); }
  }

  return <main className="login-page">
    <button className="back-link" onClick={() => setLocation("/")}><ArrowLeft size={16} /> Back to the menu</button>
    <section className="login-card">
      <div className="login-mark"><ChefHat size={24} /></div>
      <p className="eyebrow">DASTARKH · TEAM ACCESS</p>
      <h1>Good service<br /><em>starts here.</em></h1>
      <p className="login-intro">Sign in to your restaurant workspace. Each demo role opens a different set of tools.</p>
      <form onSubmit={event => { event.preventDefault(); void signIn(); }} className="login-form">
        <label>Email<input autoComplete="username" type="email" value={email} onChange={event => setEmail(event.target.value)} required placeholder="name@dastarkh.pk" /></label>
        <label>Password<input autoComplete="current-password" type="password" value={password} onChange={event => setPassword(event.target.value)} required placeholder="Enter your password" /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="primary-button full-button" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in to workspace"}</button>
      </form>
      <div className="demo-heading"><span />Demo accounts<span /></div>
      <div className="demo-grid">
        {demoAccounts.map(account => <button type="button" className={`demo-account ${account.tone}`} key={account.email} onClick={() => void signIn(account.email, account.password)} disabled={busy}>
          <span className="demo-icon"><account.icon size={15} /></span><span><strong>{account.role}</strong><small>{account.email}</small><small className="demo-password">Password: {account.password}</small></span>
        </button>)}
      </div>
      <p className="demo-note">Sample credentials are for this demo environment only.</p>
    </section>
  </main>;
}
