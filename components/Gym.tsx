import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { Check, ChevronRight, Ellipsis, Expand, Minus, Pause, Play, Plus, RotateCcw, SkipForward, Undo2, Volume2, VolumeX, ZoomIn, ZoomOut } from "lucide-react";
import { AutoAdvance, Back, Row, Sheet, Sound, StarButton, Thumb } from "./UI";
import { artSrc, countDone, dose, draftOf, findRoutine, forDay, holdState, illustration, type Routine } from "./workout";
import { formatClock } from "./intervalTimer";
import type { GymSession } from "./gymSession";
import type { Training } from "./useTraining";
import type { Exercise, WorkoutDay } from "../data/workoutData";
import { art } from "../data/art";
import { cuesA } from "../data/cuesA";
import { cuesB } from "../data/cuesB";
const guide = {
  ...cuesA,
  ...cuesB
};

export function Day({
  app,
  day
}: {
  app: Training;
  day: WorkoutDay;
}) {
  return <div className="page">
    <Back app={app} to="gym" label="Gym routines" />
    <h1 tabIndex={-1}>{day.dayNumber === 7 ? day.title : day.title + " day"}</h1>
    <p className="subtitle">{day.muscleGroup}</p>
    {forDay(day).map(r => {
      const s = draftOf(app.records, r);
      return <section className="routine" key={r.path}>
        <div className="section-title"><h2>{r.name}</h2><StarButton app={app} item={r.path} /></div>
        <button className="strip" onClick={() => app.go(r.path)}>
          {r.list.slice(0, 4).map(x => <Thumb key={x.id} x={x} />)}
          <span>{s ? countDone(s) + " of " : ""}{r.list.length} {s ? "done" : "moves"}</span>
          <ChevronRight size={17} />
        </button>
        <div className="actions">
          <button className="primary" onClick={() => app.startRoutine(r)}>
            <Play fill="currentColor" size={16} />
            {s ? "Resume" : "Start"}
          </button>
          <button className="secondary" onClick={() => app.go(r.path)}>View routine</button>
        </div>
      </section>;
    })}
  </div>;
}

function Discard({
  app,
  s,
  close
}: {
  app: Training;
  s: GymSession;
  close: () => void;
}) {
  return <Sheet title="Discard this workout?" close={close}>
    <p>Your progress in {findRoutine(s).title} will be removed. Previous workouts will stay in History.</p>
    <button className="secondary" onClick={close}>Keep workout</button>
    <button className="danger" onClick={() => {
      close();
      app.discard(s);
    }}>Discard workout</button>
  </Sheet>;
}

export function RoutineList({
  app,
  r
}: {
  app: Training;
  r: Routine;
}) {
  const [discard, setDiscard] = useState(false);
  const s = draftOf(app.records, r);
  return <div className="page">
    <header>
      <Back app={app} to={"day/" + r.day.dayNumber} label="Back" />
      <StarButton app={app} item={r.path} />
    </header>
    <h1 tabIndex={-1}>{r.title}</h1>
    <p className="subtitle">{s ? countDone(s) + " of " + r.list.length + " complete" : r.list.length + " exercises"}</p>
    <button className="primary" onClick={() => app.startRoutine(r)}><Play size={18} fill="currentColor" />{s ? "Resume" : "Start"} {r.name.toLowerCase()}</button>
    <div className="list">
      {r.list.map(x => <Row key={x.id} title={x.name} icon={<Thumb x={x} />} note={x.reps_or_time} onClick={() => app.openMove(x.id)} end={s?.marks[x.id] === "completed" ? <Check className="accent" /> : s?.marks[x.id] ? <span className="meta">Skipped</span> : undefined} />)}
    </div>
    {s && <button className="danger" onClick={() => setDiscard(true)}>Discard workout</button>}
    {discard && s && <Discard app={app} s={s} close={() => setDiscard(false)} />}
  </div>;
}

function Art({
  x
}: {
  x: Exercise;
}) {
  const item = illustration(x);
  const box = art[item.id];
  const [error, setError] = useState(false);
  const ratio = box.ratio * box.w / box.h;
  // These drawings have no printed heading. Let their background extend
  // past the subject bounds into the unused space on taller screens.
  const fullBleed = ["s1-2", "s3-3", "w1-6"].includes(item.id);
  const diagram = ["s5-2", "s5-3", "w1-2"].includes(item.id);
  return error ? <span className="art-error">View instructions</span> : <span className={fullBleed ? "crop bleed" : diagram ? "crop diagram" : "crop"} style={{
    "--ratio": ratio
  } as CSSProperties}>
    <Image unoptimized loading="eager" decoding="sync" src={artSrc(item)} width={1024} height={Math.round(1024 / box.ratio)} onError={() => setError(true)} alt={x.name + " demonstration"} style={{
      width: 100 / box.w + "%",
      left: -100 * box.x / box.w + "%",
      top: -100 * box.y / box.h + "%"
    }} />
  </span>;
}

function Demonstration({ x }: { x: Exercise }) {
  const [zoom, setZoom] = useState(false);
  return <div className="demonstration">
    <div className="art-scroll" key={String(zoom)}>
      <div className={zoom ? "large-art zoom" : "large-art"}><Art x={x} /></div>
    </div>
    <button className="icon" aria-label={zoom ? "Zoom out" : "Zoom in"} onClick={() => setZoom(!zoom)}>
      {zoom ? <ZoomOut size={20}/> : <ZoomIn size={20}/>}
    </button>
  </div>;
}

function sourceTitle(src: string) {
  const { hostname, pathname } = new URL(src);
  if (pathname.endsWith("/1428.json")) return "ExerciseDB · Wrist circles";
  if (pathname.endsWith("/best-exercises-carpal-tunnel")) return "WebMD · Wrist rotations";
  const provider = pathname.includes("free-exercise-db") ? "Free Exercise DB" : hostname.replace("www.", "");
  const topic = pathname.split("/").filter(Boolean).at(-1)?.replace(/[-_]/g, " ").replace(/\.(html|json)$/, "");
  return provider + " · " + topic;
}

export function Move({
  app,
  r,
  x
}: {
  app: Training;
  r: Routine;
  x: Exercise;
}) {
  const [sheet, setSheet] = useState<"demo" | "settings" | "discard" | "restart" | "reset" | null>(null);
  const close = () => setSheet(null);
  const guideItem = guide[x.id];
  const s = draftOf(app.records, r);
  const idx = r.list.indexOf(x);
  const next = r.list.slice(idx + 1).find(item => !s?.marks[item.id]) ?? r.list.slice(0, idx).find(item => !s?.marks[item.id]);
  const h = app.holdFor(s, x.id);
  const cfg = dose(x.id);
  const [selected, setSeconds] = useState(cfg.seconds);
  const seconds = h?.seconds ?? selected;
  const step = cfg.seconds >= 180 ? 30 : 5;
  const timer = h && holdState(h, app.now);
  const playing = !!timer?.playing;
  const finished = timer?.ms === 0;
  const status = playing ? "Running" : "Paused";
  const phase = timer?.label || (cfg.type === "side" ? "Side 1" : cfg.type === "direction" ? "Forward" : "");
  const adjusted = seconds !== cfg.seconds;
  const each = cfg.type === "side" ? "side" : "way";
  let label = adjusted ? "Adjusted · " + formatClock(seconds) : x.reps_or_time;
  if (cfg.parts === 2) label = phase + " · " + seconds + " sec each " + each;
  if (h) label = finished ? "Timer finished" : phase ? phase + " · " + status : status;
  const undo = app.last && s?.id === app.last.after.id;
  const start = (restart = false) => app.beginHold(r, x.id, seconds, restart);
  const signal = app.signals;
  const complete = () => app.mark(r, x.id, "completed");
  const completeText = next ? "Complete & next" : "Finish routine";
  const timing = cfg.seconds > 0;
  const state = finished ? "finished" : !playing ? undefined : timer?.second ? "switch" : "active";
  return <article className={"move" + (timing ? " timed" : "")} data-timer={state}>
    <header>
      <button className="back" onClick={() => history.state?.rfParent === r.path ? app.back(r.path) : app.go(r.path, true)}>
        <ChevronRight style={{
          transform: "rotate(180deg)"
        }} />
        {r.title}
      </button>
      <div className="tools">
        {undo && <button className="icon" aria-label="Undo last exercise" onClick={app.undo}><Undo2 size={20} /></button>}
        <StarButton app={app} item={"move/" + x.id} />
        <button className="icon" aria-label="Workout options" onClick={() => setSheet("settings")}>
          <Ellipsis />
        </button>
      </div>
    </header>
    <div className="segments" role="img" aria-label={"Exercise " + (idx + 1) + " of " + r.list.length}>
      {r.list.map((ex, i) => <span key={ex.id} className={i === idx ? "current" : s?.marks[ex.id] || ""} />)}
    </div>
    <div className="move-title">
      <h1 tabIndex={-1} className={x.name.length > 23 ? "long" : ""}>{x.name}</h1>
      <span>{idx + 1} / {r.list.length}</span>
    </div>
    <button className="demo" onClick={() => setSheet("demo")} aria-label={"Expand demonstration for " + x.name}>
      <Art x={x} />
      <span className="expand"><Expand size={17} /></span>
    </button>
    <p className="cue">{guideItem.cue}</p>
    <div className="dose">
      {timing ? <><div className="clock">
        {!h ? <button className="icon" aria-label="Shorten timer" disabled={seconds <= step} onClick={() => setSeconds(Math.max(step, seconds - step))}>
          <Minus />
        </button> : <button className="icon" aria-label="Restart timer" onClick={() => finished ? start(true) : setSheet("restart")}>
          <RotateCcw size={21} />
        </button>}
        <strong className={seconds >= 6000 ? "wide-clock" : ""} role="timer">{formatClock(timer?.secondsLeft ?? seconds)}</strong>
        {!h ? <button className="icon" aria-label="Extend timer" disabled={seconds >= 7200} onClick={() => setSeconds(Math.min(7200, seconds + step))}>
          <Plus />
        </button> : <button className={"icon" + (signal.ready ? " saved" : "")} aria-label="Sound options" title={signal.ready ? "Ready" : signal.enabled ? "Tap to activate" : "Muted"} onClick={() => setSheet("settings")}>
          {signal.ready ? <Volume2 size={20} /> : <VolumeX size={20} />}
        </button>}
      </div>
        <div role="status" aria-atomic="true" className="phase-label"><span key={label}>{label}</span></div>
        {timer && <div className="hold-track" aria-hidden="true"><div style={{ transform: "scaleX(" + (timer.secondsLeft / seconds) + ")" }} /></div>}</> : <strong className="reps">{x.reps_or_time}</strong>}
    </div>
    <div className="move-actions">
      {timing && !finished && <button className="primary" onClick={() => playing && h ? app.pauseHold(h) : start()}>
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        {playing ? "Pause" : h ? "Resume" : "Start timer"}
      </button>}
      <div className="actions">
        <button className={timing && !finished ? "secondary" : "primary"} onClick={complete}>{completeText}</button>
        <button className="secondary" onClick={() => app.mark(r, x.id, "skipped")}><SkipForward size={17} />Skip</button>
      </div>
    </div>
    {next ? <button className="up-next" onClick={() => app.openMove(next.id, true)}>
      <Thumb x={next} />
      <span><small>Up next</small>{next.name}</span>
      <ChevronRight />
    </button> : <p className="up-next">Last exercise · {r.title}</p>}
    {sheet === "demo" && <Sheet title={x.name} close={close}>
      <Demonstration x={x} />
      <strong className="accent">{x.reps_or_time} · {guideItem.muscles}</strong>
      <p>{guideItem.cue}</p>
      <p className="hint">{guideItem.tip}</p>
      <details>
        <summary>Movement references</summary>
        {guideItem.sources.map(src => <a key={src} target="_blank" rel="noreferrer" href={src}>{sourceTitle(src)} ↗</a>)}
      </details>
    </Sheet>}
    {sheet === "settings" && <Sheet title="Workout options" close={close}>
      <Sound app={app} />
      <AutoAdvance app={app} />
      {h && <Row title="Reset duration" note="Stop this timer and adjust the length" onClick={() => setSheet("reset")} />}
      <Row title="View routine" note={r.title} onClick={() => history.state?.rfParent === r.path ? app.back(r.path) : app.go(r.path, true)} />
      <Row title="Today" onClick={() => app.go("today")} />
      {s && <button className="danger" onClick={() => setSheet("discard")}>Discard workout</button>}
    </Sheet>}
    {h && (sheet === "restart" || sheet === "reset") && <Sheet title={sheet === "restart" ? "Restart this timer?" : "Reset the duration?"} close={close}>
      <p>{sheet === "restart" ? "Start again at " + formatClock(seconds) + (cfg.parts === 2 ? " for each " + (cfg.type === "side" ? "side" : "direction") : "") + "." : "Stop this timer and return to the original duration."} You’ll lose the time already counted.</p>
      <button className="secondary" onClick={close}>Keep timer</button>
      <button className="danger" onClick={() => {
        if (sheet === "restart") start(true);
        else { app.resetHold(h); setSeconds(cfg.seconds); }
        close();
      }}>{sheet === "restart" ? "Restart now" : "Reset now"}</button>
    </Sheet>}
    {sheet === "discard" && s && <Discard app={app} s={s} close={close} />}
  </article>;
}

export function Summary({
  app,
  s
}: {
  app: Training;
  s: GymSession;
}) {
  const r = findRoutine(s);
  const done = countDone(s);
  const stretch = forDay(r.day)[1];
  return <div className="page">
    <Back app={app} to="history" />
    {done ? <div className="finish"><Check size={36} /></div> : <p className="subtitle">All skipped · No workout logged</p>}
    <h1 tabIndex={-1}>{r.title}</h1>
    <p className="subtitle">{done} complete · {r.list.length - done} skipped</p>
    {app.last?.after.id === s.id && !draftOf(app.records, r) && <button className="link" onClick={app.undo}><Undo2 size={18} /> Undo last exercise</button>}
    {s.block === "warmup" && <button className="primary" onClick={() => app.startRoutine(stretch)}>Start stretches</button>}
    <div className="actions">
      <button className="secondary" onClick={() => app.startRoutine(r)}>
        {draftOf(app.records, r) ? "Resume routine" : "Repeat routine"}
      </button>
      <button className="secondary" onClick={() => app.go("today")}>Today</button>
    </div>
    {r.list.map(x => s.marks[x.id] === "skipped" ? <Row key={x.id} title={x.name} note="Skipped · Revisit in a new workout" onClick={() => app.revisit(s, x.id)} /> : <div className="row" key={x.id}>{x.name}<Check size={18} className="accent" /></div>)}
  </div>;
}
