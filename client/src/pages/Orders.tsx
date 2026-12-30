import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { t } from "../i18n";
import { api } from "../api";
import { Badge, ErrorText, Table, printSummary, size, useLoad, when } from "../ui";
import Preview, { download, print } from "./Preview";

const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** Time left on the customer's delete timer. */
function Timer({ order }: { order: any }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  if (!order.deleteAfterMinutes) return null;
  if (!order.deleteAt) return <p className="text-xs text-slate-500">{t("{m} min timer starts when you open or print a file", { m: order.deleteAfterMinutes })}</p>;
  const left = Math.ceil((new Date(order.deleteAt).getTime() - Date.now()) / 1000);
  if (left <= 0) return <p className="text-xs font-semibold text-slate-500">{t("Files deleted by timer")}</p>;
  return <p className="text-xs font-semibold text-red-600">{t("Files delete in {time}", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` })}</p>;
}

export function OrderList({ title, fixed }: { title?: string; fixed?: string }) {
  const [q, setQ] = useState({ search: "", status: "", range: "", from: "", to: "", page: 1 });
  const go = useNavigate();
  const set = (p: Partial<typeof q>) => setQ({ ...q, page: 1, ...p });
  const dates = q.range === "today" ? { from: day(0), to: day(0) } : q.range === "yesterday" ? { from: day(1), to: day(1) }
    : q.range === "custom" ? { from: q.from, to: q.to } : { from: "", to: "" };
  const params = new URLSearchParams(Object.entries({ search: q.search, status: fixed ?? q.status, ...dates, page: String(q.page) }).filter(([, v]) => v)).toString();
  const { data, error, reload } = useLoad(() => api(`/orders?${params}`), [params], 15_000);
  const [failed, setFailed] = useState("");

  const complete = (id: string) => api(`/orders/${id}/status`, "PATCH", { status: "completed" }).then(reload).catch((e) => setFailed(e.message));
  /** A single printable file goes straight to the print dialog; otherwise open the order. */
  async function quickPrint(id: string) {
    try {
      const { documents } = await api(`/orders/${id}`);
      const files = documents.filter((d: any) => !d.deletedAt);
      if (files.length !== 1 || files[0].mimeType.includes("word")) return go(`/app/orders/${id}`);
      await print(files[0]);
      reload();
    } catch (e: any) { setFailed(e.message); }
  }

  return (
    <div className="space-y-4">
      {title && <h2 className="text-lg font-bold">{t(title)}</h2>}
      <div className="flex flex-wrap gap-2">
        <input className="input !w-64" placeholder={t("Name, order ID or mobile")} aria-label="Search orders" value={q.search} onChange={(e) => set({ search: e.target.value })} />
        {!fixed && <select className="input !w-auto" aria-label="Status" value={q.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">{t("All statuses")}</option>
          {["new", "pending", "printing", "completed", "cancelled"].map((s) => <option key={s} value={s}>{t(s)}</option>)}
        </select>}
        <select className="input !w-auto" aria-label="Date" value={q.range} onChange={(e) => set({ range: e.target.value })}>
          <option value="">{t("Any date")}</option><option value="today">{t("Today")}</option><option value="yesterday">{t("Yesterday")}</option><option value="custom">{t("Custom range")}</option>
        </select>
        {q.range === "custom" && (["from", "to"] as const).map((k) =>
          <input key={k} type="date" aria-label={k} className="input !w-auto" value={q[k]} onChange={(e) => set({ [k]: e.target.value })} />)}
      </div>
      <ErrorText>{error || failed}</ErrorText>
      <Table head={["Order", "Customer", "Print", "Status", "Actions"]} empty={data && !data.orders.length}>
        {data?.orders.map((o: any) => (
          <tr key={o._id}>
            <td className="td"><p className="font-mono text-xs">{o.orderNumber}</p><p className="text-xs text-slate-500">{when(o.submittedAt)}</p></td>
            <td className="td"><p className="font-medium">{o.customerName}</p>{o.customerMobile && <p className="text-xs text-slate-500">{o.customerMobile}</p>}</td>
            <td className="td">
              <p className="text-xs font-medium">{printSummary(o.printOptions)} · {t("{n} file(s)", { n: o.documentCount })}</p>
              {o.printOptions?.instructions && <p className="max-w-64 truncate text-xs text-amber-700" title={o.printOptions.instructions}>{t("Note: {note}", { note: o.printOptions.instructions })}</p>}
              <Timer order={o} />
            </td>
            <td className="td"><Badge value={o.status} /></td>
            <td className="td whitespace-nowrap">
              <Link className="btn-primary !px-3 !py-1" to={`/app/orders/${o._id}`}>{t("View")}</Link>{" "}
              <button className="btn-ghost !px-3 !py-1" onClick={() => quickPrint(o._id)}>{t("Print")}</button>{" "}
              {!["completed", "cancelled"].includes(o.status) && <button className="btn-ghost !px-3 !py-1" onClick={() => complete(o._id)}>{t("✓ Done")}</button>}
            </td>
          </tr>
        ))}
      </Table>
      {data && data.pages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <button className="btn-ghost" disabled={q.page <= 1} onClick={() => setQ({ ...q, page: q.page - 1 })}>{t("Previous")}</button>
          {t("Page {page} of {pages}", { page: q.page, pages: data.pages })}
          <button className="btn-ghost" disabled={q.page >= data.pages} onClick={() => setQ({ ...q, page: q.page + 1 })}>{t("Next")}</button>
        </div>
      )}
    </div>
  );
}

export function OrderDetail() {
  const { orderId } = useParams();
  const go = useNavigate();
  const { data, error, reload } = useLoad(() => api(`/orders/${orderId}`), [orderId]);
  const [open, setOpen] = useState<any>();
  const [failed, setFailed] = useState("");
  const bill = useLoad(() => api(`/invoices?orderId=${encodeURIComponent(orderId!)}`), [orderId]);
  const run = (p: Promise<unknown>) => { setFailed(""); return p.then(reload).catch((e) => setFailed(e.message)); };
  if (!data) return <ErrorText>{error}</ErrorText>;
  const { order, documents, activity } = data;
  const status = (s: string) => run(api(`/orders/${orderId}/status`, "PATCH", { status: s }));
  const actions = order.status === "completed" ? [["printing", "Reprint"]] : order.status === "cancelled" ? [["pending", "Restore"]]
    : [...(order.status === "printing" ? [] : [["printing", "Mark printing"]]), ["completed", "Mark completed"]];

  return (
    <div className="space-y-4">
      <Link to="/app/orders?tab=all" className="text-sm text-blue-700">{t("← All orders")}</Link>
      <div className="card flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-sm text-slate-500">{order.orderNumber}</p>
          <h1 className="text-xl font-bold">{order.customerName} <Badge value={order.status} /></h1>
          <p className="text-sm text-slate-600">{order.customerMobile || t("No mobile number")} · {when(order.submittedAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.map(([s, label]) => <button key={s} className="btn-primary" onClick={() => status(s)}>{t(label)}</button>)}
          {bill.data && (bill.data.invoices[0]
            ? <Link className="btn-ghost" to={`/app/revenue/${bill.data.invoices[0]._id}`}>{t("View invoice")}</Link>
            : <Link className="btn-ghost" to={`/app/revenue/new?order=${order._id}`}>{t("Create invoice")}</Link>)}
          {!["completed", "cancelled"].includes(order.status) && <button className="btn-danger" onClick={() => confirm(t("Cancel this order?")) && status("cancelled")}>{t("Cancel order")}</button>}
          <button className="btn-danger" onClick={() => confirm(t("Delete this order and its files for good?")) && api(`/orders/${orderId}`, "DELETE").then(() => go("/app/orders")).catch((e) => setFailed(e.message))}>{t("Delete")}</button>
        </div>
      </div>
      <div className="card space-y-2">
        <h2 className="font-semibold">{t("Print instructions")}</h2>
        <p className="text-base font-bold">{printSummary(order.printOptions)}</p>
        {order.printOptions?.filePages && <p className="text-sm">{t("Pages")}: <b>{order.printOptions.filePages.reduce((n: number, p: number) => n + p, 0)}</b></p>}
        {order.printOptions?.instructions && <p className="rounded-lg bg-amber-50 p-3 text-sm whitespace-pre-wrap text-amber-900">{order.printOptions.instructions}</p>}
        {(order.printOptions?.service === "idcard" || order.printOptions?.service === "passport") && <p className="text-sm font-semibold text-red-700">{t('Ready to print. Choose "Actual size" or 100% so the size stays correct.')}</p>}
        {order.printOptions && <p className="text-xs text-slate-500">{t("Set paper size, copies, colour and sides in the print window before printing.")}</p>}
        <Timer order={order} />
      </div>
      <ErrorText>{failed || error}</ErrorText>
      <Table head={["File", "Format", "Size", "Pages", "Actions"]} empty={!documents.length}>
        {documents.map((d: any) => {
          const word = d.mimeType.includes("word");
          return (
            <tr key={d._id}>
              <td className="td font-medium">{d.originalFileName}</td>
              <td className="td">{d.originalFileName.split(".").pop().toUpperCase()}</td>
              <td className="td">{size(d.fileSize)}</td>
              <td className="td">{d.pageCount ?? "—"}</td>
              <td className="td whitespace-nowrap">
                {d.deletedAt || new Date(d.expiresAt).getTime() < Date.now() ? <span className="text-slate-500">{t("File deleted")}</span> : <>
                  {!word && <><button className="btn-primary !px-3 !py-1" onClick={() => setOpen(d)}>{t("View")}</button>{" "}
                    <button className="btn-ghost !px-3 !py-1" onClick={() => run(print(d))}>{t("Print")}</button>{" "}</>}
                  <button className="btn-ghost !px-3 !py-1" onClick={() => run(download(d))}>{t("Download")}</button>{" "}
                  <button className="btn-danger !px-3 !py-1" onClick={() => confirm(t("Delete this file for good?")) && run(api(`/documents/${d._id}`, "DELETE"))}>{t("Delete")}</button>
                  {word && <span className="ml-2 text-xs text-slate-500">{t("Download to print. Keep Protected View on and do not enable macros.")}</span>}
                </>}
              </td>
            </tr>
          );
        })}
      </Table>
      <div className="card">
        <h2 className="mb-2 font-semibold">{t("Activity")}</h2>
        <ul className="space-y-1 text-sm text-slate-600">
          {activity.map((a: any) => <li key={a._id}>{when(a.timestamp)}: {a.action === "status" ? `${t(a.previousStatus)} → ${t(a.newStatus)}` : a.action.replace("_", " ")}</li>)}
        </ul>
      </div>
      {open && <Preview doc={open} onClose={() => { setOpen(undefined); reload(); }} />}
    </div>
  );
}
