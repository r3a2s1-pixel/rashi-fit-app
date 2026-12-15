import { useState } from "react";
import { AudioLines, Bell, Check, Flag, Flame, Headphones, RefreshCw, Repeat2, Volume2, VolumeX } from "lucide-react";
import { formatClock, planPhases, type RunPlan, type Phase } from "./intervalTimer";
import type { Training } from "./useTraining";
import { Sheet } from "./UI";
import s from "./Running.module.css";

export type Kind = Phase["kind"];
export const phaseNames = { warm: "Warm-up", run: "Running", recovery: "Recovery", cool: "Cool-down" };
export const audioModes = { beep: "Beeps only", voice: "Voice guidance", both: "Voice and beeps", silent: "Silent" };

export function displayTime(sec: number) {
  if (sec < 3600) return formatClock(sec);
  return Math.floor(sec / 3600) + ":" + formatClock(sec % 3600).padStart(5, "0");
}

export function duration(plan: RunPlan) {
  return planPhases(plan).reduce((sum, p) => sum + p.seconds, 0);
}

export function PhaseIcon({ kind, size = 23 }: {kind: Kind | "rounds"; size?: number}) {
  if (kind === "run") return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="18.5" cy="4.5" r="2.5" fill="currentColor" stroke="none" />
    <path d="M6 11l4-4 6 3-4 7 6 2-1 6m-6-6-3 4H2m14-13 3 4 6-2" />
  </svg>;
  const Icon = { warm: Flame, recovery: RefreshCw, cool: Flag, rounds: Repeat2 }[kind];
  return <Icon aria-hidden size={size} strokeWidth={2.4} />;
}

export function Timeline({ plan, inspect = true }: {plan: RunPlan; inspect?: boolean}) {
  const [open, setOpen] = useState(false);
  const phases = planPhases(plan);
  const many = phases.length > 36;
  const chart = <span className={s.bars} aria-hidden style={{ gap: many ? 0 : phases.length > 20 ? 1 : 3 }}>
    {phases.map((phase, i) =>
      <span key={i} data-tone={phase.kind} style={{ flex: phase.seconds, minWidth: many ? 1 : 3 }} />
    )}
  </span>;
  if (!inspect) return chart;
  return <>
    <button type="button" className={s.chart} aria-label="View interval timeline" onClick={() => setOpen(true)}>{chart}</button>
    {open && <Sheet title="Workout timeline" close={() => setOpen(false)}>
      <div className={s.palette}>
        <div className={s.planName}>{plan.name} · {displayTime(duration(plan))}</div>
        {phases.map((phase,i) => <div className={s.line} key={i} data-tone={phase.kind}>
          <PhaseIcon kind={phase.kind} /><span>{phase.name}</span>
          {plan.legacyMinutes && phase.pace && <small>{phase.pace}</small>}<b>{formatClock(phase.seconds)}</b>
        </div>)}
      </div>
    </Sheet>}
  </>;
}

export function AudioSheet({ app, close }: {app: Training;close: () => void}) {
  const c = app.coach;
  const icons = { beep: Bell, voice: AudioLines, both: Headphones, silent: VolumeX };
  return <Sheet title="Audio settings" close={close}>
    <div className={s.palette}>
      {(Object.keys(audioModes) as Array<keyof typeof audioModes>).map(k => {
        const Icon = icons[k];
        return <button key={k} className={s.line} aria-pressed={c.mode === k} onClick={() => c.setMode(k)}>
          <Icon size={21}/><span>{audioModes[k]}</span>{c.mode === k && <Check size={22} />}
        </button>;
      })}
    </div>
    <button className="primary" disabled={c.mode === "silent"} onClick={c.test}><Volume2 size={20}/>Test sound</button>
    {c.message && <p role="status" className="hint">{c.message}</p>}
    <p className="hint">Choose your AirPods or speaker in Control Centre. iOS may lower or pause music during cues.</p>
    <p className="hint">Keep RashFit open and unlocked. Calls, app switches and locking can silence cues. The clock keeps counting. Test sound again when you return.</p>
    {app.runScreen !== "idle" && <p className="hint">{app.runScreen === "awake" ? "Screen staying awake" : app.runScreen === "requesting" ? "Requesting screen wake lock" : "Screen may lock"}</p>}
  </Sheet>;
}
