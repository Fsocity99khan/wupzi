import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { Badge, ErrorText, Field, Logo, Stat, Table, size, useLoad, when } from "../ui";

const GB = 1024 ** 3;

export default function Admin() {
  const go = useNavigate();
  const [ok, setOk] = useState(false);
  const [tab, setTab] = useState("Shops");
  const [me, setMe] = useState<any>();
  useEffect(() => {
    api("/auth/me").then(({ user }) => {
      if (user.role !== "admin") return void go("/app");
      setMe(user);
      setOk(true);
      if (user.mustChangePassword) setTab("Account");
    }).catch(() => go("/login"));
  }, []);
  if (!ok) return null;
  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4">
      <header className="flex items-center gap-3">
        <Logo /><span className="mr-auto text-sm font-semibold text-slate-500">Super Admin</span>
        {(me.mustChangePassword ? ["Account"] : ["Shops", "Plans", "Payments", "Support", "Account"]).map((t) => <button key={t} className={t === tab ? "btn-primary" : "btn-ghost"} onClick={() => setTab(t)}>{t}</button>)}
        <button className="btn-danger" onClick={() => api("/auth/logout", "POST").then(() => go("/login"))}>Logout</button>
      </header>
      {tab === "Account" && <Account me={me} done={(email) => { setMe({ ...me, email, mustChangePassword: false }); setTab("Shops"); }} />}
      {tab === "Shops" && <Shops />}
      {tab === "Plans" && <Plans />}
      {tab === "Payments" && <Payments />}
      {tab === "Support" && <Support />}
    </main>
  );
}

function Shops() {
  const [search, setSearch] = useState("");
  const stats = useLoad(() => api("/admin/dashboard"));
  const shops = useLoad(() => api(`/admin/shops?search=${encodeURIComponent(search)}`), [search]);
  const plans = useLoad(() => api("/admin/plans"));
  const [error, setError] = useState("");
  const run = (p: Promise<unknown>) => p.then(() => { setError(""); shops.reload(); stats.reload(); }).catch((e) => setError(e.message));

  function assign(shopId: string, planId: string) {
    const plan = plans.data?.plans.find((p: any) => p._id === planId);
    if (!plan) return;
    const amount = prompt(`Amount received for ${plan.name} (₹). Enter 0 for a free period.`, String(plan.monthlyPrice));
    if (amount === null) return;
    const reference = Number(amount) > 0 ? prompt("Payment reference (UPI/bank)", "") ?? "" : "";
    run(api(`/admin/shops/${shopId}/subscription`, "POST", { planId, amount: Number(amount), reference }));
  }

  const s = stats.data;
  return (
    <>
      {s && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total shops" value={s.totalShops} /><Stat label="Active" value={s.activeShops} />
        <Stat label="Suspended" value={s.suspendedShops} />
        <Stat label="Orders" value={s.orders} /><Stat label="Documents" value={s.documents} />
        <Stat label="Storage" value={size(s.storage)} /><Stat label={`MRR (${s.activeSubscriptions} active subscriptions)`} value={`₹${s.mrr}`} />
      </div>}
      <input className="input !w-72" placeholder="Search shop, city, email, mobile" aria-label="Search shops" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ErrorText>{error || shops.error}</ErrorText>
      <Table head={["Shop", "Owner", "Status", "Usage", "Plan", "Actions"]} empty={shops.data && !shops.data.shops.length}>
        {shops.data?.shops.map((x: any) => (
          <tr key={x.id}>
            <td className="td"><b>{x.shopName}</b><br /><span className="text-slate-500">{x.city}</span></td>
            <td className="td">{x.ownerName}<br /><span className="text-slate-500">{x.mobile} · {x.email}</span></td>
            <td className="td"><Badge value={x.status} /></td>
            <td className="td">{x.ordersThisMonth} orders<br />{size(x.storageUsed)}</td>
            <td className="td">
              <select className="input !w-auto" aria-label="Plan" value="" onChange={(e) => assign(x.id, e.target.value)}>
                <option value="">{x.planId ?? "none"}{x.planId && !x.subscriptionActive ? " (ended)" : ""}</option>
                {plans.data?.plans.filter((p: any) => p.isActive).map((p: any) => <option key={p._id} value={p._id}>Set {p.name}</option>)}
              </select>
              {x.endDate && <p className="text-xs text-slate-500">till {when(x.endDate)} · {x.paymentStatus}</p>}
            </td>
            <td className="td">
              {x.status !== "active" && <button className="btn-primary !px-3 !py-1" onClick={() => run(api(`/admin/shops/${x.id}/status`, "PATCH", { status: "active" }))}>Activate</button>}
              <button className="btn-ghost !px-3 !py-1" onClick={() => confirm(`Give ${x.shopName} a new temporary password?`) && api(`/admin/shops/${x.id}/reset-password`, "POST")
                .then((r) => prompt(`Temporary password for ${r.email}. Copy it now; it is shown only once.`, r.password)).catch((e) => setError(e.message))}>Reset password</button>{" "}
              {x.status === "active" && <button className="btn-danger !px-3 !py-1" onClick={() => run(api(`/admin/shops/${x.id}/status`, "PATCH", { status: "suspended" }))}>Suspend</button>}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function Account({ me, done }: { me: any; done: (email: string) => void }) {
  const [v, setV] = useState({ email: me.email, currentPassword: "", newPassword: "", repeat: "" });
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault();
    setError(""); setNote("");
    if (v.newPassword !== v.repeat) return setError("The two new passwords do not match.");
    const { repeat, ...body } = v;
    await api("/admin/account", "POST", body)
      .then(() => { setNote("Saved"); done(body.email.trim().toLowerCase()); })
      .catch((err) => setError(err.message));
  }
  return (
    <form onSubmit={save} className="card max-w-md space-y-3">
      <h2 className="text-lg font-bold">Admin ID and password</h2>
      {me.mustChangePassword && <p className="text-sm text-slate-600">You are using a temporary password. Set your own to continue.</p>}
      {([["email", "Admin ID (email)", "email"], ["currentPassword", "Current password", "password"],
        ["newPassword", "New password (12+ characters)", "password"], ["repeat", "Repeat new password", "password"]] as const).map(([k, label, type]) =>
        <Field key={k} label={label} type={type} required value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />)}
      <ErrorText>{error}</ErrorText>
      {note && <p className="text-sm text-green-700">{note}</p>}
      <button className="btn-primary">Save</button>
    </form>
  );
}

const blank = { _id: "", name: "", monthlyPrice: 0, orderLimit: 100, gb: 2, isActive: true };

function Plans() {
  const { data, error, reload } = useLoad(() => api("/admin/plans"));
  const [f, setF] = useState(blank);
  const [failed, setFailed] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault();
    const body = { name: f.name, monthlyPrice: +f.monthlyPrice, orderLimit: +f.orderLimit, storageLimit: Math.round(+f.gb * GB), isActive: f.isActive };
    await api(f._id ? `/admin/plans/${f._id}` : "/admin/plans", f._id ? "PATCH" : "POST", body)
      .then(() => { setF(blank); setFailed(""); reload(); }).catch((err) => setFailed(err.message));
  }
  return (
    <>
      <ErrorText>{error || failed}</ErrorText>
      <Table head={["Plan", "Price", "Orders", "Storage", "State", ""]}>
        {data?.plans.map((p: any) => (
          <tr key={p._id}><td className="td font-medium">{p.name}</td><td className="td">₹{p.monthlyPrice}</td><td className="td">{p.orderLimit}</td>
            <td className="td">{size(p.storageLimit)}</td><td className="td">{p.isActive ? "Active" : "Off"}</td>
            <td className="td"><button className="btn-ghost !px-3 !py-1" onClick={() => setF({ ...p, gb: p.storageLimit / GB })}>Edit</button></td></tr>
        ))}
      </Table>
      <form onSubmit={save} className="card grid gap-3 sm:grid-cols-4">
        {([["name", "Name"], ["monthlyPrice", "Price (₹)"], ["orderLimit", "Orders/month"], ["gb", "Storage (GB)"]] as const).map(([k, label]) =>
          <Field key={k} label={label} required type={k === "name" ? "text" : "number"} step="any" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />Active</label>
        <button className="btn-primary">{f._id ? "Save plan" : "Create plan"}</button>
        {f._id && <button type="button" className="btn-ghost" onClick={() => setF(blank)}>Cancel</button>}
      </form>
    </>
  );
}

function Payments() {
  const { data, error } = useLoad(() => api("/admin/subscriptions"));
  return (
    <>
      <ErrorText>{error}</ErrorText>
      <Table head={["Date", "Shop ID", "Amount", "Reference"]} empty={data && !data.payments.length}>
        {data?.payments.map((p: any) => <tr key={p._id}><td className="td">{when(p.createdAt)}</td><td className="td font-mono text-xs">{p.shopId}</td><td className="td">₹{p.amount}</td><td className="td">{p.reference || "—"}</td></tr>)}
      </Table>
    </>
  );
}

function Support() {
  const { data, error, reload } = useLoad(() => api("/admin/tickets"));
  return (
    <>
      <ErrorText>{error}</ErrorText>
      <Table head={["Date", "Shop", "Message", "Status", ""]} empty={data && !data.tickets.length}>
        {data?.tickets.map((t: any) => (
          <tr key={t._id}><td className="td">{when(t.createdAt)}</td><td className="td">{t.shopName}</td><td className="td">{t.message}</td><td className="td"><Badge value={t.status} /></td>
            <td className="td">{t.status === "open" && <button className="btn-ghost !px-3 !py-1" onClick={() => api(`/admin/tickets/${t._id}`, "PATCH").then(reload)}>Resolve</button>}</td></tr>
        ))}
      </Table>
    </>
  );
}
