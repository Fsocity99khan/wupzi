import { Wordmark } from "./brand";
import { locale, t } from "./i18n";
import { useCallback, useEffect, useState, type ReactNode, type InputHTMLAttributes } from "react";

/** Text wordmark. Replace with <img src="/logo.png"> once the official logo is supplied. */
export const Logo = ({ className = "" }) => <span className={`text-slate-900 ${className}`}><Wordmark className="h-8" /></span>;

export const ErrorText = ({ children }: { children?: ReactNode }) =>
  children ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{typeof children === "string" ? t(children) : children}</p> : null;

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{t(label)}</span>
      <input className="input" {...props} />
    </label>
  );
}

const TONE: Record<string, string> = {
  new: "bg-blue-100 text-blue-800", pending: "bg-amber-100 text-amber-800", printing: "bg-purple-100 text-purple-800",
  completed: "bg-green-100 text-green-800", cancelled: "bg-slate-200 text-slate-600",
  active: "bg-green-100 text-green-800", suspended: "bg-red-100 text-red-700", deactivated: "bg-slate-200 text-slate-600",
};
export const Badge = ({ value }: { value: string }) =>
  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${TONE[value] ?? "bg-slate-100"}`}>{t(value)}</span>;

export const size = (n: number) =>
  n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`;
export const when = (d: string) => new Date(d).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });

export function useLoad<T = any>(load: () => Promise<T>, deps: unknown[] = [], everyMs = 0) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const reload = useCallback(() => load().then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message)), deps);
  useEffect(() => {
    void reload();
    if (!everyMs) return;
    const t = setInterval(reload, everyMs);
    return () => clearInterval(t);
  }, [reload]);
  return { data, error, reload };
}

export const Table = ({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) => (
  <div className="card overflow-x-auto !p-0">
    <table className="w-full">
      <thead><tr>{head.map((h) => <th key={h} className="th">{h && t(h)}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
    {empty && <p className="p-8 text-center text-sm text-slate-500">{t("Nothing here yet.")}</p>}
  </div>
);

export const Stat = ({ label, value }: { label: string; value: ReactNode }) => (
  <div className="card"><p className="text-sm text-slate-500">{t(label)}</p><p className="mt-1 text-2xl font-bold">{value}</p></div>
);

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function printSummary(o?: { service?: string; pieces?: number; paperSize?: string; copies: number; color: string; sides: string }) {
  if (!o) return "—";
  const service = o.service === "mini" ? "Mini print / Collage" : o.service === "idcard" ? "ID card copy" : o.service === "passport" ? "Passport photo" : "";
  const copies = locale() === "hi-IN" ? `${o.copies} कॉपी` : `${o.copies} ${o.copies === 1 ? "copy" : "copies"}`;
  return [service && `${t(service)}${o.pieces ? ` (${o.pieces})` : ""}`, o.paperSize ?? "A4", copies,
    t(o.color === "color" ? "Colour" : "Black & white"), t(o.sides === "double" ? "Back to back" : "Single side")].filter(Boolean).join(" · ");
}

/** A row of switches between the parts of one page. */
export const Tabs = ({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[][] }) => (
  <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
    {options.map(([v, label]) => (
      <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
        className={`-mb-px cursor-pointer border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap ${value === v ? "border-blue-700 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{t(label)}</button>
    ))}
  </div>
);
