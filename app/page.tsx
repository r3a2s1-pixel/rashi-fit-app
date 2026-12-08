"use client";

import { useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, Dumbbell, Play, Timer } from "lucide-react";
import AppFlow from "@/components/AppFlow";
import { readGymResume } from "@/components/gymSession";
import Vo2MaxFlow from "@/components/Vo2MaxFlow";

function subscribeToLocation(callback: () => void) {
  window.addEventListener("hashchange", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("hashchange", callback);
    window.removeEventListener("storage", callback);
  };
}

function getHomeState() {
  let activeInterval = false;
  try {
    activeInterval = Boolean(localStorage.getItem("rashi-fit:interval-session"));
  } catch {
    // In private browsing the menu still works without saved sessions.
  }
  return JSON.stringify({ route: window.location.hash, gym: readGymResume(), activeInterval });
}

const initialHomeState = JSON.stringify({ route: "", gym: null, activeInterval: false });

export default function Home() {
  const state = useSyncExternalStore(subscribeToLocation, getHomeState, () => initialHomeState);
  const { route, gym, activeInterval } = JSON.parse(state) as {
    route: string;
    gym: ReturnType<typeof readGymResume>;
    activeInterval: boolean;
  };
  const inGym = route === "#gym" || route === "#resume-gym";
  const inIntervals = route === "#intervals";
  const isHome = !inGym && !inIntervals;

  return (
    <div className="min-h-dvh bg-slate-950 text-white">
      <header className="border-b border-white/10 bg-slate-950 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex min-h-16 max-w-2xl items-center justify-between gap-4 px-5">
          <a href="#" aria-label="Rash Fit home" className="inline-flex min-h-11 items-center gap-2 font-black text-xl tracking-tight">
            <Dumbbell size={23} aria-hidden="true" className="text-orange-400" />
            <span>Rash<span className="text-orange-400">Fit</span></span>
          </a>
          {!isHome && (
            <a href="#" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-slate-300">
              <ArrowLeft size={16} aria-hidden="true" /> All workouts
            </a>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-5 sm:pt-8">
        {isHome && (
          <section>
            <h1 className="mb-5 text-3xl font-black tracking-tight sm:text-4xl">Choose your workout</h1>
            {gym && (
              <a href="#resume-gym" className="mb-4 flex items-center gap-3 rounded-2xl border border-orange-400/40 bg-orange-400/10 p-4">
                <Play size={20} className="shrink-0 text-orange-300" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <strong className="block text-base text-orange-200">Resume {gym.label}</strong>
                  <span className="text-sm text-slate-300">{gym.completed} of {gym.total} completed</span>
                </span>
                <ArrowRight size={18} aria-hidden="true" />
              </a>
            )}
            <div className="grid gap-3">
              <a href="#gym" className="group flex items-center gap-4 rounded-3xl border border-white/10 bg-slate-900 p-5 hover:border-orange-400/60">
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-orange-400/10 text-orange-400"><Dumbbell size={30} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1"><strong className="block text-xl">Gym Routine</strong><span className="text-sm text-slate-300">Warmups, stretches and recovery</span></span>
                <ArrowRight size={19} className="shrink-0 text-orange-400" aria-hidden="true" />
              </a>
              <a href="#intervals" className="group flex items-center gap-4 rounded-3xl border border-white/10 bg-slate-900 p-5 hover:border-sky-400/60">
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-sky-400/10 text-sky-400"><Timer size={30} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1"><strong className="block text-xl">{activeInterval ? "Resume VO₂ Max" : "VO₂ Max"}</strong><span className="text-sm text-slate-300">Timed running and recovery intervals</span></span>
                <ArrowRight size={19} className="shrink-0 text-sky-400" aria-hidden="true" />
              </a>
            </div>
          </section>
        )}
        {inGym && <AppFlow key={route} resume={route === "#resume-gym"} />}
        {inIntervals && <Vo2MaxFlow />}
      </main>
    </div>
  );
}
