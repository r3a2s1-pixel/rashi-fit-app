"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bluetooth, ChevronRight, HeartPulse } from "lucide-react";
import { activate, onDevice } from "./native";
import { monitor, type MonitorState } from "./heartNative";
import { liveBpm } from "./heartWindow";
import { HeartChart } from "./HeartChart";
import { Sheet } from "./UI";
import type { IntervalRecord } from "./intervalTimer";
import s from "./HeartMonitor.module.css";

const messages: Record<MonitorState["state"], string> = {
  idle: "Choose a heart rate monitor to begin.",
  scanning: "Looking for nearby monitors…",
  ready: "Select your monitor.",
  connecting: "Connecting…",
  connected: "Connected",
  reconnecting: "Signal lost. Reconnecting…",
  denied: "Allow Bluetooth for RashFit in iPhone Settings → Privacy & Security → Bluetooth.",
  off: "Turn on Bluetooth in iPhone Settings, then scan again.",
  unsupported: "Bluetooth heart rate is unavailable on this device.",
  error: "Connection failed. Check Heart Rate Broadcast and try again."
};

const failed: MonitorState = {state:"error", devices:[]};

function useMonitor() {
  const [status, setStatus] = useState<MonitorState>({state:"idle", devices:[]});
  const [bpm, setBpm] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    let timeout: number | undefined;
    let revision = 0;
    function receive(data: MonitorState) {
      if (!active) return;
      revision++;
      clearTimeout(timeout);
      const now = Date.now();
      const fresh = liveBpm(data, now);
      setStatus(data);
      setBpm(fresh);
      if (fresh && data.at) timeout = window.setTimeout(() => setBpm(null), data.at + 8000 - now);
    }
    function refresh() {
      const before = revision;
      void monitor.status().then(data => { if (revision === before) receive(data); },
        () => { if (revision === before) receive(failed); });
    }
    const listener = monitor.addListener("state", receive);
    void listener.then(() => { if (active) refresh(); }, () => receive(failed));
    window.addEventListener(activate, refresh);
    return () => {
      active = false;
      clearTimeout(timeout);
      window.removeEventListener(activate, refresh);
      void listener.then(sub => sub.remove()).catch(() => {});
    };
  }, []);
  const act = (job: Promise<void>) => void job.catch(() => { setStatus(failed); setBpm(null); });
  return {status, bpm, act};
}

type ToggleProps = {live?: boolean; paused?: boolean};
export function HeartButton(props: ToggleProps) {
  return onDevice ? <ConnectedControl {...props}/> : null;
}

function ConnectedControl({live, paused}: ToggleProps) {
  const [open,setOpen] = useState(false);
  const {status,bpm,act} = useMonitor();
  const {state,devices,name,error} = status;
  const connected = state === "connected";
  const pending = state === "connecting" || state === "reconnecting";
  const searching = state === "scanning";
  const picking = searching || state === "ready";
  const label = bpm ? bpm+" bpm" : connected ? "No signal" : pending || searching ? "Searching" :
    state === "idle" ? "Connect WHOOP" : "Check sensor";
  function close() {
    if (picking) act(monitor.disconnect());
    setOpen(false);
  }
  const hint = state === "ready" && devices.length === 0 ? "No monitors found. Check your strap and try again." :
    connected && !bpm ? "Waiting for a fresh reading. Check strap contact and Heart Rate Broadcast." :
    messages[state];
  return <>
    <button type="button" className={live ? s.live : s.row} data-monitor="" data-heart-live={live ? "" : undefined}
      aria-label={"Heart rate, "+label} onClick={()=>setOpen(true)}>
      <HeartPulse aria-hidden size={live ? 19 : 21}/>
      {live ? <>{bpm ? <>{bpm} <small>bpm</small></> : state==="idle" ? "HR" : "—"}</> :
        <>Heart rate<span>{label}</span><ChevronRight size={16}/></>}
    </button>
    {open && createPortal(<Sheet title="Heart rate" close={close}>
      {connected && <div className={s.reading}><HeartPulse size={26}/>{bpm ?? "—"} <small>bpm</small></div>}
      {!!name && (connected || pending) && <b className={s.name}>{name}</b>}
      <p role="status" className="hint">{error || hint}</p>
      {connected || pending ? <>
        <p className="hint">{paused ? "Recording is paused." : live ? "Only active workout time is recorded." : "Recording starts after the workout countdown."} Readings stay on this iPhone and are excluded from exported backups.</p>
        <button className="primary" onClick={close}>{live ? "Back to workout" : "Done"}</button>
        <button className="secondary" onClick={()=>act(monitor.disconnect())}>Disconnect</button>
      </> : <>
        <p className="hint">In WHOOP, tap the device icon on Home. In Device Settings, turn on Heart Rate Broadcast. Wear your strap and keep it nearby.</p>
        {picking && devices.map(device=><button className={s.device} key={device.id}
          onClick={()=>act(monitor.connect({id:device.id}))}>
          <Bluetooth size={20}/><span>{device.name || "Heart rate monitor"}</span><small>{device.id.slice(-4)}</small><ChevronRight size={16}/>
        </button>)}
        {searching ? <button className="secondary" onClick={close}>Cancel scan</button> :
          <button className="primary" onClick={()=>act(monitor.scan())}><Bluetooth size={20}/>{state==="idle" ? "Scan for monitors" : "Scan again"}</button>}
        <p className="hint">Choose only your own device. RashFit saves heart rate with active intervals on this iPhone. You can run without connecting.</p>
      </>}
    </Sheet>,document.body)}
  </>;
}

export function HeartHistory({record, pending}: {record:IntervalRecord; pending:boolean}) {
  const [samples,setSamples] = useState<[number,number][]>([]);
  const [error,setError] = useState("");
  const [confirm,setConfirm] = useState(false);
  const id = record.id;
  useEffect(() => {
    if (!onDevice) return;
    let active = true;
    void monitor.history({id}).then(data => { if (active) setSamples(data.samples); },
      () => { if (active) setError("Couldn’t load this workout’s heart rate."); });
    return () => { active = false; };
  }, [id,pending]);
  function remove() {
    setConfirm(false);
    void monitor.discard({id}).then(() => { setSamples([]); setError(""); },
      () => setError("Couldn’t delete this workout’s heart rate."));
  }
  if (!onDevice) return null;
  return <>
    <HeartChart samples={samples} elapsedMs={record.detail?.elapsedMs ?? record.durationSeconds*1000}
      remove={pending ? undefined : ()=>setConfirm(true)}/>
    {error && <p role="status" className="hint">{error}</p>}
    {confirm && <Sheet title="Delete heart rate?" close={()=>setConfirm(false)}>
      <p className="hint">Permanently delete the readings for this workout on this iPhone? The interval summary will stay in History.</p>
      <button className="secondary" onClick={()=>setConfirm(false)}>Cancel</button>
      <button className="danger" onClick={remove}>Delete heart rate</button>
    </Sheet>}
  </>;
}
