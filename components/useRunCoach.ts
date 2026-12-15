"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { storage } from "./storage.ts";
import { alertKey, coachKey as key } from "./backupSettings.ts";
import { runSnapshot, type TimerSession } from "./intervalTimer.ts";
import { activate, deactivate, inactive, onDevice } from "./native";
import { coachMode, runCue, startCue, type CoachMode, type CueFrame, type RunCue } from "./runCues.ts";

export type { CoachMode } from "./runCues.ts";

let temporary: CoachMode | undefined;

function readMode() {
  if (temporary) return temporary;
  try { return coachMode(storage().getItem(key), storage().getItem(alertKey)); }
  catch { return "beep" as const; }
}

function saveMode(mode: CoachMode) {
  try {
    if (storage().getItem(key) === mode && !temporary) return;
    storage().setItem(key, mode);
    temporary = undefined;
  } catch { temporary = mode; }
  window.dispatchEvent(new Event(key));
}

function subscribe(update: () => void) {
  window.addEventListener(key, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(key, update);
    window.removeEventListener("storage", update);
  };
}

function audioClass() {
  return window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
}

const notes = {
  start: [660], run: [660, 988], slow: [988, 660], finish: [660, 831, 988],
  count: [784, 784, 784], notice: [831],
};

function chime(audio: AudioContext, tone: RunCue["tone"], withVoice: boolean) {
  const now = audio.currentTime;
  const sounds = notes[tone].map((hz, index) => {
    const start = now + index * (tone === "count" ? 1 : 0.16);
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(withVoice ? 0.055 : 0.12, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
    osc.connect(gain).connect(audio.destination);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    osc.start(start);
    osc.stop(start + 0.26);
    return osc;
  });
  return () => sounds.forEach(osc => osc.disconnect());
}

type VoiceState = "idle" | "starting" | "ready" | "failed";

function speak(text: string, report: (state: VoiceState) => void) {
  const synth = window.speechSynthesis;
  const line = new SpeechSynthesisUtterance(text);
  const voices = synth.getVoices().filter(v => /^en([-_]|$)/i.test(v.lang));
  const voice = voices.find(v => v.localService && v.default) ?? voices.find(v => v.localService) ?? (onDevice ? undefined : voices[0]);
  if (onDevice && !voice) {
    report("failed");
    return;
  }
  if (voice) line.voice = voice;
  line.lang = voice?.lang ?? "en-US";
  let active = true;
  function cancel() {
    clearTimeout(timeout);
    if (!active) return;
    active = false;
    try { synth.cancel(); } catch { /* Audio may already have been revoked. */ }
  }
  // Some browsers accept speak() but leave it pending until another gesture.
  const timeout = window.setTimeout(() => {
    cancel();
    report("failed");
  }, 1500);
  line.onstart = () => {
    if (!active) return;
    clearTimeout(timeout);
    report("ready");
  };
  line.onend = line.onerror = (event: SpeechSynthesisEvent) => {
    if (!active) return;
    active = false;
    clearTimeout(timeout);
    report(event.type === "error" ? "failed" : "ready");
  };
  report("starting");
  try {
    if (synth.paused) synth.resume();
    synth.speak(line);
  } catch { cancel(); report("failed"); }
  return cancel;
}

export function useRunCoach(run: TimerSession | null, now: number) {
  const preference = useSyncExternalStore(subscribe, readMode, () => null);
  const mode = preference ?? "beep";
  const canSpeak = preference !== null && !!window.speechSynthesis && !!window.SpeechSynthesisUtterance;
  const canBeep = preference !== null && !!audioClass();
  const [voice, setVoice] = useState<VoiceState>("idle");
  const [beeping, setBeeping] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const previous = useRef<CueFrame | null>(null);
  const cancelCue = useRef<(() => void) | null>(null);

  const silence = useCallback(() => {
    cancelCue.current?.();
    cancelCue.current = null;
    setVoice(state => state === "starting" ? "idle" : state);
  }, []);

  const close = useCallback(() => {
    const context = audio.current;
    audio.current = null;
    if (context) {
      context.onstatechange = null;
      void context.close().catch(() => {});
    }
    setBeeping(false);
  }, []);

  // Invoke in the tap handler. Never require audio permission to start the clock.
  const prime = useCallback(() => {
    const selected = readMode();
    if (selected === "silent" || document.hidden) return;
    if (selected !== "beep" && canSpeak) {
      try {
        window.speechSynthesis.getVoices();
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      } catch { setVoice("failed"); }
    }
    if (selected === "voice" || !canBeep || audio.current?.state === "running") return;
    close();
    setAudioError(false);
    try {
      const Context = audioClass();
      const context = new Context();
      audio.current = context;
      function sync() {
        if (audio.current !== context) return;
        setBeeping(context.state === "running");
        setAudioError(context.state !== "running");
        if (context.state !== "running") silence();
      }
      context.onstatechange = sync;
      if (context.state === "running") sync();
      else void context.resume().then(sync, sync);
    } catch { close(); setAudioError(true); }
  }, [canBeep, canSpeak, close, silence]);

  const setMode = useCallback((next: CoachMode) => {
    silence();
    saveMode(next);
    setVoice("idle");
    if (next === "voice" || next === "silent") close();
    prime();
  }, [close, prime, silence]);

  const play = useCallback((cue: RunCue) => {
    silence();
    const selected = readMode();
    if (inactive() || selected === "silent") return;
    let cancelVoice: (() => void) | undefined;
    let stopSound: (() => void) | undefined;
    let canceled = false;
    cancelCue.current = () => {
      canceled = true;
      stopSound?.();
      cancelVoice?.();
    };
    const withVoice = selected !== "beep" && canSpeak;
    if (withVoice) {
      try { cancelVoice = speak(cue.text, setVoice); }
      catch { setVoice("failed"); }
    }
    const context = audio.current;
    if (!context || selected === "voice") return;
    const requested = performance.now();
    const ring = () => {
      if (canceled || audio.current !== context || context.state !== "running" ||
          document.hidden || performance.now() - requested > 750) return;
      try { stopSound = chime(context, cue.tone, withVoice); }
      catch { close(); setAudioError(true); }
    };
    if (context.state === "running") ring();
    else if (context.state !== "closed") void context.resume().then(ring, () => {});
  }, [canSpeak, close, silence]);

  // WebKit can require the very first utterance inside the actual tap handler.
  // A restored timer never receives this tap, so it can't replay preparation.
  const unlock = useCallback(() => {
    saveMode(readMode()); // Keep this first running choice independent of future gym settings.
    prime();
    if (!run) play(startCue);
    else if (run.deadline === null && runSnapshot(run, now).phaseMs > 3000) {
      play({ tone: "start", text: "Resuming." });
    }
  }, [now, play, prime, run]);

  const test = useCallback(() => {
    prime();
    play({ tone: "run", text: "Your running coach is ready, Rashi." });
  }, [prime, play]);

  useEffect(() => {
    function reset() {
      previous.current = null;
      silence();
      setVoice("idle");
    }
    function visibility() {
      reset();
      const context = audio.current;
      // WebKit can also report a non-standard "interrupted" state after a call.
      if (!inactive() && context && context.state !== "running" && context.state !== "closed") {
        void context.resume().catch(() => setAudioError(true));
      }
    }
    function changed(event: StorageEvent) {
      if (!event.key || event.key === key) reset();
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", reset);
    window.addEventListener("pagehide", reset);
    window.addEventListener("pageshow", visibility);
    window.addEventListener("storage", changed);
    window.addEventListener(activate, visibility);
    window.addEventListener(deactivate, reset);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", reset);
      window.removeEventListener("pagehide", reset);
      window.removeEventListener("pageshow", visibility);
      window.removeEventListener("storage", changed);
      window.removeEventListener(activate, visibility);
      window.removeEventListener(deactivate, reset);
      reset();
      close();
    };
  }, [close, silence]);

  const tick = useEffectEvent(() => {
    const before = previous.current;
    if (!run || inactive()) {
      previous.current = null;
      if (before && !before.state.done) silence();
      return;
    }
    const frame = { id: run.id, at: now, state: runSnapshot(run, now) };
    previous.current = frame;
    if (before?.state.playing && (!frame.state.playing || now - before.at > 1500 ||
        frame.state.phase.seconds !== before.state.phase.seconds)) silence();
    if (before?.id !== frame.id) return; // Fresh start already spoke in unlock().
    const cue = runCue(before, frame);
    if (cue) play(cue);
  });
  useEffect(() => { tick(); }, [run, now]);

  const needsVoice = mode === "voice" || mode === "both";
  const needsBeep = mode === "beep" || mode === "both";
  const ready = mode !== "silent" && (!needsVoice || voice === "ready") && (!needsBeep || beeping);
  const message = mode === "silent" ? "Running cues are off."
    : needsVoice && !canSpeak && !canBeep ? "Audio unavailable on this device."
    : needsVoice && (!canSpeak || voice === "failed") ? "Voice unavailable. Try beeps or test again."
    : needsBeep && !canBeep ? "Beeps unavailable on this device."
    : needsBeep && audioError ? "Beeps interrupted. Tap Test to try again."
    : needsVoice && voice === "starting" ? "Starting voice…"
    : ready ? "Ready. Keep RashFit open and visible."
    : run && run.deadline !== null ? "Tap Test to check your audio."
    : "";
  return { mode, setMode, test, unlock, silence, ready, canSpeak, canBeep, message };
}
