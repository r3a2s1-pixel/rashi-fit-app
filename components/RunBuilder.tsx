import { useState } from "react";
import { Bookmark, BookMarked, ChevronLeft, ChevronRight, CircleMinus, CirclePlus, Copy, Ellipsis, Pencil, Play, Plus, Star, Trash2, Volume2, VolumeX } from "lucide-react";
import { Sheet } from "./UI";
import { formatClock, legacyPlan, planPhases, type RunPlan } from "./intervalTimer";
import { idAt, validMinutes } from "./workout";
import { deleteProgramme, defaults, lastPlan, library, matchingProgramme, programme, saveProgramme, type Programme } from "./programmes";
import { AudioSheet, Timeline, displayTime, duration, PhaseIcon } from "./RunUI";
import type { Training } from "./useTraining";
import { HeartButton } from "./HeartMonitor";
import s from "./Running.module.css";

const fields = { warm: "Warm-up", run: "Run", recovery: "Recovery", rounds: "Rounds", cool: "Cool-down" };
type Field = keyof typeof fields;
const keys = Object.keys(fields) as Field[];
const minimum = (k: Field) => k === "run" || k === "rounds" ? 1 : 0;
const maximum = (k: Field) => k === "rounds" ? 99 : 3599;
const step = { warm: 30, run: 15, recovery: 15, rounds: 1, cool: 30 };

function EditValue({ field, current, close, apply }: {
  field: Field | "legacy"; current: number; close: () => void; apply: (v:number) => void;
}) {
  const timed = field !== "rounds" && field !== "legacy";
  const [a, setA] = useState(String(timed ? Math.floor(current / 60) : current));
  const [b, setB] = useState(String(current % 60).padStart(2, "0"));
  const label = field === "legacy" ? "Legacy duration" : fields[field];
  const value = timed ? Number(a) * 60 + Number(b) : Number(a);
  const ok = /^\d+$/.test(a) && (!timed || (/^\d+$/.test(b) && +b < 60)) &&
    (field === "legacy" ? validMinutes(value) : value >= minimum(field) && value <= maximum(field));
  return <Sheet title={label} close={close}>
    <form className={s.editor} onSubmit={e => { e.preventDefault(); if (ok) apply(value); }}>
      <div className={s.numbers}>
        <label>{field === "rounds" ? "Rounds" : "Minutes"}
          <input autoFocus onFocus={e=>e.target.select()} inputMode="numeric" value={a} maxLength={field === "legacy" ? 3 : 2} onChange={e=>setA(e.target.value)} />
        </label>
        {timed && <label>Seconds
          <input onFocus={e=>e.target.select()} inputMode="numeric" value={b} maxLength={2} onChange={e=>setB(e.target.value)} />
        </label>}
      </div>
      <p className="hint" role="status">{field === "legacy" ? "Choose 1 to 240 minutes." : field === "rounds" ? "Choose 1 to 99 rounds." :
        "Use 0–59 minutes and 0–59 seconds. " + (field === "run" ? "Run for at least one second." : "Set both to zero to omit this phase.")}</p>
      <button className="primary" disabled={!ok}>Done</button>
    </form>
  </Sheet>;
}

export function SavePlan({ plan, target, onSaved, close, title = "Save programme" }: {
  plan: RunPlan; target?: string; onSaved: (saved: Programme) => void; close: () => void; title?: string;
}) {
  const [name, setName] = useState(!target && plan.name === defaults.name ? "" : plan.name);
  const [error, setError] = useState("");
  return <Sheet title={title} close={close}>
    <form className={s.editor} onSubmit={e=>{
      e.preventDefault();
      const trimmed = name.trim();
      if (!trimmed) return;
      if (library().some(p=>p.id !== target && p.plan.name.toLowerCase() === trimmed.toLowerCase())) {
        setError("Choose another name. This one is already in use."); return;
      }
      const next = {id: target || "p-" + idAt(Date.now()), plan: {...plan, name: trimmed}};
      if (!saveProgramme(next.id, next.plan)) { setError("Couldn’t save on this device. Check available storage."); return; }
      onSaved(next);
    }}>
      <label>Programme name
        <input autoFocus placeholder="Morning intervals" value={name} maxLength={42} onFocus={e=>e.target.select()} onChange={e=>{setName(e.target.value);setError("");}}/>
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={!name.trim()}>{target ? "Save changes" : "Save programme"}</button>
    </form>
  </Sheet>;
}

function requestedPlan(app:Training, initial:string | undefined) {
  if (validMinutes(Number(initial))) return legacyPlan(Number(initial));
  if (initial?.startsWith("r-")) {
    const r = app.runs.find(r=>r.id===initial.slice(2));
    if (r) return r.detail?.plan ?? legacyPlan(r.durationSeconds/60);
  }
  return programme(initial || "")?.plan;
}

type Panel = Field | "legacy" | "audio" | "save" | "library" | "manage" | "duplicate" | "delete" | "rename" | null;

export function Setup({ app, initial }: {app: Training; initial?: string}) {
  // A recent custom workout populates Custom without changing the default tab.
  const [requested] = useState(() => requestedPlan(app, initial));
  const [first] = useState(() => requested ?? lastPlan());
  const [legacyMode, setLegacyMode] = useState(!requested || !!requested.legacyMinutes);
  const [legacyMinutes, setLegacyMinutes] = useState(first.legacyMinutes ?? 15);
  const legacy = legacyMode ? legacyMinutes : 0;
  const [plan, setPlan] = useState(first.legacyMinutes ? defaults : first);
  const [selected, setSelected] = useState(() => matchingProgramme(plan)?.id);
  const [panel,setPanel] = useState<Panel>(null);
  const [item,setItem] = useState<Programme>();
  const close = () => setPanel(null);
  const current = legacy ? legacyPlan(legacy) : plan;
  const saved = !legacy && selected ? programme(selected) : undefined;
  const link = "intervals/" + (legacy || selected);
  const starred = app.prefs.favorites.includes(link);
  const mode = app.coach.mode;
  const audioName = {beep:"Beeps",both:"Both",voice:"Voice",silent:"Silent"}[mode];
  const [tested,setTested] = useState(false);
  const load = (entry?:Programme) => {
    setPlan(entry?.plan ?? defaults);
    setSelected(entry?.id);
    setLegacyMode(false);
    close();
    window.scrollTo(0,0);
  };
  function update(field: Field, value: number) {
    setPlan({...plan,[field]: value, ...(field==="recovery" && !value ? {finalRecovery:false} : {})});
  }
  function adjust(field:Field, dir:number) {
    const value = plan[field];
    const inc = step[field];
    const result = dir > 0 ? (Math.floor(value / inc)+1)*inc : (Math.ceil(value / inc)-1)*inc;
    update(field, Math.min(maximum(field),Math.max(minimum(field), result)));
  }
  const fav = (key:string) => app.favorite(key);
  return <section className={s.root+" "+s.builder} data-legacy={!!legacy} data-saved={!!saved}>
    <header className={s.nav}>
      <button aria-label="Back" onClick={()=>app.back()}><ChevronLeft/></button>
      <h1 tabIndex={-1}>Running intervals</h1>
      <button aria-label="Saved programmes" onClick={()=>setPanel("library")}><BookMarked size={23}/></button>
    </header>
    <div className={s.tabs}>
      <button aria-pressed={legacyMode} onClick={()=>setLegacyMode(true)}>Legacy</button>
      <button aria-pressed={!legacyMode} onClick={()=>setLegacyMode(false)}>Custom</button>
    </div>
    <div className={s.total}>
      <strong className={duration(current)>=3600 ? s.wide : ""}>{displayTime(duration(current))}</strong>
      {!saved && <span>Total time · {current.rounds} {current.rounds === 1 ? "round" : "rounds"}</span>}
      {saved && <button className={s.selected} onClick={()=>{setItem(saved);setPanel("manage")}}><span>{saved.plan.name}</span><Ellipsis size={18}/></button>}
    </div>
    <Timeline plan={current}/>
    {legacy ? <>
      <div className={s.presets}>
        {[10,15,20].map(m=><button key={m} aria-pressed={legacy===m} onClick={()=>setLegacyMinutes(m)}>{m} min</button>)}
        <button aria-label="Edit legacy duration" aria-pressed={![10,15,20].includes(legacy)} onClick={()=>setPanel("legacy")}>{[10,15,20].includes(legacy) ? "Other" : legacy+" min"}</button>
      </div>
      {planPhases(current).map((phase,i)=><div className={s.line} key={i} data-tone={phase.kind}>
        <PhaseIcon kind={phase.kind} size={21}/><span>{phase.name}</span><small>{phase.pace}</small><b>{formatClock(phase.seconds)}</b>
      </div>)}
    </> : <>
      {keys.map(key=><div className={s.line} key={key} data-tone={key}>
        <PhaseIcon kind={key} /><span>{fields[key]}</span>
        <div className={s.stepper}>
          <button aria-label={"Decrease "+fields[key]} disabled={plan[key] <= minimum(key)} onClick={()=>adjust(key,-1)}><CircleMinus/></button>
          <button aria-label={"Edit "+fields[key]} onClick={()=>setPanel(key)}>{key==="rounds" ? plan[key] : formatClock(plan[key])}</button>
          <button aria-label={"Increase "+fields[key]} disabled={plan[key] >= maximum(key)} onClick={()=>adjust(key,1)}><CirclePlus/></button>
        </div>
      </div>)}
      <button className={"switch "+s.final} role="switch" aria-checked={plan.finalRecovery} disabled={!plan.recovery} onClick={()=>setPlan({...plan,finalRecovery:!plan.finalRecovery})}>Recovery after final round<span/></button>
    </>}
    <HeartButton/>
    <div className={s.audioRow}>
      <button aria-label="Audio settings" onClick={()=>{setPanel("audio");setTested(false);}}>
        {mode==="silent"?<VolumeX/>:<Volume2/>}Audio mode<span>{audioName}<ChevronRight size={15}/></span>
      </button>
      <button className={s.test} aria-label="Test sound" disabled={mode==="silent"} onClick={()=>{app.coach.test();setTested(true);}}>Test</button>
    </div>
    {tested && <p className={s.feedback} role="status">{app.coach.message}</p>}
    <div className={s.foot}>
      <button className={s.cta} onClick={()=>app.startRun(current)}><Play size={20} fill="currentColor"/>Start workout</button>
      {legacy ? <button className={s.outline+" "+s.favourite} aria-label="Favourite legacy plan" aria-pressed={starred} onClick={()=>fav(link)}><Star fill={starred?"currentColor":"none"}/><small>Favourite</small></button> :
      <button className={s.outline} aria-label={saved?"Save changes":"Save programme"} onClick={()=>setPanel("save")}><Bookmark fill={saved && matchingProgramme(plan)?"currentColor":"none"}/><small>{saved?"Update":"Save"}</small></button>}
    </div>
    {panel && (keys.includes(panel as Field) || panel === "legacy") &&
      <EditValue field={panel as Field|"legacy"} current={panel==="legacy"?legacy:plan[panel as Field]} close={close}
        apply={v=>{if(panel==="legacy")setLegacyMinutes(v);else update(panel as Field,v);close();}}/>}
    {panel==="audio" && <AudioSheet app={app} close={close}/>}
    {panel==="save" && <SavePlan plan={plan} target={saved?.id} title={saved ? "Save changes" : "Save programme"}
      close={close} onSaved={entry=>{load(entry);app.notify("Programme saved");}}/>}
    {panel==="library" && <Sheet title="Saved programmes" close={close}>
      <button className="secondary" onClick={()=>load()}><Plus size={20}/>New programme</button>
      {!library().length && <p className="hint">Set your intervals and tap the bookmark next to Start workout to save a programme on this device.</p>}
      {library().map(row=><div className={s.entry} key={row.id}>
        <button onClick={()=>load(row)}>
          {app.prefs.favorites.includes("intervals/"+row.id) && <Star className="accent" fill="currentColor" size={18}/>}
          <span>{row.plan.name}<small>{displayTime(duration(row.plan))} · {row.plan.rounds} {row.plan.rounds===1?"round":"rounds"}</small></span>
        </button>
        <button aria-label={"Manage "+row.plan.name} onClick={()=>{setItem(row);setPanel("manage");}}><Ellipsis/></button>
      </div>)}
    </Sheet>}
    {item && panel==="manage" && <Sheet title={item.plan.name} close={close}>
      <button className={s.choice} onClick={()=>load(item)}><Pencil/>Edit intervals</button>
      <button className={s.choice} onClick={()=>setPanel("rename")}><Bookmark/>Rename</button>
      <button className={s.choice} onClick={()=>setPanel("duplicate")}><Copy/>Duplicate</button>
      <button className={s.choice} onClick={()=>{fav("intervals/"+item.id);close();}}><Star/>{app.prefs.favorites.includes("intervals/"+item.id)?"Remove from favourites":"Save as favourite"}</button>
      <button className={s.choice+" danger"} onClick={()=>setPanel("delete")}><Trash2/>Delete programme</button>
    </Sheet>}
    {item && (panel==="duplicate"||panel==="rename") && <SavePlan close={close}
      title={panel==="rename"?"Rename programme":"Duplicate programme"} target={panel==="rename"?item.id:undefined}
      plan={panel==="rename"?item.plan:{...item.plan,name:item.plan.name.slice(0,35)+" copy"}}
      onSaved={entry=>{load(entry);app.notify("Programme saved");}}/>}
    {item && panel==="delete" && <Sheet title="Delete programme?" close={close}>
      <p className={s.wrap}>Delete “{item.plan.name}” from this device? Your workout history will stay intact.</p>
      <button className="secondary" onClick={close}>Cancel</button>
      <button className="danger" onClick={()=>{
        if (!deleteProgramme(item.id)) { close(); app.notify("Couldn’t delete this programme"); return; }
        if (app.prefs.favorites.includes("intervals/"+item.id)) fav("intervals/"+item.id);
        if (selected===item.id) load(); else close();
        app.notify("Programme deleted");
      }}>Delete programme</button>
    </Sheet>}
  </section>;
}
