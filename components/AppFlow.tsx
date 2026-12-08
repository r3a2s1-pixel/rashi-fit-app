"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, History } from "lucide-react";
import { workoutData, type Exercise, type WorkoutDay } from "@/data/workoutData";
import { blockLabel, exercisesFor, markExercise, newSession, readSessions, saveSession, type Block, type GymSession, type Mark } from "./gymSession";
import { GymTimer, timedTarget } from "./gymTimer";

type Screen = "days" | "blocks" | "list" | "exercise" | "summary" | "history";
const panel = "w-full rounded-2xl border border-white/10 bg-slate-900 p-4 text-left";
const action = "min-h-11 rounded-xl bg-orange-400 px-5 py-3 font-bold text-slate-950";
const secondary = "min-h-11 rounded-xl border border-white/20 px-4 py-2 font-semibold text-slate-200";
const dateLabel = (time: number) => new Date(time).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

function thumbnail(image: string) {
  return image.split("?")[0].replace(/^\/images\//, "/thumbnails/").replace(/\.png$/i, ".webp");
}

export default function AppFlow({ resume = false }: { resume?: boolean }) {
  const [screen, setScreen] = useState<Screen>("days");
  const [day, setDay] = useState<WorkoutDay>(workoutData[0]);
  const [session, setSession] = useState<GymSession | null>(null);
  const [sessions, setSessions] = useState<GymSession[]>([]);
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    const records = readSessions();
    setSessions(records);
    const last = resume && records.find(s => !s.finished);
    if (last) {
      const day = workoutData.find(d => d.dayNumber === last.day)!;
      setDay(day);
      setSession(last);
      const list = exercisesFor(day, last.block);
      setScreen(last.current && list.some(ex => ex.id === last.current) ? "exercise" : "list");
    }
    const sync = () => {
      const next = readSessions();
      setSessions(next);
      setSession(current => next.find(s => s.id === current?.id) ?? current);
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [resume]);

  function persist(next: GymSession) {
    setSaved(saveSession(next));
    setSession(next);
    setSessions(readSessions());
  }

  function openSession(record: GymSession, destination?: Screen) {
    setDay(workoutData.find(d => d.dayNumber === record.day)!);
    setSession(record);
    setScreen(destination ?? (record.finished ? "summary" : "list"));
  }

  function start(block: Block, fresh = false) {
    const existing = !fresh && readSessions().find(s => s.day === day.dayNumber && s.block === block && !s.finished);
    if (existing) { openSession(existing); return; }
    const next = newSession(day, block);
    persist(next);
    setScreen("list");
  }

  const list = session ? exercisesFor(day, session.block) : [];
  const exercise = list.find(ex => ex.id === session?.current);
  const completed = list.filter(ex => session?.marks[ex.id] === "completed").length;
  const skipped = list.filter(ex => session?.marks[ex.id] === "skipped").length;
  const title = session ? blockLabel(day, session.block) : "";
  const timerKey = (id: string) => `rashi-fit:hold:${session?.id}:${id}`;
  const openExercise = (ex: Exercise) => {
    if (!session) return;
    persist({ ...session, current: ex.id, updated: Date.now() });
    setScreen("exercise");
  };

  function mark(status: Mark) {
    if (!session || !exercise) return;
    const latest = readSessions().find(s => s.id === session.id) ?? session;
    const next = markExercise(latest, list, exercise.id, status);
    try { sessionStorage.removeItem(timerKey(exercise.id)); } catch { /* Optional timer storage. */ }
    persist(next);
    setScreen(next.finished ? "summary" : "exercise");
  }

  function back() {
    if (screen === "exercise" || screen === "summary") setScreen(session?.finished ? "history" : "list");
    else if (screen === "list") setScreen("blocks");
    else setScreen("days");
  }

  return <div className="mx-auto w-full max-w-3xl space-y-5 pb-8">
    <div className="flex items-center justify-between gap-3">
      {screen !== "days" && <button type="button" onClick={back} className={secondary + " inline-flex items-center gap-1"}><ChevronLeft size={18} />Back</button>}
      {screen !== "history" && <button type="button" onClick={() => setScreen("history")} className={secondary + " ml-auto inline-flex items-center gap-2"}><History size={17}/>History</button>}
    </div>
    {!saved && <p role="status" className="rounded-xl bg-amber-950 p-3 text-sm text-amber-200">Your browser could not save this session. Progress is available for this visit.</p>}

    {screen === "days" && <>
      <h2 className="text-3xl font-black">Choose your training day</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {workoutData.map(d => <button type="button" key={d.dayNumber} className={panel} onClick={() => { setDay(d); setScreen("blocks"); }}>
          <div className="flex items-center justify-between"><strong className="text-xl">{d.title}</strong><ChevronRight size={18}/></div>
          <p className="mt-1 text-sm text-slate-300">{d.muscleGroup}</p>
        </button>)}
      </div>
    </>}

    {screen === "blocks" && <>
      <h2 className="text-3xl font-black">{day.title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["warmup", "stretch"] as const).map(block => {
          const active = sessions.find(s => !s.finished && s.day === day.dayNumber && s.block === block);
          const count = exercisesFor(day, block).length;
          return <button type="button" key={block} onClick={() => start(block)} className={panel}>
            <strong className="text-2xl">{blockLabel(day, block)}</strong>
            <p className="mt-2 text-slate-300">{count} exercises</p>
            {active && <span className="mt-2 inline-block text-sm font-semibold text-orange-300">Continue session</span>}
          </button>;
        })}
      </div>
    </>}

    {screen === "list" && session && <>
      <div><p className="text-sm text-orange-300">{day.title}</p><h2 className="text-3xl font-black">{title}</h2></div>
      <p className="text-slate-300">{completed} of {list.length} completed{skipped > 0 && ` · ${skipped} skipped`}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {list.map(ex => <button type="button" key={ex.id} onClick={() => openExercise(ex)} className={panel + " flex items-center gap-3"}>
          <img width={64} height={64} className="h-16 w-16 shrink-0 rounded-xl bg-white object-contain" src={thumbnail(ex.image)} alt="" />
          <span className="min-w-0 flex-1"><strong className="block">{ex.name}</strong><span className="text-sm text-orange-300">{ex.reps_or_time}</span>
            {session.marks[ex.id] && <span className="block text-xs capitalize text-slate-300">{session.marks[ex.id]}</span>}
          </span><ChevronRight size={16} />
        </button>)}
      </div>
    </>}

    {screen === "exercise" && session && exercise && <article className="grid gap-4 rounded-3xl border border-white/10 bg-slate-900 p-3 sm:p-5 md:grid-cols-2">
      <div className="flex items-center justify-center overflow-hidden rounded-2xl bg-white">
        <img key={exercise.id} src={exercise.image} alt={exercise.name} className="h-auto max-h-[38svh] w-full object-contain md:max-h-[60svh]" />
      </div>
      <div className="space-y-4">
        <div><p className="text-sm text-slate-300">{day.title} · {title} · {list.indexOf(exercise) + 1} of {list.length}</p>
          <h2 className="mt-1 text-2xl font-black">{exercise.name}</h2></div>
        <p className="text-2xl font-bold text-orange-300">{exercise.reps_or_time}</p>
        <p className="leading-relaxed text-slate-200">{exercise.description}</p>
        <p className="text-sm text-slate-300">Target muscle · {exercise.target_muscle}</p>
        {timedTarget(exercise.reps_or_time) && <GymTimer key={exercise.id} target={exercise.reps_or_time} storageKey={timerKey(exercise.id)} />}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => mark("completed")} className={action + " inline-flex flex-1 items-center justify-center gap-2"}><CheckCircle2 size={18}/>Complete{list.some(ex => ex.id !== exercise.id && !session.marks[ex.id]) ? " & next" : ""}</button>
          <button type="button" onClick={() => mark("skipped")} className={secondary}>Skip</button>
        </div>
      </div>
    </article>}

    {screen === "summary" && session && <>
      <p className="text-sm text-orange-300">{dateLabel(session.started)}</p>
      <h2 className="text-3xl font-black">{day.title} · {title}</h2>
      <p>{completed} completed · {skipped} skipped</p>
      <ul className="divide-y divide-white/10 rounded-2xl bg-slate-900 px-4">{list.map(ex =>
        <li key={ex.id} className="flex justify-between gap-3 py-3"><span>{ex.name}</span><span className="text-sm capitalize text-slate-300">{session.marks[ex.id] ?? "Pending"}</span></li>)}</ul>
      <div className="flex flex-wrap gap-3"><button type="button" className={action} onClick={() => setScreen("blocks")}>Back to {day.title}</button>
        <button type="button" className={secondary} onClick={() => start(session.block, true)}>Repeat session</button></div>
    </>}

    {screen === "history" && <>
      <h2 className="text-3xl font-black">Gym history</h2>
      {!sessions.length && <p className="text-slate-300">Your sessions will appear here when you start a routine.</p>}
      <div className="space-y-2">{sessions.map(record => {
        const d = workoutData.find(item => item.dayNumber === record.day)!;
        const items = exercisesFor(d, record.block);
        const done = items.filter(ex => record.marks[ex.id] === "completed").length;
        return <button type="button" key={record.id} className={panel} onClick={() => openSession(record)}>
          <strong>{d.title} · {blockLabel(d, record.block)}</strong>
          <p className="text-sm text-slate-300">{dateLabel(record.started)} · {done}/{items.length} completed · {record.finished ? "View summary" : "Continue"}</p>
        </button>;
      })}</div>
    </>}
  </div>;
}
