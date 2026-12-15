import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { ArrowUpRight, ChevronLeft, ChevronRight, Star, X, Volume2, VolumeX, Smartphone } from "lucide-react";
import { favoriteTitle, illustration, thumbSrc } from "./workout";
import type { Exercise } from "../data/workoutData";
import type { Training } from "./useTraining";

export function Back({
  app,
  label = "Back",
  to = "today"
}: {
  app: Training;
  label?: string;
  to?: string;
}) {
  return <button className="back" onClick={() => app.back(to)} aria-label={label === "Back" ? label : "Back to " + label}>
    <ChevronLeft />
    {label}
  </button>;
}

export function StarButton({
  app,
  item
}: {
  app: Training;
  item: string;
}) {
  const saved = app.prefs.favorites.includes(item);
  return <button className={"icon" + (saved ? " saved" : "")} aria-label={(saved ? "Remove from favorites" : "Add to favorites") + " · " + favoriteTitle(item)} aria-pressed={saved} onClick={() => app.favorite(item)}>
    <Star size={22} fill={saved ? "currentColor" : "none"} />
  </button>;
}

export function Thumb({
  x
}: {
  x: Exercise;
}) {
  const [failed, setFailed] = useState(false);
  return <span className="thumb">
    {failed ? <ArrowUpRight /> : <Image src={thumbSrc(illustration(x))} unoptimized width={58} height={58} alt="" onError={() => setFailed(true)} />}
  </span>;
}

export function Row({
  title,
  note,
  icon,
  end,
  onClick,
  kind = ""
}: {
  title: string;
  note?: ReactNode;
  icon?: ReactNode;
  end?: ReactNode;
  onClick: () => void;
  kind?: string;
}) {
  return <button className={"row " + kind} onClick={onClick}>
    {icon}
    <span className="row-title">{title}{note && <small>{note}</small>}</span>
    {end ?? <ChevronRight size={19} className="chev" />}
  </button>;
}

export function Sheet({
  title,
  children,
  close
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog aria-label={title} ref={ref} onCancel={e => {
    e.preventDefault();
    close();
  }} onClick={e => {
    if (e.target === ref.current) close();
  }}>
    <div className="sheet">
      <header>
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}><X /></button>
      </header>
      {children}
    </div>
  </dialog>;
}

export function Sound({
  app
}: {
  app: Training;
}) {
  const s = app.signals;
  return <div className="sound">
    <button className="switch" role="switch" aria-checked={s.enabled && s.supported} disabled={!s.supported} onClick={s.toggle}>
      Sound cues <span />
    </button>
    <div className="flexline">
      <div className="meta" role="status">
        {s.enabled && s.supported ? <Volume2 size={18} /> : <VolumeX size={18} />}
        {!s.supported ? "Unavailable" : !s.enabled ? "Off" : s.ready ? "Ready" : s.screen === "idle" ? "Activates on start" : "Tap Test sound"}
      </div>
      {s.supported && <button className="link" onClick={s.test}>{s.enabled ? "Test sound" : "Enable & test"}</button>}
    </div>
    {s.screen !== "idle" && <div className="meta">
      <Smartphone size={16} />
      {s.screen === "awake" ? "Screen staying awake" : s.screen === "requesting" ? "Requesting screen access" : "Screen may lock"}
    </div>}
    <p className="hint">Rising tones mean run or switch. Falling tones mean slow down. Three notes mean finished. Keep the screen unlocked and RashFit open.</p>
  </div>;
}

export function AutoAdvance({
  app
}: {
  app: Training;
}) {
  return <><button className="switch" role="switch" aria-checked={app.prefs.auto} onClick={() => app.changePrefs({
    ...app.prefs,
    auto: !app.prefs.auto
  })}>Auto-advance <span /></button><p className="hint">When a timer finishes on screen, mark the move complete and open the next one. You start each timer.</p></>;
}
