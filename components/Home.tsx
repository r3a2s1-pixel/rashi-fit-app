import Image from "next/image";
import { useRef, useState } from "react";
import { Activity, ArrowDownToLine, ChevronRight, Clock3, Dumbbell, History as HistoryIcon, House, Play, Settings2, Star, Upload } from "lucide-react";
import { AutoAdvance, Back, Row, Sound, StarButton, Thumb } from "./UI";
import { workoutData } from "../data/workoutData";
import { countDone, favoriteTitle, findRoutine, firstMovePath, firstPending, forMove, holdState, localDate, localTime, routines, runState } from "./workout";
import { formatClock } from "./intervalTimer";
import { backupHistory, restoreHistory } from "./history";
import { flushStorage } from "./storage";
import { onDevice, saveNativeBackup } from "./native";
import type { Training } from "./useTraining";
import { Offline } from "./Offline";

export function Tabs({
  app
}: {
  app: Training;
}) {
  return <nav className="tabs" aria-label="Main">
    {[["today", "Today", House], ["favorites", "Favorites", Star], ["history", "History", Clock3]].map(([key, label, Icon]) => <button key={String(key)} aria-current={app.path === key ? "page" : undefined} onClick={() => app.go(String(key))}>
      <Icon size={23} fill={app.path === key && key !== "history" ? "currentColor" : "none"} />
      {String(label)}
    </button>)}
  </nav>;
}

function Runner() {
  return <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="18.5" cy="4.5" r="2.5" fill="currentColor" stroke="none" />
    <path d="M6 11l4-4 6 3-4 7 6 2-1 6m-6-6-3 4H2m14-13 3 4 6-2" />
  </svg>;
}

function Recent({
  app,
  limit
}: {
  app: Training;
  limit?: number;
}) {
  const all = [...app.records.filter(s => s.finished && countDone(s) > 0).map(s => ({
    title: findRoutine(s).title,
    at: s.finished!,
    link: "summary/" + s.id,
    note: countDone(s) + " completed"
  })), ...app.runs.map(x => ({
    title: x.detail?.plan.name || "Running intervals",
    at: x.completedAt,
    link: "run/" + x.id,
    note: x.durationSeconds % 60 ? formatClock(x.durationSeconds) : x.durationSeconds / 60 + " min"
  }))].sort((a, b) => b.at - a.at);
  if (!all.length) return <div className="empty"><HistoryIcon /><span>Finish a workout to see it here.</span></div>;
  return <div className="rows">
    {all.slice(0, limit).map(x => <Row key={x.link} title={x.title} note={x.note + " · " + localTime(x.at)} end={<><span className="meta">{localDate(x.at)}</span><ChevronRight size={17} /></>} onClick={() => app.go(x.link)} />)}
  </div>;
}

function quickLink(app: Training, key: string) {
  const r = routines.find(r => r.path === key);
  if (r) app.startRoutine(r); else app.quick(key);
}

function FavoriteRow({
  app,
  item,
  edit
}: {
  app: Training;
  item: string;
  edit?: boolean;
}) {
  const r = routines.find(r => r.path === item);
  const x = forMove(item.split("/")[1])?.list.find(x => item === "move/" + x.id);
  return <div className="favorite">
    <Row title={favoriteTitle(item)!} note={x ? forMove(x.id)?.title + " · " + x.reps_or_time : r ? r.list.length + " exercises" : "Running plan"} icon={x ? <Thumb x={x} /> : r ? <Dumbbell className="accent" /> : <span className="blue"><Runner /></span>} onClick={() => quickLink(app, item)} />
    {edit && <StarButton app={app} item={item} />}
  </div>;
}

export function Home({
  app
}: {
  app: Training;
}) {
  const {
    run,
    now,
    live,
    prefs,
    drafts
  } = app;
  const clock = run && runState(run, now);
  const active = live && drafts.find(x => x.id === live.sessionId) || drafts[0];
  const featured = prefs.favorites.find(x => !x.startsWith("intervals/"));
  const chosen = featured && forMove(featured.split("/")[1]);
  const r = active ? findRoutine(active) : chosen || routines.find(r => r.path === featured) || routines[0];
  const x = firstPending(r, active);
  const showRun = !!run && !live && (!!clock?.playing || !active);
  const heading = showRun ? "Running intervals" : active ? r.title : featured ? favoriteTitle(featured)! : r.title;
  const hold = app.holdFor(active, x.id);
  const countdown = hold && holdState(hold, now);
  const resume = active ? firstMovePath(r, active) : featured || r.path;
  const review = showRun ? !clock?.ms : active && countdown?.ms === 0;
  const action = review ? "Review" : showRun || active ? "Resume" : "Start";
  let prompt = chosen ? chosen.title : r.list.length + " exercises";
  if (active) {
    const detail = !countdown ? "" : countdown.ms ? formatClock(countdown.secondsLeft) : "Timer ended";
    prompt = detail ? x.name + " · " + detail : x.name;
  }
  if (showRun && clock) {
    prompt = clock.ms ? clock.phase.name + " · " + formatClock(clock.secondsLeft) + (clock.playing ? "" : " paused") : "Timer ended";
  }
  const runShortcut = prefs.favorites.find(x => /^intervals\/\d+$/.test(x)) ?? "intervals";
  const shortcuts = prefs.favorites.filter(f => {
    if (f === runShortcut || (active && f === r.path)) return false;
    return f !== resume || (showRun && !active);
  }).slice(0, 2);
  return <div className="home tabpage">
    <header className="brand">
      <strong><Image unoptimized src="/mark.svg" width={32} height={32} alt="" />RashFit</strong>
      <button className="icon" aria-label="Settings" onClick={() => app.go("settings")}><Settings2 /></button>
    </header>
    <div className="date"><h1 tabIndex={-1}>Today</h1><span>{localDate(now)}</span></div>
    <section className="hero">
      <Image unoptimized loading="eager" fetchPriority="high" fill src="/today.webp" alt="" />
      <div className="hero-info">
        <h2 className={heading.length > 18 ? "long" : ""}>{heading}</h2>
        <p>{prompt}</p>
        {active && !showRun && <div className="hero-progress">
          <span aria-hidden="true">{r.list.map(item => <i key={item.id} data-done={active.marks[item.id]} />)}</span>
          <small>{countDone(active)} of {r.list.length} complete</small>
        </div>}
        <button className="primary" onClick={() => showRun ? app.go("intervals") : active ? app.resumeDraft(active) : quickLink(app, resume)}>
          {action === "Review" ? <HistoryIcon size={18} /> : <Play size={18} fill="currentColor" />}
          {action}
        </button>
      </div>
    </section>
    <div className="quick">
      <h2>Quick start</h2>
      <Row kind="quickrow" icon={<Dumbbell strokeWidth={2.7} className="weight accent" />} title="Gym routines" onClick={() => app.go("gym")} />
      {!showRun && <Row kind="quickrow" icon={<span className="blue"><Runner /></span>} title={run ? clock?.ms ? "Resume intervals" : "Review intervals" : "Running intervals"} note={!run && runShortcut !== "intervals" ? runShortcut.split("/")[1] + " min favorite" : undefined} onClick={() => app.go(run ? "intervals" : runShortcut)} />}
      {active && showRun && <Row kind="quickrow" title={"Resume " + r.title} icon={<Activity className="accent" />} onClick={() => app.resumeDraft(active)} />}
      {shortcuts.map(f => <FavoriteRow key={f} app={app} item={f} />)}
    </div>
    {app.records.some(s => s.finished && countDone(s)) || app.runs.length > 0 ? <><div className="section-title">
      <h2>Recent</h2>
      <button className="link" onClick={() => app.go("history")}>View all</button>
    </div>
      <Recent app={app} limit={2} /></> : <><div className="section-title"><h2>{prefs.favorites.length ? "Favorites" : "Your routine"}</h2></div>
      <Row title={prefs.favorites.length ? "Manage favorites" : "Choose a favorite"} note="Put a routine or exercise on Today" icon={<Star className="accent" />} onClick={() => app.go("favorites")} /></>}
  </div>;
}

export function Favorites({
  app
}: {
  app: Training;
}) {
  return <div className="tabpage">
    <h1 tabIndex={-1}>Favorites</h1>
    {app.prefs.favorites.map(key => <FavoriteRow app={app} key={key} item={key} edit />)}
    {!app.prefs.favorites.length && <div className="empty"><Star />Tap the star beside a routine, or open it to choose a single exercise.</div>}
    <h2 className="section">Choose a favorite</h2>
    <Row title="Running intervals" note="Build or favorite a running programme" icon={<span className="blue"><Runner /></span>} onClick={() => app.go("intervals")} />
    {routines.filter(r => !app.prefs.favorites.includes(r.path)).map(r => <div className="favorite" key={r.path}>
      <Row title={r.title} note={r.list.length + " exercises"} onClick={() => app.go(r.path)} />
      <StarButton app={app} item={r.path} />
    </div>)}
  </div>;
}

export function History({
  app
}: {
  app: Training;
}) {
  const [week, setWeek] = useState(0);
  const start = new Date(app.now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7 + 7 * week);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const runs = app.runs.filter(r => r.completedAt >= +start && r.completedAt < +end);
  const sessions = app.records.filter(r => r.finished && countDone(r) > 0 && r.finished >= +start && r.finished < +end);
  const intervalSeconds = runs.reduce((sum, r) => sum + r.durationSeconds, 0);
  const prior = app.runs.some(r => r.completedAt < +start) || app.records.some(r => r.finished && r.finished < +start);
  return <div className="tabpage">
    <h1 tabIndex={-1}>History</h1>
    <div className="week">
      <div className="section-title">
        {(prior || !!week) && <button className="icon" aria-label="Previous week" disabled={!prior} onClick={() => setWeek(week - 1)}>
          <ChevronRight style={{
            transform: "rotate(180deg)"
          }} />
        </button>}
        <strong>{!week ? "This week" : "Week of " + localDate(+start).slice(5)}</strong>
        {(prior || !!week) && <button className="icon" aria-label="Next week" disabled={!week} onClick={() => setWeek(week + 1)}>
          <ChevronRight />
        </button>}
      </div>
      <div className="stats">
        <div><b>{sessions.length}</b>Gym</div>
        <div><b>{runs.length}</b>Intervals</div>
        <div><b>{intervalSeconds > 0 && intervalSeconds < 6 ? "<0.1" : Number((intervalSeconds / 60).toFixed(1))}</b>Interval min</div>
      </div>
    </div>
    {(app.drafts.length > 0 || app.run) && <h2 className="section">In progress</h2>}
    {app.run && <Row title="Running intervals" note={runState(app.run, app.now).ms ? "Continue" : "Review timer"} onClick={() => app.go("intervals")} />}
    {app.drafts.map(s => <Row key={s.id} title={findRoutine(s).title} note={firstPending(findRoutine(s), s).name + " · " + localDate(s.updated) + " at " + localTime(s.updated)} onClick={() => app.resumeDraft(s)} />)}
    <div className="section-title">
      <h2>All workouts</h2>
      <button className="link" onClick={() => app.go("settings/history")}>Backup</button>
    </div>
    <Recent app={app} />
  </div>;
}

export function Settings({
  app
}: {
  app: Training;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");

  async function backup() {
    const json = backupHistory();
    if (onDevice) {
      setStatus("");
      try {
        await saveNativeBackup(json);
        setStatus("Backup saved.");
      } catch {
        setStatus("Backup not saved. Choose a location in Files to try again.");
      }
      return;
    }
    const url = URL.createObjectURL(new Blob([json], {
      type: "application/json"
    }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "RashFit-history.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function restore(input: File) {
    try {
      const {
        added,
        skipped
      } = restoreHistory(await input.text());
      await flushStorage();
      setStatus(added + " added · " + skipped + " duplicate or invalid records skipped.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to restore history.");
    } finally {
      app.afterRestore();
    }
  }
  return <div className="page settings">
    <Back app={app} />
    <h1 tabIndex={-1}>Settings</h1>
    <h2 className="section">Timers</h2>
    <Sound app={app} />
    <AutoAdvance app={app} />
    <h2 className="section">Offline workouts</h2>
    <Offline />
    <h2 className="section" tabIndex={-1} id="history-backup">Workout history</h2>
    <p className="hint">Back up workouts, unfinished routines, programmes and settings. Restore adds missing items only. Active timers stay on this device.</p>
    <Row title="Save backup" icon={<ArrowDownToLine />} onClick={backup} />
    <Row title="Restore from file" icon={<Upload />} onClick={() => file.current?.click()} />
    <input type="file" aria-label="History backup" ref={file} accept=".json,application/json" hidden onChange={e => {
      const f = e.target.files?.[0];
      if (f) void restore(f);
      e.target.value = "";
    }} />
    <p role="status">{status}</p>
  </div>;
}

export function Days({
  app
}: {
  app: Training;
}) {
  return <div className="page">
    <header>
      <Back app={app} label="Today" />
      <button className="icon" aria-label="History" onClick={() => app.go("history")}><Clock3 /></button>
    </header>
    <h1 tabIndex={-1}>Gym routines</h1>
    <div className="days">
      {workoutData.map(d => {
        const count = app.drafts.filter(s => s.day === d.dayNumber).length;
        return <Row key={d.title} title={d.title} icon={<span className="num">0{d.dayNumber}</span>} note={count ? count + " in progress" : d.muscleGroup} onClick={() => app.go("day/" + d.dayNumber)} />;
      })}
    </div>
  </div>;
}
