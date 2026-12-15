"use client";

import { useMemo, useState } from "react";
import { ChevronDown, HeartPulse } from "lucide-react";
import { heartMetrics } from "./heartMetrics";
import { displayTime } from "./RunUI";
import s from "./HeartChart.module.css";

export function HeartChart({ samples, elapsedMs, remove }: { samples: [number, number][]; elapsedMs: number; remove?: () => void }) {
  const stats = useMemo(() => heartMetrics(samples, elapsedMs), [samples, elapsedMs]);
  const [cursor, setCursor] = useState<number | null>(null);
  if (!stats) return null;

  const { seconds, readings, average, min, peak, peakAt, top, bottom, path } = stats;
  const second = cursor !== null && cursor < seconds ? cursor : peakAt;
  const bpm = readings.get(second);
  const value = bpm === undefined ? "No reading" : bpm + " bpm";
  const time = displayTime(second);
  return <details className={s.chart}>
    <summary>
      <HeartPulse size={21} aria-hidden />
      <span>Heart rate</span>
      <span className={s.average}>Avg <b>{average}</b> bpm</span>
      <ChevronDown size={19} aria-hidden />
    </summary>
    <div className={s.values}>
      <span>Min <b>{min}</b></span>
      <span>Peak <b>{peak}</b></span>
      <span>{time} · <b>{value}</b></span>
    </div>
    <div className={s.graph}>
      <div className={s.axis} aria-hidden>
        <span>{top}</span>
        <span>{(top + bottom) / 2}</span>
        <span>{bottom}</span>
      </div>
      <div className={s.plot}>
        <svg viewBox={`0 0 ${seconds} ${top - bottom}`} preserveAspectRatio="none" aria-hidden>
          <path d={path} fill="none" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke"
            strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className={s.cursor} style={{left: 100 * second / seconds + "%"}} aria-hidden>
          {bpm !== undefined && <i style={{top: 100 * (top - bpm) / (top - bottom) + "%"}}/>}
        </div>
        {seconds > 1 && <input type="range" min={0} max={seconds - 1} value={second}
          aria-label="Heart rate by active time" aria-valuetext={time + ", " + value}
          style={{width: 100 * (seconds - 1) / seconds + "%"}}
          onChange={event => setCursor(event.currentTarget.valueAsNumber)} />}
      </div>
      <div className={s.times}><span>0:00</span>Active time<span>{displayTime(seconds)}</span></div>
    </div>
    <p>{readings.size.toLocaleString()} of {seconds.toLocaleString()} seconds recorded</p>
    {remove && <button className="link" onClick={remove}>Delete heart rate</button>}
  </details>;
}
