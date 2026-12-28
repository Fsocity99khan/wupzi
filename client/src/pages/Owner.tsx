import { Wordmark } from "../brand";
import { useEffect, useState, type FormEvent } from "react";
import { NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { api, BASE } from "../api";
import { Badge, ErrorText, Field, Logo, Stat, Table, size, useLoad, when } from "../ui";
import { OrderDetail, OrderList } from "./Orders";

const NAV = [["", "Dashboard"], ["new", "New Orders"], ["orders", "All Orders"], ["completed", "Completed Orders"], ["qr", "QR Code"],
  ["customers", "Customer History"], ["storage", "Storage Management"], ["settings", "Shop Settings"], ["support", "Help & Support"]];

export default function Owner() {
  const go = useNavigate();
  const [user, setUser] = useState<any>();
  useEffect(() => {
    api("/auth/me").then(({ user }) => (user.role === "admin" ? go("/admin") : setUser(user))).catch(() => go("/login"));
  }, []);
  if (!user) return <p className="p-8 text-center">Loading…</p>;
  const logout = () => api("/auth/logout", "POST").then(() => go("/login"));
  if (user.mustChangePassword) return (
    <main className="mx-auto max-w-md space-y-3 p-4">
      <Logo className="block" />
      <p className="text-sm text-slate-600">You are using a temporary password. Set your own to continue.</p>
      <ChangePassword done={() => setUser({ ...user, mustChangePassword: false })} />
      <button onClick={logout} className="cursor-pointer text-sm text-red-700">Logout</button>
    </main>
  );

  return (
    <div className="min-h-screen md:flex">
      <nav className="border-b border-slate-200 bg-white p-3 md:w-56 md:shrink-0 md:border-r md:border-b-0">
        <Logo className="mb-3 block px-2" />
        <div className="flex gap-1 overflow-x-auto md:flex-col">
          {NAV.map(([path, label]) => (
            <NavLink key={path} to={`/app/${path}`} end={path !== "orders"}
              className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap ${isActive ? "bg-blue-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>{label}</NavLink>
          ))}
          <button onClick={logout} className="cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-red-700 hover:bg-red-50">Logout</button>
        </div>
      </nav>
      <main className="min-w-0 flex-1 p-4 md:p-6">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="new" element={<OrderList key="new" title="New Orders" fixed="new" />} />
          <Route path="orders" element={<OrderList key="all" title="All Orders" />} />
          <Route path="orders/:orderId" element={<OrderDetail />} />
          <Route path="completed" element={<OrderList key="done" title="Completed Orders" fixed="completed" />} />
          <Route path="qr" element={<Qr />} />
          <Route path="customers" element={<Customers />} />
          <Route path="storage" element={<StoragePage />} />
          <Route path="settings" element={<div className="space-y-6"><Settings /><ChangePassword /></div>} />
          <Route path="support" element={<Support />} />
        </Routes>
      </main>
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
      <h2 className="text-lg font-bold">Change password</h2>
      {([["currentPassword", "Current password"], ["newPassword", "New password (8+ characters)"], ["repeat", "Repeat new password"]] as const).map(([k, label]) =>
        <Field key={k} label={label} type="password" required minLength={k === "currentPassword" ? undefined : 8} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />)}
      <ErrorText>{error}</ErrorText>
      {note && <p className="text-sm text-green-700">{note}</p>}
      <button className="btn-primary">Change password</button>
    </form>
  );
}

function Dashboard() {
  const { data: d, error } = useLoad(() => api("/dashboard"), [], 15_000);
  if (!d) return <ErrorText>{error}</ErrorText>;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{d.shop.shopName}</h1>
      {d.shop.status !== "active" && <ErrorText>{`Your shop is ${d.shop.status}. Customers cannot upload.`}</ErrorText>}
      {d.shop.status === "active" && !d.subscriptionActive && <ErrorText>Your subscription has ended. Customers cannot upload.</ErrorText>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Today's orders" value={d.today} />
        <Stat label="Waiting (new + pending)" value={d.new + d.pending} />
        <Stat label="Printing" value={d.printing} />
        <Stat label="Completed" value={d.completed} />
        <Stat label="Documents received" value={d.documents} />
        <Stat label="Storage used" value={d.plan ? `${size(d.shop.storageUsed)} / ${size(d.plan.storageLimit)}` : size(d.shop.storageUsed)} />
      </div>
      <OrderList title="Latest new orders" fixed="new" />
    </div>
  );
}

function Qr() {
  const { data, error, reload } = useLoad(() => api("/shops/qr"));
  const [copied, setCopied] = useState(false);
  const shop = useLoad(() => api("/shops/me"));
  const regenerate = () => confirm("Old posters and cards will stop working. Create a new QR code?") && api("/shops/qr/regenerate", "POST").then(reload);
  return (
    <div className="max-w-md space-y-4">
      <h1 className="text-xl font-bold">QR Code</h1>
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
          <a className="btn-primary" href={`${BASE}/shops/qr?format=pdf`}>Poster (PDF)</a>
          <a className="btn-ghost" href={`${BASE}/shops/qr?format=pdf&light=1`}>Ink-saving poster</a>
          <a className="btn-primary" href={`${BASE}/shops/qr?format=cards`}>Business cards (PDF)</a>
          <a className="btn-ghost" href={`${BASE}/shops/qr?format=png`}>QR image (PNG)</a>
          <button className="btn-ghost" onClick={() => navigator.clipboard.writeText(data.url).then(() => setCopied(true))}>{copied ? "Copied" : "Copy link"}</button>
          <button className="btn-danger" onClick={regenerate}>Regenerate</button>
        </div>
      </div>}
    </div>
  );
}

function Customers() {
  const { data, error } = useLoad(() => api("/customers"));
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Customer History</h1>
      <ErrorText>{error}</ErrorText>
      <Table head={["Customer", "Mobile", "Orders", "Documents", "Last visit"]} empty={data && !data.customers.length}>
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
      <h1 className="text-xl font-bold">Storage Management</h1>
      <div className="card">
        <p className="text-sm">{size(data.used)} used{data.limit ? ` of ${size(data.limit)}` : ""}</p>
        <progress className="mt-2 h-2 w-full" value={data.used} max={data.limit || 1} />
        <p className="mt-2 text-xs text-slate-500">Files are deleted on the customer's 5 to 15 minute timer, which starts when you first open or print them. Unopened files are deleted after {data.retention.maxDays} days at most.</p>
      </div>
      <Table head={["File", "Size", "Uploaded", "Auto-delete", ""]} empty={!data.documents.length}>
        {data.documents.map((d: any) => (
          <tr key={d._id}><td className="td">{d.originalFileName}</td><td className="td">{size(d.fileSize)}</td>
            <td className="td">{when(d.createdAt)}</td><td className="td">{when(d.expiresAt)}</td>
            <td className="td"><button className="btn-danger !px-3 !py-1" onClick={() => confirm("Delete this file for good?") && api(`/documents/${d._id}`, "DELETE").then(reload)}>Delete</button></td></tr>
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
      <h1 className="text-xl font-bold">Shop Settings</h1>
      <div className="card grid gap-4 sm:grid-cols-2">
        {PROFILE.map(([k, label]) => <Field key={k} label={label} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} />)}
        <label className="block text-sm font-medium">Shop logo (JPG or PNG, under 1 MB)
          <input type="file" accept=".png,.jpg,.jpeg" className="mt-1 block text-sm" onChange={(e) => logo(e.target.files?.[0])} />
        </label>
        <div className="space-y-2 text-sm">
          {[["acceptingOrders", "Accept customer uploads"], ["showContact", "Show contact details to customers"]].map(([k, label]) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />{label}</label>
          ))}
        </div>
      </div>
      <button className="btn-primary">Save changes</button> <span className="text-sm text-slate-600">{note}</span>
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
      <h1 className="text-xl font-bold">Help &amp; Support</h1>
      <form onSubmit={send} className="card space-y-3">
        <textarea className="input" required minLength={5} maxLength={1000} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Message to Wupzi support" placeholder="How can we help?" />
        <button className="btn-primary">Send to support</button>
        <ul className="text-sm text-slate-600">{tickets.data?.tickets.map((t: any) => <li key={t._id} className="mt-1"><Badge value={t.status} /> {t.message}</li>)}</ul>
      </form>
    </div>
  );
}
