import { useState } from "react";
import { CheckCircle2, ChevronLeft, CircleCheck, Clock3, FastForward, Flag, Pause, Play, RotateCcw, Square, Star, Volume2, VolumeX } from "lucide-react";
import { formatClock, legacyPlan, makeRecord, runSnapshot, type IntervalRecord, type TimerSession } from "./intervalTimer";
import { localDate, localTime } from "./workout";
import { matchingProgramme } from "./programmes";
import { AudioSheet, displayTime, phaseNames, PhaseIcon, Timeline } from "./RunUI";
import { SavePlan } from "./RunBuilder";
import { Sheet } from "./UI";
import type { Training } from "./useTraining";
import s from "./Running.module.css";
import { HeartButton, HeartHistory } from "./HeartMonitor";

export { Setup } from "./RunBuilder";

const ticks = Array.from({length: 60}, (_, i) =>
  <path key={i} d={i%5 === 0 ? "M160 26v12" : "M160 26v6"} transform={"rotate("+i*6+" 160 160)"} />
);

function Dial({state}: {state:ReturnType<typeof runSnapshot>}) {
  const {phase, playing, preparing, secondsLeft, phaseMs, index} = state;
  const progress = 1 - phaseMs/(phase.seconds*1000);
  const label = preparing ? "Get ready" : phaseNames[phase.kind];
  return <div className={s.clockSpace}>
    <div className={s.dial}>
      <svg viewBox="0 0 320 320" aria-hidden="true">
        <g className={s.ticks}>{ticks}</g>
        <circle className={s.track} r="149" cx="160" cy="160" />
        <g key={index}>
          <circle className={s.arc} r="149" cx="160" cy="160" transform="rotate(-90 160 160)" pathLength="1" style={{strokeDashoffset:1-progress}}/>
          <circle className={s.tip} cx="160" cy="11" r="6.5" style={{transform:"rotate("+progress*360+"deg)"}}/>
        </g>
      </svg>
      <div className={s.inside}>
        {playing ? <PhaseIcon kind={phase.kind} size={36}/> : <Pause fill="currentColor"/>}
        <span role="status">{playing ? label : "Paused"}</span>
        <strong role="timer" className={secondsLeft>=600?s.long:""}>{formatClock(secondsLeft)}</strong>
        {!playing ? <small>{label}</small> : state.plan.legacyMinutes && !preparing ? <small>{phase.pace}</small> : null}
      </div>
    </div>
  </div>;
}

export function ActiveRun({app,run}:{app:Training;run:TimerSession}) {
  const [sheet, setSheet] = useState<"end"|"audio"|null>(null);
  const [resumeAfter,setResumeAfter] = useState(false);
  const state = runSnapshot(run,app.now);
  const {playing,phase,next,round,plan,preparing} = state;
  const remaining = preparing ? state.totalMs : state.ms;
  const progress = state.elapsedMs/(state.elapsedMs+remaining);
  const remainingText = displayTime(Math.ceil(remaining/1000));
  const elapsedText = displayTime(Math.floor(state.elapsedMs/1000));
  const coach = app.coach;
  const close = () => setSheet(null);
  const control = app.controlRun;
  function ask() {
    setResumeAfter(playing);
    if (playing) control("pause");
    setSheet("end");
  }
  function keep() {
    if (resumeAfter && !playing) control("resume");
    close();
  }
  if (state.done) return <Results app={app} record={makeRecord(run,run.deadline ?? app.now)} pending/>;
  const warn = playing && (app.runScreen === "unavailable" || (coach.mode !== "silent" && !coach.ready && !preparing));
  return <article className={s.live} data-tone={playing ? phase.kind : "paused"}>
    <header className={s.nav}>
      <button aria-label="Back" onClick={()=>app.back()}><ChevronLeft/></button>
      <h1 tabIndex={-1}>{round ? "Round "+round+" of "+plan.rounds : plan.rounds+" "+(plan.rounds===1?"round":"rounds")}</h1>
      <HeartButton live paused={!playing}/>
      <button aria-label="Audio settings" className={warn?s.warning:""} title={warn?"Check sound and screen settings":"Audio settings"} onClick={()=>setSheet("audio")}>
        {coach.mode==="silent"?<VolumeX/>:<Volume2/>}
      </button>
    </header>
    <div className={s.totals}>
      <div><b>{elapsedText}</b><span>Elapsed</span></div>
      <div className={s.meter} role="progressbar" aria-label="Workout progress" aria-valuenow={Math.floor(progress*100)}>
        <span style={{width:progress*100+"%"}}/>
      </div>
      <div><b>{remainingText}</b><span>Remaining</span></div>
    </div>
    <Dial state={state}/>
    <div className={s.next} data-tone={next?.kind ?? "cool"}>
      {next ? <><small>Next</small><PhaseIcon kind={next.kind}/>{phaseNames[next.kind]} <b>{formatClock(next.seconds)}</b></> :
        <><Flag size={22}/>Last interval</>}
    </div>
    <div className={s.controls}>
      <button aria-label="Restart interval" onClick={()=>control("restart")}><span><RotateCcw/></span>Restart</button>
      <button aria-label="Remove 10 seconds" disabled={preparing || state.phaseMs<11000} onClick={()=>control("subtract")}><span>−10</span>Seconds</button>
      <button aria-label="Add 10 seconds" disabled={preparing || phase.seconds>3589} onClick={()=>control("add")}><span>+10</span>Seconds</button>
      <button aria-label="Skip interval" onClick={()=>control("skip")}><span><FastForward/></span>Skip</button>
    </div>
    <div className={s.foot}>
      <button className={s.cta} onClick={()=>control(playing?"pause":"resume")}>
        {playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}{playing?"Pause":"Resume"}
      </button>
      <button className={s.outline+" "+s.end} aria-label="End workout" onClick={ask}><Square size={17} fill="currentColor"/>End</button>
    </div>
    {sheet==="audio" && <AudioSheet app={app} close={close}/>}
    {sheet==="end" && <Sheet title="End workout?" close={keep}>
      <p className="hint">The timer is paused. {state.elapsedMs ? "Save the time you’ve completed or discard this session." : "No workout time has been recorded yet."}</p>
      <button className="secondary" onClick={keep}>{resumeAfter ? "Keep running":"Keep paused"}</button>
      {state.elapsedMs>0 && <button className="primary" onClick={()=>app.endRun(true)}>End and save</button>}
      <button className="danger" onClick={()=>app.endRun(false)}>Discard workout</button>
    </Sheet>}
  </article>;
}

function Results({app,record,pending=false}:{app:Training;record:IntervalRecord;pending?:boolean}) {
  const [panel,setPanel] = useState<"save"|"discard"|null>(null);
  const detail = record.detail;
  const plan = detail?.plan ?? legacyPlan(record.durationSeconds / 60);
  const match = matchingProgramme(plan);
  const key = plan.legacyMinutes ? "intervals/"+plan.legacyMinutes : match ? "intervals/"+match.id : "";
  const starred = key !== "" && app.prefs.favorites.includes(key);
  const complete = !detail || detail.percent === 100;
  const close = ()=>setPanel(null);
  const timed = (ms:number) => ms>0 && ms<1000 ? "<1 s" : displayTime(Math.round(ms/1000));
  const empty = record.durationSeconds===0;
  const repeat = () => {
    if (pending) return app.endRun(true,true);
    if (app.run) { app.notify("Finish your current intervals first."); return; }
    app.go("intervals/r-"+record.id);
  };
  const easyMs = detail && detail.elapsedMs - detail.runMs - detail.recoveryMs;
  const easyLabel = plan.warm && plan.cool ? "Warm-up + cool-down" : plan.warm ? "Warm-up" : "Cool-down";
  const metrics = detail ? [
    [<PhaseIcon key="run" kind="run"/>,"Run time",timed(detail.runMs),"run"],
    [<PhaseIcon key="recovery" kind="recovery"/>,"Recovery",timed(detail.recoveryMs),"recovery"],
    ...(easyMs ? [[<PhaseIcon key="warm" kind={plan.warm?"warm":"cool"}/>,easyLabel,timed(easyMs),plan.warm?"warm":"cool"] as const] : []),
    [<PhaseIcon key="rounds" kind="rounds"/>,"Rounds completed",detail.roundsDone+" / "+plan.rounds,"rounds"],
    [<FastForward key="skip" size={22}/>,"Intervals skipped",detail.skipped,""],
    [<Pause key="pause" size={22}/>,"Paused",timed(detail.pausedMs),""],
    [<CircleCheck key="complete" size={23}/>,"Completion",detail.percent+"%","cool"]
  ] as const : null;
  return <div className={s.root+" "+s.results} data-review={pending}>
    <header className={s.nav}>
      <button aria-label="Back" onClick={()=>app.back("history")}><ChevronLeft/></button>
      <span>{pending ? "Review · Not yet saved" : localDate(record.completedAt)+" · "+localTime(record.completedAt)}</span>
      <span/>
    </header>
    <div className={s.resultTop}>
      {complete ? <CheckCircle2/> : <Clock3/>}
      <h1 tabIndex={-1}>{complete?"Workout complete":"Workout summary"}</h1>
      <strong>{detail?timed(detail.elapsedMs):displayTime(record.durationSeconds)}</strong>
      <small>Active time · {plan.name}</small>
    </div>
    <Timeline plan={plan}/>
    {metrics ? metrics.map(([icon,name,value,kind])=>
      <div className={s.line} key={name} data-tone={kind}>{icon}<span>{name}</span><b>{value}</b></div>
    ) : <p className="hint">{record.rounds} {record.rounds===1?"round":"rounds"} · This older session only recorded the total time and rounds. Tap the chart to see the original plan.</p>}
    {panel==="discard" && <Sheet title="Discard workout?" close={close}>
      <p className="hint">This session won’t appear in history.</p>
      <button className="secondary" onClick={close}>Keep workout</button>
      <button className="danger" onClick={()=>app.endRun(false)}>Discard workout</button>
    </Sheet>}
    {panel==="save" && <SavePlan plan={plan} title="Save as favourite" close={close} onSaved={row=>{app.favorite("intervals/"+row.id);close();}}/>}
    <HeartHistory key={record.id} record={record} pending={pending}/>
    <div className={s.resultBottom}>
      {pending && <div className={s.review}>
        <button className="danger" onClick={()=>setPanel("discard")}>Discard</button>
        {!empty && <button className="link" onClick={repeat}><RotateCcw size={17}/>Save &amp; repeat</button>}
      </div>}
      <div className={s.foot}>
        {pending ? empty ? <button className={s.cta} onClick={()=>app.endRun(false)}>Back to builder</button> :
          <button className={s.cta} onClick={()=>app.endRun(true)}>Save workout</button> :
          <button className={s.cta} onClick={repeat}><RotateCcw size={21}/>Repeat workout</button>}
        <button aria-label={starred?"Remove from favourites":"Save as favourite"} aria-pressed={starred} className={s.outline+" "+s.favourite}
          onClick={()=>key?app.favorite(key):setPanel("save")}><Star fill={starred?"currentColor":"none"}/><small>Favourite</small></button>
      </div>
    </div>
  </div>;
}
export function RunSummary({app,record}:{app:Training;record:IntervalRecord}) {
  return <Results app={app} record={record}/>;
}
