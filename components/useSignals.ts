"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { storage } from "./storage.ts";
import { alertKey as ALERT_KEY } from "./backupSettings.ts";
import { activate, deactivate, inactive, keepAwake, onDevice } from "./native";

export const CHANGE_EVENT = "rashi-fit:sound-change";
let temporary: boolean | undefined;

function readPreference() {
  if (temporary !== undefined) return temporary;
  try { return storage().getItem(ALERT_KEY) !== "off"; }
  catch { return true; }
}

function savePreference(enabled: boolean) {
  try {
    storage().setItem(ALERT_KEY, enabled ? "on" : "off");
    temporary = undefined;
  } catch {
    // A private tab or full browser storage can still mute this visit.
    temporary = enabled;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(CHANGE_EVENT, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(CHANGE_EVENT, update);
  };
}

function audioConstructor() {
  return window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
}

// Rising tones mean run or switch sides. A falling pair means slow down.
const notes = { start: [660], phase: [660, 988], recovery: [988, 660], finish: [660, 831, 988] };
type Cue = keyof typeof notes;
type Screen = "awake" | "idle" | "unavailable" | "requesting";

// Schedule on the audio clock so a slow UI frame cannot change the rhythm.
function chime(context: AudioContext, cue: Cue) {
  const now = context.currentTime;
  const voices = notes[cue].map((frequency, index) => {
    const start = now + index * 0.16;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.12, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
    tone.connect(gain).connect(context.destination);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    tone.start(start);
    tone.stop(start + 0.33);
    return tone;
  });
  // An interrupted audio clock can otherwise resume mid-chime after a call.
  return () => voices.forEach(tone => tone.disconnect());
}

export function useScreenLock(awake: boolean): Screen {
  const [state, setState] = useState<Screen>("requesting");
  useEffect(() => {
    if (!awake) return;
    let disposed = false;
    let pending = false;
    let lock: WakeLockSentinel | undefined;
    let generation = 0;
    function release() {
      generation++;
      if (onDevice) void keepAwake(false).catch(() => {});
      pending = false;
      const previous = lock;
      lock = undefined;
      void previous?.release().catch(() => {});
      setState(disposed ? "requesting" : "idle");
    }
    async function acquire() {
      if (disposed || inactive() || pending || (lock && !lock.released)) return;
      const request = ++generation;
      pending = true;
      setState("requesting");
      try {
        if (onDevice) {
          await keepAwake(true);
          if (request === generation) setState("awake");
          return;
        }
        if (!navigator.wakeLock) {
          setState("unavailable");
          return;
        }
        const result = await navigator.wakeLock.request("screen");
        // A pause or pagehide may have happened while WebKit asked the OS.
        if (request !== generation || document.hidden) {
          await result.release();
          return;
        }
        lock = result;
        setState(result.released ? "unavailable" : "awake");
        result.addEventListener("release", () => {
          if (lock === result) setState("unavailable");
        }, { once: true });
      } catch {
        if (request === generation) setState("unavailable");
      } finally {
        if (request === generation) pending = false;
      }
    }
    function visibility() {
      if (inactive()) release();
      else void acquire();
    }
    queueMicrotask(acquire);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pageshow", acquire);
    window.addEventListener("focus", acquire);
    window.addEventListener("pagehide", release);
    window.addEventListener(activate, acquire);
    window.addEventListener(deactivate, release);
    return () => {
      disposed = true;
      release();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pageshow", acquire);
      window.removeEventListener("focus", acquire);
      window.removeEventListener("pagehide", release);
      window.removeEventListener(activate, acquire);
      window.removeEventListener(deactivate, release);
    };
  }, [awake]);
  return awake ? state : "idle";
}

/** Mount once above both workout flows. Call unlock directly in Start and Resume taps. */
export function useSignals(awake: boolean) {
  const screen = useScreenLock(awake);
  const preference = useSyncExternalStore(subscribe, readPreference, () => null);
  const supported = preference !== null && !!audioConstructor();
  const enabled = preference ?? true;
  const audio = useRef<AudioContext | null>(null);
  const cancelCue = useRef<(() => void) | null>(null);
  const [running, setRunning] = useState(false);

  const silence = useCallback(() => {
    cancelCue.current?.();
    cancelCue.current = null;
  }, []);

  const close = useCallback(() => {
    silence();
    const context = audio.current;
    audio.current = null;
    if (context) {
      context.onstatechange = null;
      void context.close().catch(() => {});
    }
  }, [silence]);

  const unlock = useCallback(() => {
    const Context = audioConstructor();
    if (!Context || !readPreference() || audio.current?.state === "running") return;
    // A gesture can replace an iOS context left interrupted by a call or lock.
    close();
    try {
      const context = new Context();
      audio.current = context;
      const sync = () => {
        if (audio.current !== context) return;
        if (context.state !== "running") silence();
        setRunning(context.state === "running");
      };
      context.onstatechange = sync;
      sync();
      if (context.state !== "running") void context.resume().then(sync, sync);
    } catch { setRunning(false); }
  }, [close, silence]);

  // A restored timer has a deadline, but no unlocked audio context. Recover
  // from the next foreground tap even if the user never opens the sound sheet.
  useEffect(() => {
    if (!awake || !enabled || !supported || running) return;
    window.addEventListener("click", unlock, true);
    return () => window.removeEventListener("click", unlock, true);
  }, [awake, enabled, supported, running, unlock]);

  useEffect(() => {
    function recover() {
      if (inactive()) return silence();
      const context = audio.current;
      if (!context || !readPreference()) return;
      setRunning(context.state === "running");
      if (context.state !== "running" && context.state !== "closed") {
        void context.resume().catch(() => {}); // A new tap may still be required.
      }
    }
    document.addEventListener("visibilitychange", recover);
    window.addEventListener("pageshow", recover);
    window.addEventListener("focus", recover);
    window.addEventListener("pagehide", silence);
    window.addEventListener(activate, recover);
    window.addEventListener(deactivate, silence);
    return () => {
      document.removeEventListener("visibilitychange", recover);
      window.removeEventListener("pageshow", recover);
      window.removeEventListener("focus", recover);
      window.removeEventListener("pagehide", silence);
      window.removeEventListener(activate, recover);
      window.removeEventListener(deactivate, silence);
      close();
    };
  }, [close, silence]);

  const signal = useCallback((cue: Cue) => {
    if (!readPreference() || inactive()) return;
    if (cue !== "start") {
      try { navigator.vibrate?.(cue === "finish" ? [90, 80, 120] : 120); }
      catch { /* Vibration is optional and unavailable on iPhone. */ }
    }
    const context = audio.current;
    if (!context) return;
    silence();
    let canceled = false;
    cancelCue.current = () => { canceled = true; };
    const requested = performance.now();
    const play = () => {
      // Never replay a stale transition after the next user gesture.
      if (canceled || document.hidden || audio.current !== context || context.state !== "running" ||
          !readPreference() || performance.now() - requested > 800) return;
      try { cancelCue.current = chime(context, cue); }
      catch { close(); setRunning(false); }
    };
    if (context.state === "running") play();
    else if (context.state !== "closed") void context.resume().then(play, () => {});
  }, [close, silence]);

  const toggle = useCallback(() => {
    const on = !readPreference();
    savePreference(on);
    if (on) unlock();
    else { close(); setRunning(false); }
  }, [close, unlock]);

  const test = useCallback(() => {
    savePreference(true);
    unlock();
    signal("phase");
  }, [signal, unlock]);

  return { enabled, ready: enabled && running, supported, screen, unlock, toggle, test, signal };
}
