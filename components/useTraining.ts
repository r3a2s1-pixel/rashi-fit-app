"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { storage, storageFailed, storageWarning } from "./storage.ts";
import { discardSession, markExercise, newSession, readSessions, saveSession, type GymSession, type Mark } from "./gymSession";
import { readRuns, saveRun } from "./history";
import { ACTIVE_TIMER_KEY, makeRecord, readSession, startSession, changeRun, runSnapshot, type RunPlan, type IntervalRecord, type TimerSession } from "./intervalTimer";
import { createHold, countDone, dose, draftOf, favoriteTitle, findRoutine, firstMovePath, forMove, holdState, idAt, pauseRun, readHold, runState, type Hold, type Routine } from "./workout";
import { CHANGE_EVENT as soundChange, useSignals, useScreenLock } from "./useSignals";
import { useRunCoach } from "./useRunCoach";
import { activate, inactive, onDevice } from "./native";
import { finishHeart, monitor, syncHeart } from "./heartNative";
import { rememberPlan } from "./programmes";
import { prefKey, coachKey, alertKey } from "./backupSettings.ts";

const holdKey = "rashi-fit:holds:1";
const initialPrefs = {
  favorites: [] as string[],
  auto: false
};
type Prefs = typeof initialPrefs;
type Holds = Record<string, Hold>;
// An imported draft may share an exercise with a different, paused session.
const slot = (sessionId: string, id: string) => sessionId + ":" + id;
const time = () => Date.now();

function loadJSON(key: string) {
  try {
    return JSON.parse(storage().getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function loadPrefs(): Prefs {
  const value = loadJSON(prefKey);
  const valid = (v: unknown): v is string => typeof v === "string" && !!favoriteTitle(v);
  return {
    auto: value?.auto === true,
    favorites: Array.isArray(value?.favorites) ? value.favorites.filter(valid) : []
  };
}

function loadHolds(records: GymSession[]) {
  const holds: Holds = {};
  const raw = loadJSON(holdKey);
  for (const s of records) {
    if (s.finished) continue;
    for (const ex of findRoutine(s).list) {
      const id = ex.id;
      const key = slot(s.id, id);
      const hold = readHold(raw?.[key] ?? raw?.[id], s, id);
      if (hold) {
        holds[key] = hold;
        continue;
      }
      // Migrate the old, per-tab clocks only when their original session is live.
      if (!dose(id).seconds || s.marks[id] || s.current !== id) continue;
      try {
        const oldKey = "rashi-fit:hold:" + key;
        const old = JSON.parse(sessionStorage.getItem(oldKey) ?? "null");
        if (!old) continue;
        const legacy = readHold({
          id,
          sessionId: s.id,
          seconds: dose(id).seconds,
          left: old.remaining * 1000,
          end: old.end
        }, s, id);
        if (legacy) holds[key] = legacy;
      } catch {/* A single invalid legacy record cannot stop the load. */ }
    }
  }
  return holds;
}

function currentPath() {
  const hash = location.hash.slice(1);
  if (hash === "resume-gym") {
    const s = readSessions().find(x => !x.finished);
    return s ? firstMovePath(findRoutine(s), s) : "gym";
  }
  return hash || "today";
}

function scrollToContent() {
  const backup = location.hash === "#settings/history" && document.getElementById("history-backup");
  if (backup) {
    backup.scrollIntoView({ block: "start" });
    backup.focus({ preventScroll: true });
    return;
  }
  const top = Number(history.state?.rfScroll ?? 0);
  window.scrollTo(0, top);
  document.querySelector<HTMLElement>("main h1")?.focus({
    preventScroll: true
  });
}
export type Training = ReturnType<typeof useTraining>;

export function useTraining() {
  const lastStep = useRef(-Infinity);
  const [path, setPath] = useState("");
  const [now, setNow] = useState(0);
  const [records, setRecords] = useState<GymSession[]>([]);
  const [runs, setRuns] = useState<IntervalRecord[]>([]);
  const [run, setRun] = useState<TimerSession | null>(null);
  const [holds, setHolds] = useState<Holds>({});
  const [prefs, setPrefs] = useState(initialPrefs);
  const [emptyResult, setEmptyResult] = useState<GymSession | null>(null);
  const [last, setLast] = useState<{
    prior: GymSession;
    after: GymSession;
    hold?: Hold;
  } | null>(null);
  const [toast, setToast] = useState("");
  const [temporary, setTemporary] = useState(storageFailed);
  const live = Object.values(holds).find(h => h.end !== null && h.end > now);
  const running = !!run && runState(run, now).playing;
  const signals = useSignals(!!live);
  const runScreen = useScreenLock(running);
  const coach = useRunCoach(run, now);
  const lastRunStep = useRef(-Infinity);
  const drafts = records.filter(s => !s.finished);

  // The native deadline remains authoritative while WebKit is suspended.
  // Only restore and timer edits change the active-time anchor.
  useEffect(() => {
    if (run) syncHeart(run, time(), setToast);
  }, [run]);
  useEffect(() => {
    if (onDevice && path && !run && path.split("/")[0] !== "intervals") {
      void monitor.disconnect().catch(() => {});
    }
  }, [path, run]);

  function refresh() {
    setRecords(readSessions());
    setRuns(readRuns());
  }
  function afterRestore() {
    refresh();
    setPrefs(loadPrefs());
    window.dispatchEvent(new Event(soundChange));
    window.dispatchEvent(new Event(coachKey));
  }
  useEffect(() => {
    function hydrate() {
      if (storageFailed()) setTemporary(true);
      const sessions = readSessions();
      setRecords(sessions);
      setRuns(readRuns());
      setNow(time());
      setHolds(loadHolds(sessions));
      setPrefs(loadPrefs());
      try {
        setRun(readSession(storage().getItem(ACTIVE_TIMER_KEY)));
      } catch {
        setTemporary(true);
      }
      setLast(null);
    }
    function route() {
      setToast("");
      setPath(currentPath());
      setNow(time());
    }
    function sync(e: StorageEvent) {
      if (!e.key || e.key.startsWith("rashi-fit:") && e.key !== alertKey) hydrate();
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) {
        hydrate();
        route();
      }
    }
    const id = requestAnimationFrame(() => {
      hydrate();
      route();
    });
    function reportWarning() { setTemporary(true); }
    window.addEventListener(storageWarning, reportWarning);
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", restore);
    window.addEventListener("hashchange", route);
    window.addEventListener("popstate", route);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener(storageWarning, reportWarning);
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("hashchange", route);
      window.removeEventListener("popstate", route);
    };
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(scrollToContent);
    return () => cancelAnimationFrame(frame);
  }, [path]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  function go(to: string, replace = false) {
    if (to === path) return;
    setToast("");
    const target = to === "today" ? "#" : "#" + to;
    if (replace) {
      history.replaceState({ ...history.state, rfScroll: 0 }, "", target);
    } else {
      history.replaceState({ ...history.state, rfScroll: window.scrollY }, "");
      history.pushState({ ...history.state, rfParent: path, rfScroll: 0 }, "", target);
    }
    setPath(to);
    setNow(time());
  }

  function back(fallback = "today") {
    if (history.state?.rfParent) history.back();
    else go(fallback, true);
  }

  function put(key: string, value: unknown) {
    try {
      if (value === null) storage().removeItem(key); else storage().setItem(key, JSON.stringify(value));
    } catch {
      setTemporary(true);
    }
  }

  function changePrefs(next: Prefs) {
    setPrefs(next);
    put(prefKey, next);
  }

  function favorite(key: string) {
    const exists = prefs.favorites.includes(key);
    changePrefs({
      ...prefs,
      favorites: exists ? prefs.favorites.filter(x => x !== key) : [key, ...prefs.favorites]
    });
    setToast(exists ? "Removed from favorites" : "Added to favorites");
  }

  function storeRun(next: TimerSession | null) {
    setRun(next);
    put(ACTIVE_TIMER_KEY, next);
  }

  function storeHolds(next: Holds) {
    setHolds(next);
    put(holdKey, next);
    for (const h of Object.values(holds)) {
      try {
        sessionStorage.removeItem("rashi-fit:hold:" + h.sessionId + ":" + h.id);
      } catch {/* optional */ }
    }
  }

  function save(s: GymSession) {
    if (!saveSession(s)) setTemporary(true);
    refresh();
  }

  function discard(s: GymSession) {
    if (!discardSession(s)) {
      setToast("Could not remove this session from storage.");
      refresh();
      return;
    }
    storeHolds(Object.fromEntries(Object.entries(holds).filter(([, h]) => h.sessionId !== s.id)));
    setLast(null);
    refresh();
    if (history.state?.rfParent === "today") back();
    else go("today", true);
  }

  function holdFor(s: GymSession | undefined, id: string) {
    return s ? holds[slot(s.id, id)] : undefined;
  }

  function resumeDraft(s: GymSession) {
    const r = findRoutine(s);
    const previous = draftOf(records, r);
    // draftOf uses most recently updated order. Honor the actual row tapped
    // even for two copies of the same routine merged from different backups.
    if (previous && previous.id !== s.id) {
      if (live && live.sessionId === previous.id) pauseHold(live);
      setLast(null);
      save({ ...s, updated: Math.max(time(), previous.updated + 1) });
    }
    go(firstMovePath(r, s));
  }

  function openMove(id: string, replace = false) {
    const r = forMove(id);
    if (!r) return;
    const s = draftOf(records, r);
    if (s && s.current !== id) {
      if (live?.sessionId === s.id && live.id !== id) pauseHold(live);
      save({
        ...s,
        current: id,
        updated: time()
      });
    }
    go("move/" + id, replace);
  }

  function quick(key: string) {
    if (key.startsWith("move/")) {
      openMove(key.slice(5));
      return;
    }
    go(key);
  }

  function startRoutine(r: Routine, replace = false) {
    const session = draftOf(records, r);
    openMove(firstMovePath(r, session).slice(5), replace);
  }

  function resetHold(hold: Hold) {
    const next = {
      ...holds
    };
    delete next[slot(hold.sessionId, hold.id)];
    storeHolds(next);
  }

  function pauseHold(h: Hold) {
    const stamp = time();
    storeHolds({
      ...holds,
      [slot(h.sessionId, h.id)]: {
        ...h,
        end: null,
        left: holdState(h, stamp).ms
      }
    });
    setNow(stamp);
  }

  function beginHold(r: Routine, id: string, seconds: number, restart = false) {
    const stamp = time();
    const s = draftOf(records, r) ?? newSession(r.day, r.block);
    if (last?.after.finished || (last && last.after.id !== s.id)) setLast(null);
    const key = slot(s.id, id);
    const h = holds[key];
    const next = {
      ...holds
    };
    if (live && (live.id !== id || live.sessionId !== s.id)) {
      next[slot(live.sessionId, live.id)] = {
        ...live,
        end: null,
        left: holdState(live, stamp).ms
      };
      setToast("Previous timer paused");
    }
    if (run && running) {
      coach.silence();
      storeRun(pauseRun(run, stamp));
      setToast("Running intervals paused");
    }
    const duration = h && holdState(h, stamp).ms;
    next[key] = h && duration && !restart ? {
      ...h,
      end: stamp + duration,
      left: duration
    } : createHold(id, s.id, seconds, stamp);
    save({
      ...s,
      updated: stamp,
      current: id
    });
    storeHolds(next);
    setNow(stamp);
    signals.unlock();
    signals.signal("start");
  }

  function mark(r: Routine, id: string, status: Mark) {
    // Two thumb taps can land on the same action after automatic navigation.
    const pressed = performance.now();
    if (pressed - lastStep.current < 310) return;
    lastStep.current = pressed;
    const s = draftOf(records, r) ?? newSession(r.day, r.block);
    const prior = {
      ...s,
      current: id
    };
    const after = markExercise(prior, r.list, id, status);
    const next = {
      ...holds
    };
    const key = slot(s.id, id);
    const h = next[key];
    setLast({
      prior,
      after,
      hold: h ? {
        ...h,
        end: null,
        left: holdState(h, time()).ms
      } : undefined
    });
    delete next[key];
    storeHolds(next);
    if (after.finished && !countDone(after)) {
      // Skipping every exercise is not a completed workout.
      if (draftOf(records, r)) discardSession(s);
      setEmptyResult(after);
      refresh();
    } else {
      setEmptyResult(null);
      save(after);
    }
    go(after.current ? "move/" + after.current : "summary/" + after.id, true);
  }

  function undo() {
    if (!last) return;
    const {
      prior,
      after,
      hold
    } = last;
    const stored = readSessions();
    const other = draftOf(stored, findRoutine(prior));
    if (other && other.id !== prior.id) {
      setLast(null);
      setToast("Another workout is already in progress.");
      return;
    }
    const check = emptyResult?.id === after.id ? emptyResult : stored.find(x => x.id === after.id);
    if (!check || check.finished !== after.finished || JSON.stringify(check.marks) !== JSON.stringify(after.marks)) {
      setLast(null);
      setToast("This workout has changed.");
      return;
    }
    const next = {
      ...holds
    };
    if (live?.sessionId === prior.id) next[slot(live.sessionId, live.id)] = {
      ...live,
      end: null,
      left: holdState(live, time()).ms
    };
    if (hold) next[slot(hold.sessionId, hold.id)] = hold;
    lastStep.current = -Infinity;
    setEmptyResult(null);
    storeHolds(next);
    save({
      ...prior,
      updated: time()
    });
    setLast(null);
    go("move/" + prior.current, true);
  }

  function revisit(s: GymSession, id: string) {
    if (draftOf(records, findRoutine(s))) {
      setToast("Finish or discard the current routine first.");
      return;
    }
    // A finished record is immutable. Revisiting opens the exercise in a new
    // routine, which remains a preview until a timer or mark is recorded.
    setLast(null);
    openMove(id);
  }

  function startRun(plan: RunPlan) {
    if (run) return;
    if (live) {
      pauseHold(live);
      setToast("Exercise timer paused");
    }
    const stamp = time();
    coach.unlock();
    lastRunStep.current = -Infinity;
    rememberPlan(plan);
    storeRun(startSession(plan, idAt(stamp), stamp));
    setNow(stamp);
    window.scrollTo(0, 0);
  }

  function controlRun(action: Parameters<typeof changeRun>[1]) {
    if (!run) return;
    const stamp = time();
    if (action === "skip" || action === "restart") {
      const pressed = performance.now();
      if (pressed - lastRunStep.current < 380) return;
      lastRunStep.current = pressed;
      coach.silence();
    }
    if (action === "resume") {
      if (live) {
        pauseHold(live);
        setToast("Exercise timer paused");
      }
      coach.unlock();
    }
    if (action === "pause") coach.silence();
    storeRun(changeRun(run, action, stamp));
    setNow(stamp);
  }

  function endRun(keep: boolean, repeat = false) {
    if (!run) return;
    const stamp = time();
    coach.silence();
    if (keep) {
      const final = runSnapshot(run, stamp).done ? run : changeRun(run, "end", stamp);
      if (!runSnapshot(final, stamp).elapsedMs) return;
      if (!saveRun(makeRecord(final, final.deadline ?? stamp))) setTemporary(true);
      refresh();
      go((repeat ? "intervals/r-" : "run/") + final.id, true);
    } else {
      go("intervals", true);
      setToast("Session discarded");
    }
    finishHeart(run.id, keep, setToast);
    storeRun(null);
    window.scrollTo(0, 0);
  }
  // No clock ticks are saved. An absolute deadline survives a suspended tab.
  // A late tick can display completion but must never silently record a workout.
  const tick = useEffectEvent((returned: boolean) => {
    const stamp = time();
    setNow(stamp);
    const foreground = !returned && !inactive() && stamp - now < 1800;
    if (live) {
      const before = holdState(live, now),
        after = holdState(live, stamp);
      if (!after.ms) {
        if (foreground) {
          signals.signal("finish");
          if (prefs.auto && path === "move/" + live.id && !document.querySelector("dialog[open]")) mark(forMove(live.id)!, live.id, "completed");
        }
      } else if (foreground && after.second !== before.second) signals.signal("phase");
    }
  });
  const active = !!live || running;
  useEffect(() => {
    const id = window.setInterval(() => tick(false), active ? 200 : 30000);
    const onChange = () => tick(true);
    document.addEventListener("visibilitychange", onChange);
    window.addEventListener("pageshow", onChange);
    window.addEventListener("focus", onChange);
    window.addEventListener(activate, onChange);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onChange);
      window.removeEventListener("pageshow", onChange);
      window.removeEventListener("focus", onChange);
      window.removeEventListener(activate, onChange);
    };
  }, [active]);
  return {
    path,
    now,
    go,
    back,
    emptyResult,
    records,
    drafts,
    runs,
    run,
    holdFor,
    resumeDraft,
    live,
    running,
    signals,
    prefs,
    changePrefs,
    favorite,
    quick,
    afterRestore,
    discard,
    startRoutine,
    openMove,
    beginHold,
    pauseHold,
    resetHold,
    mark,
    undo,
    last,
    revisit,
    startRun,
    controlRun,
    coach,
    runScreen,
    notify: setToast,
    endRun,
    toast,
    temporary
  };
}
