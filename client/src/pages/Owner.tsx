import { Wordmark } from "../brand";
import { useEffect, useState, type FormEvent } from "react";
import { Link, NavLink, Navigate, Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import { api, BASE } from "../api";
import { Badge, ErrorText, Field, Logo, Stat, Table, Tabs, rupees, size, useLoad, when } from "../ui";
import { setLang, t, useLang } from "../i18n";
import { InvoicePage, NewInvoice, Revenue } from "./Revenue";
import PriceList from "./PriceList";
import { OrderDetail, OrderList } from "./Orders";
import { useOrderAlerts } from "../alerts";

const NAV = [["", "Dashboard"], ["orders", "Orders"], ["revenue", "Revenue"], ["qr", "QR Code"], ["settings", "Settings"]];

export default function Owner() {
  const go = useNavigate();
  const [user, setUser] = useState<any>();
  useLang();
  const alerts = useOrderAlerts(!!user && !user.mustChangePassword);
  useEffect(() => {
    api("/shops/me").then(({ shop }) => setLang(shop.language ?? "en")).catch(() => {});
    api("/auth/me").then(({ user }) => (user.role === "admin" ? go("/admin") : setUser(user))).catch(() => go("/login"));
  }, []);
  if (!user) return <p className="p-8 text-center">{t("Loading…")}</p>;
  const logout = () => api("/auth/logout", "POST").then(() => go("/login"));
  if (user.mustChangePassword) return (
    <main className="mx-auto max-w-md space-y-3 p-4">
      <Logo className="block" />
      <p className="text-sm text-slate-600">{t("You are using a temporary password. Set your own to continue.")}</p>
      <ChangePassword done={() => setUser({ ...user, mustChangePassword: false })} />
      <button onClick={logout} className="cursor-pointer text-sm text-red-700">{t("Logout")}</button>
    </main>
  );

  return (
    <div className="min-h-screen md:flex">
      <nav className="print:hidden border-b border-slate-200 bg-white p-3 md:w-56 md:shrink-0 md:border-r md:border-b-0">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-2">
          <Logo />
          <button data-sound-toggle onClick={alerts.toggle} title={t("New order sound")} aria-pressed={alerts.sound === "on"}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap ${alerts.sound === "on" ? "border-green-600 bg-green-50 text-green-800" : alerts.sound === "off" ? "border-slate-300 text-slate-600" : "border-amber-500 bg-amber-50 text-amber-800"}`}>
            {alerts.sound === "on" ? `🔔 ${t("Sound on")}` : alerts.sound === "off" ? `🔕 ${t("Sound off")}` : `🔈 ${t("Tap for sound")}`}
          </button>
        </div>
        <div className="flex gap-1 overflow-x-auto md:flex-col">
          {NAV.map(([path, label]) => (
            <NavLink key={path} to={`/app/${path}`} end={path === ""}
              className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap ${isActive ? "bg-blue-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              {t(label)}
              {path === "orders" && alerts.waiting > 0 && <span className="ml-2 rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-bold text-white">{alerts.waiting}</span>}
            </NavLink>
          ))}
          <button onClick={logout} className="cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium whitespace-nowrap text-red-700 hover:bg-red-50">{t("Logout")}</button>
        </div>
      </nav>
      <main className="min-w-0 flex-1 p-4 md:p-6">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/:orderId" element={<OrderDetail />} />
          <Route path="revenue" element={<Revenue />} />
          <Route path="revenue/new" element={<NewInvoice />} />
          <Route path="revenue/:invoiceId" element={<InvoicePage />} />
          <Route path="qr" element={<Qr />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </main>
      {alerts.order && (
        <div role="alert" className="print:hidden fixed inset-x-3 bottom-3 z-30 flex items-center gap-3 rounded-xl border-2 border-blue-700 bg-white p-3 shadow-lg md:left-auto md:w-96">
          <span className="text-2xl">🔔</span>
          <p className="min-w-0 flex-1 text-sm"><b className="block">{t("New order")}</b>{alerts.order.orderNumber} · {alerts.order.customerName}</p>
          <Link to={`/app/orders/${alerts.order.id}`} onClick={alerts.dismiss} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white">{t("View")}</Link>
          <button onClick={alerts.dismiss} aria-label={t("Close")} className="cursor-pointer px-1 text-slate-500">✕</button>
        </div>
      )}
    </div>
  );
}

function ChangePassword({ done }: { done?: () => void }) {
  const empty = { currentPassword: "", newPassword: "", repeat: "" };
  const [v, setV] = useState(empty);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault();
    setError(""); setNote("");
    if (v.newPassword !== v.repeat) return setError("The two new passwords do not match.");
    const { repeat, ...body } = v;
    await api("/auth/change-password", "POST", body)
      .then(() => { setV(empty); setNote("Password changed"); done?.(); })
      .catch((err) => setError(err.message));
  }
  return (
    <form onSubmit={save} className="card max-w-md space-y-3">
      <h2 className="text-lg font-bold">{t("Change password")}</h2>
      {([["currentPassword", "Current password"], ["newPassword", "New password (8+ characters)"], ["repeat", "Repeat new password"]] as const).map(([k, label]) =>
        <Field key={k} label={label} type="password" required minLength={k === "currentPassword" ? undefined : 8} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />)}
      <ErrorText>{error}</ErrorText>
      {note && <p className="text-sm text-green-700">{t(note)}</p>}
      <button className="btn-primary">{t("Change password")}</button>
    </form>
  );
}

function Dashboard() {
  const { data: d, error } = useLoad(() => api("/dashboard"), [], 15_000);
  const money = useLoad(() => api("/revenue"), [], 60_000);
  if (!d) return <ErrorText>{error}</ErrorText>;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{d.shop.shopName}</h1>
      {d.shop.status !== "active" && <ErrorText>{t("Your shop is {status}. Customers cannot upload.", { status: d.shop.status })}</ErrorText>}
      {d.shop.status === "active" && !d.subscriptionActive && <ErrorText>Your subscription has ended. Customers cannot upload.</ErrorText>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Today's orders" value={d.today} />
        <Stat label="Waiting" value={d.new + d.pending} />
        <Stat label="Printing" value={d.printing} />
        <Stat label="Today's revenue" value={money.data ? rupees(money.data.today) : "—"} />
      </div>
      <OrderList title="Latest new orders" fixed="new" />
    </div>
  );
}

/** The open tab is kept in the address, so Back and reload return to it. */
function useTab(first: string) {
  const [params, setParams] = useSearchParams();
  return [params.get("tab") ?? first, (tab: string) => setParams({ tab }, { replace: true })] as const;
}

function OrdersPage() {
  const [tab, setTab] = useTab("new");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t("Orders")}</h1>
      <Tabs value={tab} onChange={setTab} options={[["new", "New"], ["all", "All"], ["completed", "Completed"], ["customers", "Customers"]]} />
      {tab === "customers" ? <Customers /> : <OrderList key={tab} fixed={tab === "all" ? undefined : tab} />}
    </div>
  );
}

function SettingsPage() {
  const [tab, setTab] = useTab("shop");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t("Settings")}</h1>
      <Tabs value={tab} onChange={setTab} options={[["shop", "Shop"], ["prices", "Price list"], ["storage", "Storage"], ["password", "Password"], ["help", "Help"]]} />
      {tab === "prices" ? <PriceList /> : tab === "storage" ? <StoragePage /> : tab === "password" ? <ChangePassword /> : tab === "help" ? <Support /> : <><LanguageSwitch /><Settings /></>}
    </div>
  );
}

function LanguageSwitch() {
  const lang = useLang();
  const [error, setError] = useState("");
  const change = (next: "en" | "hi") => {
    setLang(next);
    api("/shops/me", "PATCH", { language: next }).then(() => setError("")).catch((e) => setError(e.message));
  };
  return (
    <div className="card max-w-2xl space-y-2">
      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span className="text-sm font-bold">Language / भाषा</span>
        <span className="flex items-center gap-3 text-sm">
          <span className={lang === "en" ? "font-bold" : "text-slate-500"}>English</span>
          <input type="checkbox" role="switch" aria-label="Hindi" className="peer sr-only" checked={lang === "hi"} onChange={(e) => change(e.target.checked ? "hi" : "en")} />
          <span aria-hidden className="relative h-7 w-13 rounded-full bg-slate-300 transition after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:transition peer-checked:bg-blue-700 peer-checked:after:translate-x-6 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600" />
          <span className={lang === "hi" ? "font-bold" : "text-slate-500"}>हिंदी</span>
        </span>
      </label>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function Qr() {
  const { data, error, reload } = useLoad(() => api("/shops/qr"));
  const [copied, setCopied] = useState(false);
  const shop = useLoad(() => api("/shops/me"));
  const regenerate = () => confirm(t("Old posters and cards will stop working. Create a new QR code?")) && api("/shops/qr/regenerate", "POST").then(reload);
  return (
    <div className="max-w-md space-y-4">
      <h1 className="text-xl font-bold">{t("QR Code")}</h1>
      <ErrorText>{error}</ErrorText>
      {data && <div className="card space-y-3 text-center">
        <div className="overflow-hidden rounded-2xl bg-[#0d1220] text-white">
          <div className="h-1.5 bg-linear-to-r from-[#6366ff] to-[#00d4a0]" />
          <div className="space-y-3 px-5 py-6">
            <Wordmark className="h-9" />
            {shop.data && <p className="text-xl font-extrabold">{shop.data.shop.shopName}</p>}
            <p className="font-bold text-emerald-400">Scan. Upload. Print.</p>
            <div className="mx-auto w-60 rounded-3xl bg-linear-to-br from-[#6366ff] to-[#00d4a0] p-1">
              <img src={data.image} alt="Shop upload QR code" className="w-full rounded-[1.3rem] bg-white p-2" />
            </div>
            <p className="text-xs text-slate-400">Documents · Mini print · ID card copy · Passport photo</p>
          </div>
        </div>
        <p className="text-sm break-all text-slate-600">{data.url}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <a className="btn-primary" href={`${BASE}/shops/qr?format=pdf`}>{t("Download PDF")}</a>
          <button className="btn-ghost" onClick={() => navigator.clipboard.writeText(data.url).then(() => setCopied(true))}>{t(copied ? "Copied" : "Copy link")}</button>
          <button className="btn-danger" onClick={regenerate}>{t("Regenerate")}</button>
        </div>
      </div>}
    </div>
  );
}

function Customers() {
  const { data, error } = useLoad(() => api("/customers"));
  return (
    <div className="space-y-4">
      <ErrorText>{error}</ErrorText>
      <Table head={["Customer", "Mobile", "Orders count", "Documents", "Last visit"]} empty={data && !data.customers.length}>
        {data?.customers.map((c: any) => (
          <tr key={c.mobile || c.name}><td className="td font-medium">{c.name}</td><td className="td">{c.mobile || "—"}</td>
            <td className="td">{c.orders}</td><td className="td">{c.documents}</td><td className="td">{when(c.lastVisit)}</td></tr>
        ))}
      </Table>
    </div>
  );
}

function StoragePage() {
  const { data, error, reload } = useLoad(() => api("/storage"));
  if (!data) return <ErrorText>{error}</ErrorText>;
  return (
    <div className="space-y-4">
      <div className="card">
        <p className="text-sm">{t(data.limit ? "{used} used of {limit}" : "{used} used", { used: size(data.used), limit: size(data.limit) })}</p>
        <progress className="mt-2 h-2 w-full" value={data.used} max={data.limit || 1} />
        <p className="mt-2 text-xs text-slate-500">{t("Files are deleted on the customer's 5 to 15 minute timer, which starts when you first open or print them. Unopened files are deleted after {days} days at most.", { days: data.retention.maxDays })}</p>
      </div>
      <Table head={["File", "Size", "Uploaded", "Auto-delete", ""]} empty={!data.documents.length}>
        {data.documents.map((d: any) => (
          <tr key={d._id}><td className="td">{d.originalFileName}</td><td className="td">{size(d.fileSize)}</td>
            <td className="td">{when(d.createdAt)}</td><td className="td">{when(d.expiresAt)}</td>
            <td className="td"><button className="btn-danger !px-3 !py-1" onClick={() => confirm(t("Delete this file for good?")) && api(`/documents/${d._id}`, "DELETE").then(reload)}>{t("Delete")}</button></td></tr>
        ))}
      </Table>
    </div>
  );
}

const PROFILE = [["shopName", "Shop name"], ["mobile", "Contact number"], ["email", "Email"], ["address", "Address"], ["city", "City"],
  ["state", "State"], ["pincode", "PIN code"], ["openingHours", "Opening hours"], ["welcomeMessage", "Welcome message"]];

function Settings() {
  const { data, error, reload } = useLoad(() => api("/shops/me"));
  const [v, setV] = useState<any>();
  const [note, setNote] = useState("");
  useEffect(() => { if (data && !v) setV(data.shop); }, [data]);
  if (!v) return <ErrorText>{error}</ErrorText>;

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = Object.fromEntries([...PROFILE.map(([k]) => k), "showContact", "acceptingOrders"].map((k) => [k, v[k]]));
    await api("/shops/me", "PATCH", body).then(() => setNote("Saved")).catch((err) => setNote(err.message));
  }
  async function logo(file?: File) {
    if (!file) return;
    const f = new FormData();
    f.append("logo", file);
    await api("/shops/logo", "POST", f).then(() => { setNote("Logo updated"); reload(); }).catch((err) => setNote(err.message));
  }

  return (
    <form onSubmit={save} className="max-w-2xl space-y-4">
      <div className="card grid gap-4 sm:grid-cols-2">
        {PROFILE.map(([k, label]) => <Field key={k} label={label} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} />)}
        <label className="block text-sm font-medium">{t("Shop logo (JPG or PNG, under 1 MB)")}
          <input type="file" accept=".png,.jpg,.jpeg" className="mt-1 block text-sm" onChange={(e) => logo(e.target.files?.[0])} />
        </label>
        <div className="space-y-2 text-sm">
          {[["acceptingOrders", "Accept customer uploads"], ["showContact", "Show contact details to customers"]].map(([k, label]) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />{t(label)}</label>
          ))}
        </div>
      </div>
      <button className="btn-primary">{t("Save changes")}</button> <span className="text-sm text-slate-600">{t(note)}</span>
    </form>
  );
}

function Support() {
  const tickets = useLoad(() => api("/tickets"));
  const [message, setMessage] = useState("");
  const send = (e: FormEvent) => {
    e.preventDefault();
    api("/tickets", "POST", { message }).then(() => { setMessage(""); tickets.reload(); }).catch((err) => alert(err.message));
  };
  return (
    <div className="max-w-2xl space-y-4">
      <form onSubmit={send} className="card space-y-3">
        <textarea className="input" required minLength={5} maxLength={1000} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Message to Wupzi support" placeholder={t("How can we help?")} />
        <button className="btn-primary">{t("Send to support")}</button>
        <ul className="text-sm text-slate-600">{tickets.data?.tickets.map((t: any) => <li key={t._id} className="mt-1"><Badge value={t.status} /> {t.message}</li>)}</ul>
      </form>
    </div>
  );
}
