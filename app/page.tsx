"use client";

import { workoutData } from "@/data/workoutData";
import { useTraining, type Training } from "@/components/useTraining";
import { Home, Days, Favorites, History, Settings, Tabs } from "@/components/Home";
import { Day, Move, RoutineList, Summary } from "@/components/Gym";
import { ActiveRun, RunSummary, Setup } from "@/components/Running";
import { forMove, routines } from "@/components/workout";
import { useEffect, useState } from "react";
import { prepareStorage } from "@/components/storage";
import { observeApplication } from "@/components/native";

function Screen({
  app
}: {
  app: Training;
}) {
  const [name, id] = app.path.split("/");
  switch (name) {
    case "today":
      return <Home app={app} />;
    case "gym":
      return <Days app={app} />;
    case "favorites":
      return <Favorites app={app} />;
    case "history":
      return <History app={app} />;
    case "settings":
      return <Settings app={app} />;
    case "day":
      {
        const day = workoutData.find(d => d.dayNumber === Number(id));
        if (day) return <Day app={app} day={day} />;
        break;
      }
    case "routine":
      {
        const r = routines.find(r => r.path === app.path);
        if (r) return <RoutineList app={app} r={r} />;
        break;
      }
    case "move":
      {
        const r = forMove(id);
        const x = r?.list.find(x => x.id === id);
        if (r && x) return <Move key={x.id} app={app} r={r} x={x} />;
        break;
      }
    case "summary":
      {
        const s = app.emptyResult?.id === id ? app.emptyResult : app.records.find(s => s.id === id);
        if (s) return s.finished ? <Summary app={app} s={s} /> : <RoutineList app={app} r={routines.find(r => r.day.dayNumber === s.day && r.block === s.block)!} />;
        break;
      }
    case "intervals":
      return app.run ? <ActiveRun app={app} run={app.run} /> : <Setup app={app} initial={id} />;
    case "run":
      {
        const record = app.runs.find(r => r.id === id);
        if (record) return <RunSummary app={app} record={record} />;
        break;
      }
  }
  return <div className="page">
    <h1 tabIndex={-1}>Workout unavailable</h1>
    <button className="primary" onClick={() => app.go("today", true)}>Today</button>
  </div>;
}

export default function Page() {
  const [ready, setReady] = useState(process.env.NEXT_PUBLIC_RASHFIT_IOS !== "1");
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_RASHFIT_IOS !== "1") return;
    let mounted = true;
    const stop = observeApplication();
    void prepareStorage().then(() => { if (mounted) setReady(true); });
    return () => { mounted = false; stop(); };
  }, []);
  return ready ? <Workout /> : <main className="loading" role="status">RashFit</main>;
}

function Workout() {
  const app = useTraining();
  const tabs = ["today", "favorites", "history"].includes(app.path);
  if (!app.path) return <main className="loading" role="status">RashFit</main>;
  return <main>
    <div key={app.path} className="enter"><Screen app={app} /></div>
    {tabs && <Tabs app={app} />}
    {(app.toast || app.temporary) && <div className="toast" role="status">
      {app.toast || "Storage unavailable · Back up this visit before leaving"}
    </div>}
  </main>;
}
