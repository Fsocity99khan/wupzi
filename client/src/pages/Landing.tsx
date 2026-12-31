import { useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import "@fontsource-variable/inter";
import "./landing.css";
import { Wordmark } from "../brand";
import { FAQ, WHAT_IS_WUPZI } from "./faq";

const GRADIENT = "bg-gradient-to-r from-indigo-500 to-emerald-400 font-bold text-slate-950 transition hover:opacity-95";
const PRINTER = "M6 9V4a2 2 0 012-2h8a2 2 0 012 2v5M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6v-8z";

const Icon = ({ d, className = "h-5 w-5", width = 2 }: { d: string; className?: string; width?: number }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth={width} viewBox="0 0 24 24" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
);

const STEPS = [
  { n: "01", title: "Scan", text: "Customer scans your counter QR code. No app and no account required.",
    icon: "M3 7V5a2 2 0 012-2h2m10 0h2a2 2 0 012 2v2m0 10v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2M8 8h8v8H8z",
    card: "border-indigo-500/40 hover:border-indigo-400", tone: "text-indigo-400", box: "border-indigo-500/30 bg-indigo-500/10" },
  { n: "02", title: "Upload", text: "They enter their name and select one or more files from their phone.",
    icon: "M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 12V4m0 0L8 8m4-4l4 4",
    card: "border-emerald-500/40 hover:border-emerald-400", tone: "text-emerald-400", box: "border-emerald-500/30 bg-emerald-500/10" },
  { n: "03", title: "Print", text: "The order appears on your screen. Preview, print and mark it done.",
    icon: PRINTER, card: "border-teal-500/40 hover:border-teal-400", tone: "text-teal-300", box: "border-teal-500/30 bg-teal-500/10" },
];

/** Decorative QR-style squares. It is not a scannable code. */
function FakeQr() {
  const blocks = [[40,10,8,8],[52,18,8,8],[40,34,10,10],[56,38,8,12],[10,42,10,10],[26,46,8,8],[72,44,8,8],[84,44,10,10],
    [42,58,12,8],[62,60,8,12],[42,74,8,16],[58,80,14,10],[78,72,14,8],[78,86,12,8]];
  return (
    <svg className="h-full w-full text-slate-900" viewBox="0 0 100 100" fill="currentColor" aria-hidden>
      {[[4,4],[68,4],[4,68]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="28" height="28" rx="3" fill="none" stroke="currentColor" strokeWidth="6" />
          <rect x={x + 8} y={y + 8} width="12" height="12" rx="1" />
        </g>
      ))}
      {blocks.map(([x, y, w, h]) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} />)}
    </svg>
  );
}

function Order({ title, detail, className, children }: { title: string; detail: string; className: string; children: ReactNode }) {
  return (
    <div className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 ${className}`}>
      <div className="min-w-0">
        <p className="text-xs font-bold text-white">{title}</p>
        <p className="mt-0.5 truncate text-[11px] text-slate-400">{detail}</p>
      </div>
      {children}
    </div>
  );
}

const Small = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
    <h3 className="text-sm font-bold text-white">{title}</h3>
    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{children}</p>
  </div>
);

export default function Landing() {
  const popup = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const watch = () => {
    popup.current?.showModal();
    video.current?.play().catch(() => {}); // if the browser refuses, the play button is still there
  };
  const close = () => popup.current?.close();
  const rewind = () => {
    if (!video.current) return;
    video.current.pause();
    video.current.currentTime = 0;
  };
  return (
    <div className="landing min-h-screen text-slate-100 antialiased">
      <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-[#0B0F1A]/80 backdrop-blur-lg">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <a href="#" className="flex items-center text-white">
            <Wordmark />
          </a>
          <nav className="hidden items-center gap-1 rounded-full border border-slate-800 bg-slate-900/70 p-1 text-xs font-medium text-slate-300 md:flex">
            {[["#how-it-works", "How It Works"], ["#features", "Key Features"], ["#dashboard", "Shop Dashboard"], ["#faq", "FAQ"], ["#cta", "Get Started"]].map(([href, label]) => (
              <a key={href} href={href} className="rounded-full px-4 py-1.5 transition hover:bg-slate-800 hover:text-white">{label}</a>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/login" className="rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold whitespace-nowrap text-slate-200 hover:border-slate-500 sm:px-4">Sign In</Link>
            <Link to="/register" className={`rounded-lg px-3 py-2 text-xs whitespace-nowrap sm:px-4 ${GRADIENT}`}>Register<span className="hidden sm:inline"> Your Shop</span></Link>
          </div>
        </div>
      </header>

      <section id="dashboard" className="pt-14 pb-20 lg:pt-20 lg:pb-28">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/80 px-3.5 py-1.5 text-xs font-medium text-slate-300">
              <span className="text-amber-400">★</span> Built for Xerox &amp; Copy Shops
            </p>
            <h1 className="mt-6 text-4xl font-black tracking-tight text-white sm:text-5xl lg:text-6xl lg:leading-[1.06]">
              Customers scan.<br />
              <span className="bg-gradient-to-r from-indigo-400 via-sky-300 to-emerald-400 bg-clip-text text-transparent">You print.</span>
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate-400">
              Collect print jobs at your counter with a QR code. No WhatsApp number sharing, no app downloads, no file mix-ups. Free to use.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link to="/register" className="rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/25 hover:brightness-110">Register Your Shop — It's Free</Link>
              <button type="button" onClick={watch} className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900/70 px-5 py-3 text-sm font-semibold text-slate-200 hover:border-slate-500">▶ Watch Video</button>
            </div>
            <p className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
              <span>⚡ No app needed</span><span>• Works with your printer</span><span>• Auto-deletes files</span>
            </p>
          </div>

          <div className="flex flex-col items-stretch gap-5 sm:flex-row lg:col-span-7">
            <div className="glow flex flex-col items-center justify-between rounded-2xl border border-indigo-500/50 bg-slate-900/90 p-5 sm:w-56">
              <div className="text-center">
                <p className="text-xs font-bold text-white">Counter QR Card</p>
                <p className="mt-0.5 text-[10px] font-semibold tracking-widest text-slate-400 uppercase">Scan to Print</p>
              </div>
              <div className="relative my-5 flex h-32 w-32 items-center justify-center rounded-xl bg-white p-2.5">
                <FakeQr />
                <div className="scanline pointer-events-none absolute right-1 left-1 h-0.5 bg-emerald-400 shadow-[0_0_10px_#34d399]" />
              </div>
              <p className="text-sm font-bold text-white">Your Shop</p>
            </div>

            <div className="flex min-w-0 flex-1 flex-col justify-between rounded-2xl border border-slate-700/80 bg-slate-900/80 p-5">
              <div>
                <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
                  <h2 className="text-sm font-bold text-white">Live Order Queue</h2>
                  <span className="rounded-full border border-slate-700 px-2.5 py-1 text-[10px] font-semibold text-slate-400">Example</span>
                </div>
                <div className="mt-4 space-y-3">
                  <Order title="Order #003 · Rahul S." detail="ID_Proof.pdf · 2 pages" className="border-emerald-500/40 bg-emerald-500/5">
                    <span className="shrink-0 rounded-lg bg-emerald-400 px-3 py-1.5 text-[11px] font-bold text-slate-950">Print</span>
                  </Order>
                  <Order title="Order #002 · Priya D." detail="Project_Report.pdf · 18 pages" className="border-slate-700/80 bg-slate-800/40">
                    <span className="shrink-0 rounded-lg border border-indigo-400/30 bg-indigo-500/15 px-3 py-1.5 text-[11px] font-semibold text-indigo-300">Printing</span>
                  </Order>
                  <Order title="Order #001 · Amit K." detail="Resume.pdf · 1 page" className="border-slate-800 bg-slate-900/60 opacity-80">
                    <span className="shrink-0 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-400">Done</span>
                  </Order>
                </div>
              </div>
              <p className="mt-4 border-t border-slate-800 pt-3 text-[11px] text-slate-400">New orders appear here as customers submit them.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="border-t border-slate-800/80 py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">Scan · Upload · Print</p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Go from scan to print in seconds</h2>
            <p className="mt-3 font-mono text-xs font-semibold text-emerald-400">01 → 02 → 03</p>
          </div>
          <div className="grid gap-5 md:grid-cols-3 lg:col-span-9">
            {STEPS.map((s) => (
              <div key={s.n} className={`flex items-start gap-4 rounded-2xl border bg-slate-900/70 p-6 transition ${s.card}`}>
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${s.box} ${s.tone}`}><Icon d={s.icon} /></div>
                <div>
                  <h3 className="text-sm font-bold text-white"><span className={s.tone}>{s.n}.</span> {s.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{s.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="features" className="border-t border-slate-800/80 py-20">
        <div className="mx-auto grid max-w-7xl items-start gap-10 px-6 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Built for busy print counters</h2>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">Keep your shop organized, protect customer privacy and handle rush hours with ease.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-12 lg:col-span-9">
            <div className="rounded-2xl border border-indigo-500/35 bg-gradient-to-b from-slate-900 to-slate-900/60 p-6 md:col-span-5">
              <h3 className="text-sm font-bold text-white">Zero WhatsApp Chaos</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">Customers upload directly, without saving your personal number or flooding your chats.</p>
              <div className="mt-6 flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px]">
                <div className="flex-1 rounded-lg bg-rose-500/10 px-2.5 py-2 text-rose-300">Messy chats ✕</div>
                <span className="text-slate-500">vs</span>
                <div className="flex-1 rounded-lg bg-emerald-500/10 px-2.5 py-2 font-semibold text-emerald-300">Clean queue ✓</div>
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-b from-slate-900 to-slate-900/60 p-6 md:col-span-3">
              <h3 className="text-sm font-bold text-white">Auto-Delete Privacy</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">Customers choose 5, 10 or 15 minutes. Files are deleted that long after you first open or print them.</p>
              <div className="mt-6 flex h-16 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/70 text-emerald-400">
                <Icon className="h-8 w-8" width={1.8} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </div>
            </div>
            <div className="grid gap-4 md:col-span-4">
              <Small title="Nothing to Install">Runs in your browser and prints through your own printer.</Small>
              <Small title="Private to Your Shop">Other shops cannot see your customers or their documents.</Small>
              <Small title="Quick Search & Filters">Find any customer's job by name, order ID or mobile number.</Small>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="border-t border-slate-800/80 py-20">
        <div className="mx-auto max-w-3xl px-6">
          <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">What is Wupzi?</h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">{WHAT_IS_WUPZI}</p>
          <h2 className="mt-12 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Frequently asked questions</h2>
          <div className="mt-6 space-y-3">
            {FAQ.map((f) => (
              <div key={f.q} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <h3 className="text-sm font-bold text-white">{f.q}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{f.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="cta" className="border-t border-slate-800/80 py-20">
        <div className="mx-auto max-w-4xl px-6">
          <div className="glow rounded-3xl border border-indigo-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/50 p-10 text-center">
            <h2 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Ready to simplify your counter?</h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-slate-300">Register your shop, get your QR code right away, and start taking organized print orders. Free to use.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link to="/register" className={`rounded-xl px-7 py-3 text-sm ${GRADIENT}`}>Register Your Shop</Link>
              <Link to="/login" className="rounded-xl border border-slate-700 bg-slate-900 px-7 py-3 text-sm font-semibold text-slate-200 hover:border-slate-500">Sign In to Dashboard</Link>
            </div>
          </div>
        </div>
      </section>

      {/* preload="none": the file is downloaded only when the popup is opened, which saves hosting bandwidth. */}
      <dialog ref={popup} onClose={rewind} onClick={(e) => e.target === e.currentTarget && close()} aria-label="Wupzi video"
        className="m-auto max-h-none max-w-none bg-transparent p-0 backdrop:bg-black/85">
        <div className="relative">
          <button type="button" onClick={close} aria-label="Close video"
            className="absolute top-2 right-2 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/70 text-lg text-white hover:bg-black">✕</button>
          <video ref={video} controls playsInline preload="none" poster="/wupzi-ad-poster.jpg" width={720} height={1280}
            className="block h-auto w-[min(92vw,50dvh)] rounded-2xl bg-black">
            <source src="/wupzi-ad.mp4" type="video/mp4" />
          </video>
        </div>
      </dialog>

      <footer className="border-t border-slate-800/80 py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-xs text-slate-500 sm:flex-row">
          <p className="text-white"><Wordmark className="h-7" /></p>
          <p>© {new Date().getFullYear()} Wupzi. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
