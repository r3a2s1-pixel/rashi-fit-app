"use client";

import { useEffect, useRef, useState } from "react";

export function timedTarget(target: string) {
  const match = target.match(/^(\d+)(?:[-–]\d+)?\s*(sec|min)\b/i);
  if (!match) return null;
  const seconds = Number(match[1]) * (match[2].toLowerCase() === "min" ? 60 : 1);
  const direction = /each way|fwd\/back/i.test(target);
  const twoParts = direction || /each side|each leg/i.test(target);
  return { seconds, twoParts, direction };
}

type Clock = { remaining: number; end: number | null };
export function GymTimer({ target, storageKey }: { target: string; storageKey: string }) {
  const config = timedTarget(target)!;
  const total = config.seconds * (config.twoParts ? 2 : 1);
  const [clock, setClock] = useState<Clock>({ remaining: total, end: null });
  const [now, setNow] = useState(0);
  const audio = useRef<AudioContext | null>(null);
  const previous = useRef(total);
  const remaining = clock.end === null ? clock.remaining : Math.max(0, Math.ceil((clock.end - now) / 1000));
  const running = clock.end !== null && remaining > 0;
  const secondPart = config.twoParts && remaining <= config.seconds;
  const phase = !remaining ? "Timer finished" : config.twoParts
    ? config.direction ? (secondPart ? "Reverse direction" : "First direction") : (secondPart ? "Switch sides · Side 2" : "Side 1")
    : "Hold timer";
  const display = config.twoParts && !secondPart ? remaining - config.seconds : remaining;

  function save(next: Clock) {
    setClock(next);
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Timer still works. */ }
  }

  useEffect(() => {
    const time = Date.now();
    setNow(time);
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      if (saved && Number.isFinite(saved.remaining) && saved.remaining >= 0 && saved.remaining <= total
        && (saved.end === null || Number.isFinite(saved.end))) {
        previous.current = saved.end === null ? saved.remaining : Math.max(0, Math.ceil((saved.end - time) / 1000));
        setClock(saved);
      }
    } catch { /* Start a fresh timer if its stored state is unavailable. */ }
    return () => { void audio.current?.close().catch(() => {}); audio.current = null; };
  }, [storageKey, total]);

  useEffect(() => {
    if (!running) return;
    const update = () => setNow(Date.now());
    const id = window.setInterval(update, 200);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", update); };
  }, [running]);

  useEffect(() => {
    const crossed = config.twoParts && previous.current > config.seconds && remaining <= config.seconds;
    if ((crossed || (!remaining && previous.current > 0)) && clock.end !== null) {
      navigator.vibrate?.(160);
      const ctx = audio.current;
      if (ctx?.state === "running") {
        const tone = ctx.createOscillator();
        const gain = ctx.createGain();
        tone.frequency.value = remaining ? 660 : 880;
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
        tone.connect(gain).connect(ctx.destination);
        tone.start(); tone.stop(ctx.currentTime + 0.3);
      }
    }
    previous.current = remaining;
  }, [remaining, config.seconds, config.twoParts, clock.end]);

  function toggle() {
    const time = Date.now();
    setNow(time);
    if (clock.end !== null && remaining > 0) {
      save({ end: null, remaining: Math.max(0, Math.ceil((clock.end - time) / 1000)) });
      return;
    }
    try {
      const Ctx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx && !audio.current) audio.current = new Ctx();
      void audio.current?.resume().catch(() => {});
    } catch { /* Visual cues remain available. */ }
    const duration = remaining || total;
    previous.current = duration;
    save({ end: time + duration * 1000, remaining: duration });
  }

  return <section className="rounded-2xl bg-slate-800 p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p role="status" className="text-sm font-medium text-orange-300">{phase}</p>
        <p className="text-3xl font-bold tabular-nums">{Math.floor(display / 60)}:{String(display % 60).padStart(2, "0")}</p>
      </div>
      <button type="button" onClick={toggle} className="min-h-11 rounded-xl bg-white px-4 font-semibold text-slate-950">
        {remaining === 0 ? "Restart timer" : clock.end !== null ? "Pause timer" : remaining < total ? "Resume timer" : "Start timer"}
      </button>
    </div>
  </section>;
}
