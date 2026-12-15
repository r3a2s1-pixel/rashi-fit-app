import { useRef, useState } from "react";
import { Check, ChevronLeft, Ellipsis, Pause, Play, Square, Volume2, VolumeX } from "lucide-react";
import { makePhases, formatClock, type IntervalRecord, type TimerSession } from "./intervalTimer";
import { localDate, localTime, runState, validMinutes } from "./workout";
import { Back, Sheet, Sound, StarButton } from "./UI";
import type { Training } from "./useTraining";

function Plan({
  minutes
}: {
  minutes: number;
}) {
  const phases = makePhases(minutes);
  const total = (kind: string) => phases.filter(x => x.kind === kind).reduce((a, x) => a + x.seconds, 0);
  return <section className="plan">
    <div className="totals">
      <strong className="accent">{formatClock(total("run"))} running</strong>
      <strong className="blue">{formatClock(total("recovery"))} recovery</strong>
    </div>
    <div className="timeline">
      {phases.map(x => <span key={x.name} data-kind={x.kind} style={{
        flex: x.seconds
      }} />)}
    </div>
    {phases.map(x => <div className="phase" key={x.name} data-kind={x.kind}>
      <span />
      {x.name}
      <small>{x.pace}</small>
      <b>{formatClock(x.seconds)}</b>
    </div>)}
  </section>;
}

export function Setup({
  app,
  initial
}: {
  app: Training;
  initial: string;
}) {
  const [duration, setDuration] = useState(validMinutes(+initial) ? initial : "15");
  const [error, setError] = useState(false);
  const [custom, setCustom] = useState(![10, 15, 20].includes(Number(initial)) && validMinutes(Number(initial)));
  const input = useRef<HTMLInputElement>(null);
  const minutes = Number(duration);
  const valid = validMinutes(minutes) && /^\d+$/.test(duration);

  function choose(value: string) {
    setDuration(value);
    setError(false);
  }
  return <div className="page setup">
    <header><Back app={app} />{valid && <StarButton app={app} item={"intervals/" + minutes} />}</header>
    <h1 tabIndex={-1}>Running intervals</h1>
    <form onSubmit={e => {
      e.preventDefault();
      if (valid) app.startRun(minutes); else {
        setError(true);
        input.current?.focus();
      }
    }}>
      <div className="choices">
        {[10, 15, 20].map(m => <button key={m} type="button" aria-pressed={!custom && minutes === m} onClick={() => {
          setCustom(false);
          choose(String(m));
        }}>{m} min</button>)}
        <label className={custom ? "manual" : ""}>
          <input ref={input} aria-label="Custom duration in minutes" aria-invalid={error} placeholder="Custom" value={custom ? duration : ""} inputMode="numeric" onFocus={e => { if (!custom) { setCustom(true); choose(""); } e.target.select(); }} onChange={e => {
            setCustom(true);
            choose(e.currentTarget.value);
          }} />
          {custom && duration ? " min" : ""}
        </label>
      </div>
      {error && <p role="alert">Enter a whole number from 1 to 240.</p>}
      {valid ? <Plan minutes={minutes} /> : <div className="empty">Choose a duration to see your training plan.</div>}
      <div className="start-run">
        <button className="primary" type="submit">
          <Play fill="currentColor" size={18} />
          {valid ? "Start " + minutes + (minutes === 1 ? " minute" : " minutes") : "Start intervals"}
        </button>
      </div>
    </form>
    <Sound app={app} />
  </div>;
}

const ticks = <g className="ticks">
  {Array.from({ length: 120 }, (_, i) =>
    <path key={i} d="M160 4 V16" transform={"rotate(" + i * 3 + " 160 160)"} />
  )}
</g>;

export function ActiveRun({
  app,
  run
}: {
  app: Training;
  run: TimerSession;
}) {
  const [sheet, setSheet] = useState<"end" | "settings" | null>(null);
  const resumeAfter = useRef(false);
  const state = runState(run, app.now);
  const {
    playing,
    phase,
    next,
    secondsLeft,
    ms
  } = state;
  const close = () => setSheet(null);
  const signals = app.signals;
  const done = ms === 0;

  function ask() {
    resumeAfter.current = playing;
    if (playing) app.toggleRun();
    setSheet("end");
  }

  function keep() {
    if (resumeAfter.current && !playing && !done) app.toggleRun();
    close();
  }
  const progress = 1 - secondsLeft / phase.seconds;
  return <article className="active-run" data-kind={done ? "cool" : phase.kind}>
    <header>
      <button className="icon" aria-label="Back" onClick={() => app.back()}><ChevronLeft /></button>
      <h1 tabIndex={-1}>Running intervals</h1>
      <button className="icon" aria-label="Timer settings" onClick={() => setSheet("settings")}>
        <Ellipsis />
      </button>
    </header>
    <div className="ring">
      <svg key={phase.name} viewBox="0 0 320 320" aria-hidden="true">
        {ticks}
        <circle className="elapsed" cx="160" cy="160" r="150" pathLength="1" strokeDasharray={progress + " 1"} />
        <circle className="dot" cx="160" cy="10" r="6" transform={"rotate(" + progress * 360 + " 160 160)"} />
      </svg>
      <div className="dial">
        <span className="phase-label" role="status" aria-atomic="true">
          <span key={phase.name}>{done ? "Timer ended" : phase.name + (playing ? "" : " · Paused")}</span>
        </span>
        <strong role="timer" className={secondsLeft >= 600 ? "long" : ""}>{formatClock(secondsLeft)}</strong>
        <p>{done ? run.minutes + " min session" : phase.pace}</p>
      </div>
    </div>
    <div className="remaining">
      {done ? <strong>Did you finish this run?</strong> : <>
        <strong>{next ? "Next · " + next.name + " · " + formatClock(next.seconds) : "Last phase"}</strong>
        <small>{formatClock(Math.ceil(ms / 1000))} left · Phase {state.index + 1} of {makePhases(run.minutes).length}</small>
      </>}
    </div>
    <div className="run-actions">
      {done ? <><button className="primary" onClick={() => app.endRun(true)}><Check />Save workout</button><button className="danger" onClick={ask}>Discard</button></> : <>
        <button className="audio" aria-label="Sound settings" onClick={() => setSheet("settings")}>
          {signals.ready ? <Volume2 /> : <VolumeX />}
          {!signals.enabled ? "Muted" : signals.ready ? "Ready" : "Sound"}
        </button>
        <button className="play" aria-label={playing ? "Pause" : "Resume"} onClick={app.toggleRun}>
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <button className="end" onClick={ask}><Square fill="currentColor" size={18} />End</button></>}
    </div>
    {sheet === "settings" && <Sheet title="Timer settings" close={close}><Sound app={app} /><Plan minutes={run.minutes} /></Sheet>}
    {sheet === "end" && <Sheet title="Discard this run?" close={keep}>
      <p>{done ? "The timer has ended." : "Your timer is paused."} Discarding removes this session without saving it to history.</p>
      <button className="secondary" onClick={keep}>Keep session</button>
      <button className="danger" onClick={() => app.endRun(false)}>Discard session</button>
    </Sheet>}
  </article>;
}

export function RunSummary({
  app,
  record
}: {
  app: Training;
  record: IntervalRecord;
}) {
  const min = record.durationSeconds / 60;
  return <div className="page">
    <Back app={app} to="history" />
    <div className="finish"><Check size={36} /></div>
    <h1 tabIndex={-1}>Intervals complete</h1>
    <p className="subtitle">{localDate(record.completedAt)} · {localTime(record.completedAt)}</p>
    <div className="section-title">
      <h2>{min} {min === 1 ? "minute" : "minutes"} · {record.rounds} {record.rounds === 1 ? "round" : "rounds"}</h2>
      <StarButton app={app} item={"intervals/" + min} />
    </div>
    <Plan minutes={min} />
    <div className="actions">
      <button className="secondary" onClick={() => app.go("intervals/" + min)}>Repeat plan</button>
      <button className="primary" onClick={() => app.go("today")}>Today</button>
    </div>
  </div>;
}
