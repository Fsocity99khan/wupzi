import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { locale, t } from "../i18n";
import { orderLine, priceList } from "../prices";
import { ErrorText, Field, Stat, Table, rupees, useLoad } from "../ui";

const date = (d: string) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
const METHODS = [["cash", "Cash"], ["upi", "UPI"], ["card", "Card"]];

export function Revenue() {
  const [page, setPage] = useState(1);
  const money = useLoad(() => api("/revenue"));
  const list = useLoad(() => api(`/invoices?page=${page}`), [page]);
  const top = Math.max(1, ...(money.data?.days.map((d: any) => d.total) ?? []));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{t("Revenue")}</h1>
        <Link className="btn-primary" to="/app/revenue/new">{t("+ New invoice")}</Link>
      </div>
      <ErrorText>{money.error || list.error}</ErrorText>
      {money.data && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Stat label="Today" value={rupees(money.data.today)} />
          <Stat label="This month" value={rupees(money.data.month)} />
          <Stat label="Money to collect" value={rupees(money.data.unpaid)} />
        </div>
        <div className="card">
          <p className="mb-3 text-sm font-semibold">{t("Last 7 days")}</p>
          <div className="flex items-end gap-2">
            {money.data.days.map((d: any) => (
              <div key={d.day} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <span className="text-[11px] text-slate-600">{d.total ? rupees(d.total) : ""}</span>
                <div className="w-full max-w-10 rounded-t bg-blue-600" style={{ height: `${Math.max(2, (d.total / top) * 96)}px` }} />
                <span className="text-[11px] text-slate-500">{new Date(`${d.day}T12:00:00+05:30`).toLocaleDateString(locale(), { weekday: "short" })}</span>
              </div>
            ))}
          </div>
        </div>
      </>}
      <h2 className="text-lg font-bold">{t("Invoices")}</h2>
      <Table head={["No.", "Customer", "Date", "Amount", "Status"]} empty={list.data && !list.data.invoices.length}>
        {list.data?.invoices.map((i: any) => (
          <tr key={i._id}>
            <td className="td"><Link className="font-mono text-xs font-semibold text-blue-700 underline" to={`/app/revenue/${i._id}`}>{i.number}</Link></td>
            <td className="td font-medium">{i.customerName}</td>
            <td className="td">{date(i.createdAt)}</td>
            <td className="td font-semibold">{rupees(i.total)}</td>
            <td className="td"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${i.paid ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>{t(i.paid ? "Paid" : "Unpaid")}</span></td>
          </tr>
        ))}
      </Table>
      {list.data && list.data.pages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("Previous")}</button>
          {t("Page {page} of {pages}", { page, pages: list.data.pages })}
          <button className="btn-ghost" disabled={page >= list.data.pages} onClick={() => setPage(page + 1)}>{t("Next")}</button>
        </div>
      )}
    </div>
  );
}

/** A blank bill, or one filled from an order and the shop's price list. Every value can be changed. */
export function NewInvoice() {
  const [params] = useSearchParams();
  const orderId = params.get("order") ?? undefined;
  const go = useNavigate();
  const [customerName, setName] = useState("");
  const [customerMobile, setMobile] = useState("");
  const [items, setItems] = useState([{ description: "", qty: "1", rate: "" }]);
  const [paid, setPaid] = useState(true);
  const [method, setMethod] = useState("cash");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkPages, setCheckPages] = useState(false);
  const shop = useLoad(() => api("/shops/me"));
  const rates = priceList(shop.data?.shop.prices ?? {});

  useEffect(() => {
    if (!orderId) return;
    Promise.all([api(`/orders/${orderId}`), api("/shops/me")]).then(([{ order }, { shop }]) => {
      setName(order.customerName); setMobile(order.customerMobile ?? "");
      if (!order.printOptions) return;
      const { checkPages, ...line } = orderLine(order.printOptions, shop.prices ?? {});
      setItems([line]);
      setCheckPages(checkPages);
    }).catch((e) => setError(e.message));
  }, [orderId]);

  /** Fills the empty first line, or adds a new one. */
  function addRate(index: string) {
    const picked = rates[Number(index)];
    if (!picked) return;
    const line = { description: picked.description, qty: "1", rate: String(picked.rate) };
    setItems(items.length === 1 && !items[0].description && !items[0].rate ? [line] : [...items, line].slice(0, 20));
  }

  const change = (n: number, key: string, value: string) => setItems(items.map((i, k) => (k === n ? { ...i, [key]: value } : i)));
  const total = items.reduce((sum, i) => sum + Math.round((Number(i.rate) || 0) * 100) * (Number(i.qty) || 0), 0);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const { invoice } = await api("/invoices", "POST", {
        customerName, customerMobile, orderId, paid, method,
        items: items.map((i) => ({ description: i.description, qty: Number(i.qty), rate: Number(i.rate) })),
      });
      go(`/app/revenue/${invoice._id}`, { replace: true });
    } catch (err: any) { setError(err.message); setBusy(false); }
  }

  return (
    <form onSubmit={save} className="max-w-2xl space-y-4">
      <Link to="/app/revenue" className="text-sm text-blue-700">{t("← Revenue")}</Link>
      <h1 className="text-xl font-bold">{t("+ New invoice")}</h1>
      <div className="card grid gap-4 sm:grid-cols-2">
        <Field label="Customer name" required minLength={2} maxLength={60} value={customerName} onChange={(e) => setName(e.target.value)} />
        <Field label="Mobile number (optional)" inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} value={customerMobile} onChange={(e) => setMobile(e.target.value)} />
      </div>
      <div className="card space-y-3">
        {checkPages && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{t("The page count is not known for this order. Check the quantity.")}</p>}
        {rates.length > 0 ? (
          <select className="input" aria-label={t("Add from price list")} value="" onChange={(e) => addRate(e.target.value)}>
            <option value="">{t("Add from price list")}</option>
            {rates.map((r, n) => <option key={n} value={n}>{r.description} · ₹{r.rate}</option>)}
          </select>
        ) : shop.data && <p className="text-sm text-slate-500"><Link className="text-blue-700 underline" to="/app/settings?tab=prices">{t("Set your price list")}</Link></p>}
        {items.map((i, n) => (
          <div key={n} className="grid grid-cols-[1fr_1fr_auto] gap-2 sm:grid-cols-[1fr_5rem_7rem_auto]">
            <input className="input col-span-3 sm:col-span-1" required maxLength={120} aria-label={t("Item")} placeholder={t("Example: colour print, spiral binding")} value={i.description} onChange={(e) => change(n, "description", e.target.value)} />
            <input className="input" type="number" inputMode="numeric" required min={1} max={10000} aria-label={t("Qty")} placeholder={t("Qty")} value={i.qty} onChange={(e) => change(n, "qty", e.target.value)} />
            <input className="input" type="number" inputMode="decimal" required min={0} max={100000} step="0.01" aria-label={t("Rate ₹")} placeholder={t("Rate ₹")} value={i.rate} onChange={(e) => change(n, "rate", e.target.value)} />
            <button type="button" className="btn-danger !px-3" aria-label={t("Remove")} disabled={items.length === 1} onClick={() => setItems(items.filter((_, k) => k !== n))}>✕</button>
          </div>
        ))}
        <button type="button" className="btn-ghost" disabled={items.length >= 20} onClick={() => setItems([...items, { description: "", qty: "1", rate: "" }])}>{t("+ Add item")}</button>
        <p className="text-right text-lg font-extrabold">{t("Total")}: {rupees(total)}</p>
      </div>
      <div className="card flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />{t("Payment received")}</label>
        {paid && <label className="flex items-center gap-2 text-sm">{t("Paid by")}
          <select className="input !w-auto" value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map(([v, label]) => <option key={v} value={v}>{t(label)}</option>)}
          </select>
        </label>}
      </div>
      <ErrorText>{error}</ErrorText>
      <button className="btn-primary" disabled={busy}>{t("Save invoice")}</button>
    </form>
  );
}

/** Printed through the browser, which also saves it as a PDF and draws Hindi correctly. */
export function InvoicePage() {
  const { invoiceId } = useParams();
  const go = useNavigate();
  const { data, error, reload } = useLoad(() => api(`/invoices/${invoiceId}`), [invoiceId]);
  const [failed, setFailed] = useState("");
  if (!data) return <ErrorText>{error}</ErrorText>;
  const { invoice, shop } = data;
  const fail = (e: Error) => setFailed(e.message);
  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link to="/app/revenue" className="mr-auto text-sm text-blue-700">{t("← Revenue")}</Link>
        <button className="btn-primary" onClick={() => window.print()}>{t("Print / Save as PDF")}</button>
        <button className="btn-ghost" onClick={() => api(`/invoices/${invoiceId}`, "PATCH", { paid: !invoice.paid }).then(reload).catch(fail)}>{t(invoice.paid ? "Mark unpaid" : "Mark paid")}</button>
        <button className="btn-danger" onClick={() => confirm(t("Delete this invoice? It will be removed from your revenue.")) && api(`/invoices/${invoiceId}`, "DELETE").then(() => go("/app/revenue")).catch(fail)}>{t("Delete")}</button>
      </div>
      <ErrorText>{failed}</ErrorText>
      <article className="card space-y-4 print:border-0 print:p-0">
        <header className="flex flex-wrap justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h1 className="text-2xl font-extrabold">{shop.shopName}</h1>
            <p className="text-sm text-slate-600">{shop.address}<br />{shop.mobile}</p>
          </div>
          <div className="text-right text-sm">
            <p className="text-lg font-bold">{t("Invoice")}</p>
            <p className="font-mono">{invoice.number}</p>
            <p>{date(invoice.createdAt)}</p>
          </div>
        </header>
        <p className="text-sm"><span className="text-slate-500">{t("Bill to")}: </span><b>{invoice.customerName}</b>{invoice.customerMobile && ` · ${invoice.customerMobile}`}</p>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-slate-300 text-left">
            <th className="py-1">{t("Item")}</th><th className="py-1 text-right">{t("Qty")}</th><th className="py-1 text-right">{t("Rate ₹")}</th><th className="py-1 text-right">{t("Amount")}</th>
          </tr></thead>
          <tbody>{invoice.items.map((i: any, n: number) => (
            <tr key={n} className="border-b border-slate-100">
              <td className="py-1 pr-2">{i.description}</td><td className="py-1 text-right">{i.qty}</td><td className="py-1 text-right">{rupees(i.rate)}</td><td className="py-1 text-right">{rupees(i.qty * i.rate)}</td>
            </tr>
          ))}</tbody>
        </table>
        <p className="text-right text-xl font-extrabold">{t("Total")}: {rupees(invoice.total)}</p>
        <p className="text-sm font-semibold">{t(invoice.paid ? "Paid" : "Unpaid")}{invoice.paid && ` · ${t(METHODS.find(([v]) => v === invoice.method)?.[1] ?? "")}`}</p>
        <p className="text-center text-sm text-slate-500">{t("Thank you!")}</p>
      </article>
    </div>
  );
}
