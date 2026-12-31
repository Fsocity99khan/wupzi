import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "./api";
import { t } from "./i18n";

type NewOrder = { id: string; orderNumber: string; customerName: string; submittedAt: string };

const KEY = "wupzi-sound";
const EVERY_MS = 15_000;
const savedOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
const save = (on: boolean) => { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private mode */ } };

let audio: AudioContext | undefined;
const getAudio = () => { try { return (audio ??= new AudioContext()); } catch { return undefined; } };

/** Three loud ding-dongs, made in the browser so there is no sound file to download. */
function ring() {
  const ctx = getAudio();
  if (ctx?.state !== "running") return;
  for (let i = 0; i < 3; i++) [880, 1320].forEach((hz, j) => {
    const at = ctx.currentTime + i * 0.7 + j * 0.18;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.5, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.4);
  });
}

let asked = false;
function askToNotify() {
  if (asked || !("Notification" in window) || Notification.permission !== "default") return;
  asked = true;
  try { Notification.requestPermission()?.catch(() => {}); } catch { /* very old browsers */ }
}

function notify(o: NewOrder) {
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const n = new Notification(t("New order"), { body: `${o.orderNumber} · ${o.customerName}`, tag: o.id, silent: true });
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* Android Chrome does not allow this; the sound and banner still work */ }
}

/** Watches for new orders while any dashboard page is open. */
export function useOrderAlerts(enabled: boolean) {
  const { pathname } = useLocation();
  const [on, setOn] = useState(savedOn);
  const [ready, setReady] = useState(false); // false until the browser lets this page play sound
  const [waiting, setWaiting] = useState(0);
  const [order, setOrder] = useState<NewOrder | null>(null);
  const seen = useRef<string | null>(null);  // submit time of the newest order already known
  const onRef = useRef(on);
  onRef.current = on;

  useEffect(() => {
    if (!enabled) return;
    const ctx = getAudio();
    const sync = () => setReady(ctx?.state === "running");
    // Browsers allow sound only after a click or key press on the page.
    const unlock = (e: Event) => {
      if (!onRef.current || (e.target as Element).closest?.("[data-sound-toggle]")) return;
      ctx?.resume().then(sync, () => {});
      askToNotify();
    };
    ctx?.addEventListener("statechange", sync);
    window.addEventListener("click", unlock, true);
    window.addEventListener("keydown", unlock, true);
    sync();
    return () => {
      ctx?.removeEventListener("statechange", sync);
      window.removeEventListener("click", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const check = async () => {
      const r = await api("/alerts").catch(() => null);
      if (!r || stopped) return;
      setWaiting(r.waiting);
      if (!r.waiting) setOrder(null);
      const at: string = r.latest?.submittedAt ?? "";
      if (seen.current !== null && at > seen.current) {
        setOrder(r.latest);
        if (onRef.current) ring();
        notify(r.latest);
      }
      if (seen.current === null || at > seen.current) seen.current = at;
    };
    check();
    const timer = setInterval(check, EVERY_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [enabled, pathname]); // also checks right away on page change, e.g. after opening an order

  useEffect(() => {
    document.title = waiting ? `(${waiting}) Wupzi` : "Wupzi";
    return () => { document.title = "Wupzi"; };
  }, [waiting]);

  useEffect(() => {
    if (order && pathname.endsWith(order.id)) setOrder(null);
  }, [order, pathname]);

  const sound: "on" | "off" | "blocked" = !on ? "off" : ready ? "on" : "blocked";
  const toggle = () => {
    const next = sound !== "on";
    save(next);
    setOn(next);
    if (!next) return;
    askToNotify();
    const ctx = getAudio();
    ctx?.resume().then(() => { setReady(ctx.state === "running"); ring(); }, () => {}); // test chime
  };

  return { sound, toggle, waiting, order, dismiss: () => setOrder(null) };
}
