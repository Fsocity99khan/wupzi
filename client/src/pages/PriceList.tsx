import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { t } from "../i18n";
import { COLOURS, PAPERS, PIECES, SIDES, type Prices } from "../prices";
import { ErrorText, useLoad } from "../ui";

export default function PriceList() {
  const { data, error } = useLoad(() => api("/shops/me"));
  const [v, setV] = useState<Record<string, string>>();
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState("");
  useEffect(() => {
    if (data && !v) setV(Object.fromEntries(Object.entries(data.shop.prices ?? {}).map(([k, n]) => [k, String(n)])));
  }, [data]);
  if (!v) return <ErrorText>{error}</ErrorText>;

  async function save(e: FormEvent) {
    e.preventDefault();
    setNote(""); setFailed("");
    // A blank box means the shop has no rate for that service.
    const prices: Prices = Object.fromEntries(Object.entries(v!).filter(([, n]) => n !== "").map(([k, n]) => [k, Number(n)]));
    await api("/shops/me", "PATCH", { prices }).then(() => setNote("Saved")).catch((err) => setFailed(err.message));
  }
  const box = (key: string, label: string) => (
    <input className="input min-w-20" type="number" inputMode="decimal" min={0} max={100000} step="0.01" placeholder="₹" aria-label={label}
      value={v[key] ?? ""} onChange={(e) => { setNote(""); setV({ ...v, [key]: e.target.value }); }} />
  );

  return (
    <form onSubmit={save} className="max-w-2xl space-y-4">
      <p className="text-sm text-slate-600">{t("Enter your rates in rupees. Invoices for orders fill in from this list. Leave a box empty if you do not offer it.")}</p>
      <div className="card space-y-2 overflow-x-auto">
        <h2 className="font-bold">{t("Documents and mini print")}</h2>
        <table className="w-full text-sm">
          <thead>
            <tr><th />{COLOURS.map(([c, name]) => <th key={c} colSpan={2} className="pb-1 font-semibold">{t(name)}</th>)}</tr>
            <tr className="text-xs text-slate-500">
              <th />{COLOURS.flatMap(([c]) => SIDES.map(([s, side]) => <th key={c + s} className="px-1 pb-1 font-medium">{t(side)}</th>))}
            </tr>
          </thead>
          <tbody>
            {PAPERS.map((p) => (
              <tr key={p}>
                <th className="pr-2 text-left">{p}</th>
                {COLOURS.flatMap(([c, name]) => SIDES.map(([s, side]) => <td key={c + s} className="p-1">{box(`${p}-${c}-${s}`, `${p} ${name} ${side}`)}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-slate-500">{t("Single side is the rate for one page. Back to back is the rate for one sheet with both sides printed.")}</p>
      </div>
      <div className="card space-y-2">
        <h2 className="font-bold">{t("ID card copy")} <span className="text-xs font-normal text-slate-500">{t("per copy")}</span></h2>
        <div className="grid grid-cols-2 gap-3">
          {COLOURS.map(([c, name]) => <label key={c} className="text-sm font-medium">{t(name)}{box(`idcard-${c}`, `ID card ${name}`)}</label>)}
        </div>
      </div>
      <div className="card space-y-2">
        <h2 className="font-bold">{t("Passport photo")} <span className="text-xs font-normal text-slate-500">{t("per set")}</span></h2>
        <div className="grid grid-cols-3 gap-3">
          {PIECES.map((n) => <label key={n} className="text-sm font-medium">{t("{n} photos", { n })}{box(`passport-${n}`, `Passport ${n}`)}</label>)}
        </div>
      </div>
      <ErrorText>{failed}</ErrorText>
      <button className="btn-primary">{t("Save changes")}</button> <span className="text-sm text-slate-600">{t(note)}</span>
    </form>
  );
}
