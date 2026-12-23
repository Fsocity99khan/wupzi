import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { ErrorText, Field, Logo } from "../ui";

const F = {
  email: ["email", "Email", "email"], password: ["password", "Password", "password"],
  confirm: ["confirmPassword", "Confirm password", "password"],
};
const FIELDS: Record<string, string[][]> = {
  login: [F.email, F.password],
  forgot: [F.email],
  reset: [["password", "New password", "password"]],
  register: [["ownerName", "Owner name", "text"], ["shopName", "Shop name", "text"], F.email, ["mobile", "Mobile number", "tel"],
    F.password, F.confirm, ["address", "Shop address", "text"], ["city", "City", "text"], ["state", "State", "text"], ["pincode", "PIN code", "text"]],
};
const TITLE = { login: "Log in", register: "Register your shop", forgot: "Forgot password", reset: "Set a new password" };

export default function Auth({ mode }: { mode: keyof typeof TITLE }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const go = useNavigate();
  const [query] = useSearchParams();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      if (mode === "forgot") setMessage((await api("/auth/forgot-password", "POST", v)).message);
      else if (mode === "reset") setMessage((await api("/auth/reset-password", "POST", { ...v, token: query.get("token") ?? "" })).message);
      else {
        const { user } = await api(`/auth/${mode}`, "POST", v);
        go(user.role === "admin" ? "/admin" : "/app");
      }
    } catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <main className={`mx-auto p-4 pt-12 ${mode === "register" ? "max-w-xl" : "max-w-sm"}`}>
      <div className="mb-6 text-center"><Logo className="!text-4xl" /></div>
      <form onSubmit={submit} className="card space-y-4" key={mode}>
        <h1 className="text-xl font-bold">{TITLE[mode]}</h1>
        <div className={mode === "register" ? "grid gap-4 sm:grid-cols-2" : "space-y-4"}>
          {FIELDS[mode].map(([name, label, type]) => (
            <Field key={name} label={label} type={type} required value={v[name] ?? ""} onChange={(e) => setV({ ...v, [name]: e.target.value })} />
          ))}
        </div>
        <ErrorText>{error}</ErrorText>
        {message && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{message}</p>}
        <button className="btn-primary w-full" disabled={busy}>{TITLE[mode]}</button>
        <div className="flex justify-between text-sm text-blue-700">
          {mode === "login" ? <><Link to="/register">Register a shop</Link><Link to="/forgot-password">Forgot password?</Link></> : <Link to="/login">Back to log in</Link>}
        </div>
      </form>
    </main>
  );
}
