"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Pause, Play, Timer } from "lucide-react";
import NoSleep from "nosleep.js";
import { ACTIVE_TIMER_KEY, HISTORY_PREFIX, formatClock, makePhases, makeRecord, phaseAt, readSession, remainingMs, type IntervalRecord, type TimerSession } from "./intervalTimer";

const ALERT_KEY = "rashi-fit:interval-alerts";
const card = "rounded-3xl border border-white/10 bg-[#151a20] p-5";
const primary = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-orange-400 px-4 py-3 font-bold text-[#1a1410] hover:bg-orange-300";
const secondary = "inline-flex min-h-12 items-center justify-center rounded-2xl border border-white/20 px-4 py-3 font-semibold text-slate-200";
const accents = { warm: "text-amber-300", run: "text-orange-300", recovery: "text-cyan-300", cool: "text-violet-300" };

function loadHistory(): IntervalRecord[] {
  const results: IntervalRecord[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(HISTORY_PREFIX)) continue;
    try {
      const entry = JSON.parse(localStorage.getItem(key) || "null");
      if (entry && typeof entry.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && Number.isFinite(entry.completedAt) && Number.isFinite(entry.durationSeconds)) results.push(entry);
    } catch { /* Ignore individual entries that cannot be read. */ }
  }
  return results.sort((a, b) => b.completedAt - a.completedAt);
}

function historyWeek(now: number, offset: number) {
  const monday = new Date(now);
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7 + offset * 7);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const dateKey = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  return { monday, sunday, first: dateKey(monday), last: dateKey(sunday) };
}

export default function Vo2MaxFlow() {
  const [minutes, setMinutes] = useState("15");
  const [session, setSession] = useState<TimerSession | null>(null);
  const [complete, setComplete] = useState<IntervalRecord | null>(null);
  const [history, setHistory] = useState<IntervalRecord[]>([]);
  const [weekOffset, setWeekOffset] = useState(0);
  const [now, setNow] = useState(0);
  const [ready, setReady] = useState(false);
  const [alerts, setAlerts] = useState(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [notice, setNotice] = useState("");
  const [inputError, setInputError] = useState("");
  const audio = useRef<AudioContext | null>(null);
  const previousPhase = useRef<number | null>(null);
  const finishedId = useRef<string | null>(null);
  const durationInput = useRef<HTMLInputElement>(null);
  const phases = useMemo(() => {
    const length = session?.minutes ?? Number(minutes);
    return Number.isInteger(length) && length >= 1 && length <= 240 ? makePhases(length) : [];
  }, [session?.minutes, minutes]);
  const secondsLeft = session ? Math.ceil(remainingMs(session, now) / 1000) : 0;
  const position = session ? phaseAt(phases, session.minutes * 60 - secondsLeft) : null;
  const phaseIndex = position?.index ?? null;
  const phase = position ? phases[position.index] : null;
  const next = position ? phases[position.index + 1] : null;
  const running = !!session && session.deadline !== null;
  const rounds = phases.filter(item => item.kind === "run").length;
  const week = useMemo(() => historyWeek(now, weekOffset), [now, weekOffset]);
  const weekSessions = !session ? history.filter(entry => entry.date >= week.first && entry.date <= week.last) : [];

  const signal = useCallback(() => {
    if (!alerts) return;
    navigator.vibrate?.(150);
    const context = audio.current;
    if (!context || context.state !== "running") return;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.frequency.value = 740;
    volume.gain.setValueAtTime(0.07, context.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.16);
    tone.connect(volume);
    volume.connect(context.destination);
    tone.onended = () => { tone.disconnect(); volume.disconnect(); };
    tone.start();
    tone.stop(context.currentTime + 0.17);
  }, [alerts]);

  // Mobile audio must be unlocked by a tap. The same context serves all cues.
  function unlockAudio() {
    try {
      const ctor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (ctor) {
        audio.current ??= new ctor();
        void audio.current.resume().catch(() => {});
      }
    } catch { /* Haptic or visual phase cues remain available. */ }
  }
  useEffect(() => () => { void audio.current?.close().catch(() => {}); audio.current = null; }, []);

  const finish = useCallback((current: TimerSession) => {
    if (finishedId.current === current.id || current.deadline === null) return;
    finishedId.current = current.id;
    const entry = makeRecord(current, current.deadline);
    try {
      // One key per session makes replaying the completion after a reload idempotent.
      localStorage.setItem(HISTORY_PREFIX + entry.id, JSON.stringify(entry));
      if (readSession(localStorage.getItem(ACTIVE_TIMER_KEY))?.id === current.id) localStorage.removeItem(ACTIVE_TIMER_KEY);
      setHistory(loadHistory());
      setWeekOffset(0);
    } catch { setNotice("Your session is complete. This browser could not save it to history."); }
    setSession(null);
    setConfirmEnd(false);
    setComplete(entry);
    signal();
  }, [signal]);

  useEffect(() => {
    const restore = () => {
      try {
        const stored = readSession(localStorage.getItem(ACTIVE_TIMER_KEY));
        setSession(stored);
        if (stored) setComplete(null);
        setNow(Date.now());
        setAlerts(localStorage.getItem(ALERT_KEY) !== "off");
        setHistory(loadHistory());
      } catch { setNotice("This browser cannot save your timer or history."); }
      setReady(true);
    };
    const frame = requestAnimationFrame(restore);
    const syncTabs = (event: StorageEvent) => {
      if (event.key === ACTIVE_TIMER_KEY || event.key === ALERT_KEY || event.key === null || event.key?.startsWith(HISTORY_PREFIX)) restore();
    };
    window.addEventListener("storage", syncTabs);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("storage", syncTabs); };
  }, []);

  useEffect(() => {
    if (!session || session.deadline === null) return;
    const update = () => {
      const clock = Date.now();
      setNow(clock);
      if (remainingMs(session, clock) === 0) finish(session);
    };
    const frame = requestAnimationFrame(update);
    const interval = window.setInterval(update, 250);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
    };
  }, [session, finish]);

  useEffect(() => {
    if (running && phaseIndex !== null && previousPhase.current !== null && previousPhase.current !== phaseIndex && secondsLeft > 0) signal();
    previousPhase.current = phaseIndex;
  }, [running, phaseIndex, secondsLeft, signal]);

  useEffect(() => {
    if (!running) return;
    let disposed = false;
    let lock: WakeLockSentinel | undefined;
    let fallback: NoSleep | undefined;
    async function keepAwake() {
      if (document.hidden || disposed) return;
      try {
        if (navigator.wakeLock) {
          if (lock && !lock.released) return;
          const acquired = await navigator.wakeLock.request("screen");
          if (disposed) await acquired.release();
          else lock = acquired;
        } else {
          fallback ??= new NoSleep();
          await fallback.enable();
          if (disposed) fallback.disable();
        }
      } catch { /* Timings are calculated from the deadline even if the screen locks. */ }
    }
    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release().catch(() => {});
      fallback?.disable();
    };
  }, [running]);

  function storeSession(value: TimerSession | null) {
    setSession(value);
    try {
      if (value) localStorage.setItem(ACTIVE_TIMER_KEY, JSON.stringify(value));
      else localStorage.removeItem(ACTIVE_TIMER_KEY);
    } catch { setNotice("Storage is unavailable. Keep this page open to retain the timer."); }
  }
  function start() {
    if (!phases.length) {
      setInputError("Enter a whole number from 1 to 240.");
      durationInput.current?.focus();
      return;
    }
    const clock = Date.now();
    const length = Number(minutes);
    previousPhase.current = 0;
    setNow(clock);
    setComplete(null);
    setInputError("");
    if (alerts) unlockAudio();
    const id = globalThis.crypto?.randomUUID?.() ?? `${clock}-${Math.random().toString(36).slice(2)}`;
    storeSession({ id, minutes: length, remainingMs: length * 60000, deadline: clock + length * 60000 });
  }
  function togglePause() {
    if (!session) return;
    const clock = Date.now();
    const remaining = remainingMs(session, clock);
    if (remaining === 0) { finish(session); return; }
    if (!running && alerts) unlockAudio();
    setNow(clock);
    storeSession({ ...session, remainingMs: remaining, deadline: running ? null : clock + remaining });
  }
  function toggleAlerts() {
    if (!alerts) unlockAudio();
    setAlerts(!alerts);
    try { localStorage.setItem(ALERT_KEY, alerts ? "off" : "on"); }
    catch { setNotice("The alert preference applies to this visit."); }
  }

  return <section className="mx-auto w-full max-w-lg space-y-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-white">
    {notice && <p role="status" className="rounded-xl border border-amber-300/30 p-3 text-sm text-amber-200">{notice}</p>}
    {complete ? <>
      <div className={card}>
        <Check className="mb-5 text-orange-300" size={32} aria-hidden="true"/>
        <h2 className="text-3xl font-bold tracking-tight">Intervals complete</h2>
        <p className="mt-3 text-slate-300">{complete.durationSeconds / 60} minutes · {complete.rounds} {complete.rounds === 1 ? "round" : "rounds"}</p>
        <button type="button" className={primary + " mt-7"} onClick={() => setComplete(null)}>Back to intervals <ChevronRight size={18}/></button>
      </div>
    </> : session && phase && position ? <>
      <div className={card}>
        <div className="flex items-center justify-between gap-2 text-sm text-slate-300">
          <span>{session.minutes}-minute intervals</span><span>{running ? "In progress" : "Paused"}</span>
        </div>
        <div className="my-7">
          <h2 aria-live="polite" className={"text-3xl font-bold tracking-tight " + accents[phase.kind]}>{phase.name}</h2>
          <p className="mt-1 text-sm text-slate-300">Guide pace · {phase.pace}</p>
          <p role="timer" aria-label="Time remaining in this phase" className="mt-3 font-mono text-[clamp(3.2rem,17vw,5rem)] font-bold leading-none tracking-tighter tabular-nums">{formatClock(position.secondsLeft)}</p>
        </div>
        <progress aria-label="Total workout progress" className="block h-2 w-full accent-orange-400" max={session.minutes * 60} value={session.minutes * 60 - secondsLeft}/>
        <div className="mt-2 flex flex-wrap justify-between gap-1 text-sm text-slate-300"><span>Phase {position.index + 1} of {phases.length}</span><span>{formatClock(secondsLeft)} total left</span></div>
      </div>
      <div className={card + " flex items-center justify-between gap-3"}>
        <div><p className="text-sm text-slate-400">Up next</p><p className="font-bold">{next?.name ?? "Session complete"}</p></div>
        {next && <span className="font-mono text-xl">{formatClock(next.seconds)}</span>}
      </div>
      {confirmEnd ? <div className={card} role="group" aria-label="End session confirmation">
        <p className="font-semibold">End this unfinished session?</p>
        <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" className={secondary} onClick={() => setConfirmEnd(false)}>Keep session</button><button type="button" className={primary} onClick={() => { setConfirmEnd(false); storeSession(null); }}>End session</button></div>
      </div> : <div className="grid grid-cols-[2fr_1fr] gap-2">
        <button type="button" className={primary} onClick={togglePause}>{running ? <Pause size={18}/> : <Play size={18}/>} {running ? "Pause" : "Resume"}</button>
        <button type="button" className={secondary} onClick={() => setConfirmEnd(true)}>End</button>
      </div>}
    </> : <>
      <div className={card}>
        <Timer className="mb-3 text-orange-300" aria-hidden="true"/>
        <h2 className="text-3xl font-bold tracking-tight">Interval training</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">Alternate running and recovery. Your time includes the warm-up and cool-down.</p>
        <form onSubmit={event => { event.preventDefault(); start(); }} noValidate className="mt-5 space-y-4">
          <div className="grid grid-cols-3 gap-2" aria-label="Duration presets" role="group">
            {[10, 15, 20].map(value => <button type="button" key={value} aria-pressed={Number(minutes) === value} className={secondary + (Number(minutes) === value ? " border-orange-300 bg-orange-400/15" : "")} onClick={() => { setMinutes(String(value)); setInputError(""); }}>{value} min</button>)}
          </div>
          <div className="flex items-center justify-between gap-3"><label htmlFor="interval-minutes" className="text-sm text-slate-300">Duration in minutes</label>
            <input ref={durationInput} id="interval-minutes" type="number" inputMode="numeric" min="1" max="240" step="1" value={minutes} onChange={event => { setMinutes(event.target.value); setInputError(""); }} aria-invalid={!!inputError} aria-describedby={inputError ? "interval-error" : undefined} className="min-h-12 w-24 rounded-xl border border-white/20 bg-slate-950 px-3 text-center font-mono text-white"/>
          </div>
          {inputError && <p role="alert" id="interval-error" className="text-sm text-orange-200">{inputError}</p>}
          {phases.length > 0 && <details className="text-sm"><summary className="cursor-pointer py-2 font-semibold text-slate-300">Session plan · {rounds} {rounds === 1 ? "round" : "rounds"}</summary>
            <ol className="mt-1 divide-y divide-white/10">{phases.map(item => <li key={item.name} className="flex justify-between py-2"><span>{item.name}</span><span className="font-mono">{formatClock(item.seconds)}</span></li>)}</ol>
          </details>}
          <button type="submit" disabled={!ready} className={primary + " disabled:opacity-60"}><Play size={17}/> Start intervals</button>
        </form>
      </div>
    </>}
    {!complete && <button type="button" aria-pressed={alerts} onClick={toggleAlerts} className={card + " flex min-h-12 w-full items-center justify-between gap-3 text-left"}><span>Sound and vibration</span><span className={alerts ? "font-bold text-orange-300" : "text-slate-400"}>{alerts ? "On" : "Off"}</span></button>}
    {!session && ready && <section aria-label="Interval history" className={card}>
      <h3 className="text-lg font-bold">Weekly interval history</h3>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" aria-label="Previous week" disabled={!history.some(entry => entry.date < week.first)} className={secondary + " disabled:opacity-40"} onClick={() => setWeekOffset(value => value - 1)}>‹</button>
        <p aria-live="polite" className="text-center text-sm font-semibold">
          {week.monday.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – {week.sunday.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
        </p>
        <button type="button" aria-label="Next week" disabled={weekOffset === 0} className={secondary + " disabled:opacity-40"} onClick={() => setWeekOffset(value => Math.min(0, value + 1))}>›</button>
      </div>
      {weekSessions.length === 0 ? <p className="mt-4 text-sm text-slate-400">No intervals completed this week.</p> :
        <ul className="mt-2 divide-y divide-white/10">{weekSessions.map(entry => <li key={entry.id} className="flex justify-between gap-3 py-2 text-sm text-slate-300">
          <span>{new Date(entry.date + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
          <span>{entry.durationSeconds / 60} min</span>
        </li>)}</ul>}
    </section>}
  </section>;
}
