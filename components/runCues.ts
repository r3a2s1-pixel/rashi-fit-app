import type { runSnapshot } from "./intervalTimer.ts";

export type CoachMode = "voice" | "beep" | "both" | "silent";
export function coachMode(saved: string | null, alerts: string | null): CoachMode {
  if (saved === "voice" || saved === "beep" || saved === "both" || saved === "silent") return saved;
  return alerts === "off" ? "silent" : "beep";
}

type Snapshot = ReturnType<typeof runSnapshot>;
export type CueFrame = { id: string; at: number; state: Snapshot };
export type RunCue = {
  tone: "start" | "run" | "slow" | "count" | "finish" | "notice";
  text: string;
};

export const startCue: RunCue = { tone: "start", text: "Get ready. Your workout starts in 5 seconds." };

function announcePhase({ phase, round, plan }: Snapshot): RunCue {
  if (phase.kind === "warm") return { tone: "start", text: "Start your warm-up." };
  if (phase.kind === "recovery") return { tone: "slow", text: "Recovery. Take it easy." };
  if (phase.kind === "cool") return { tone: "slow", text: "Time to cool down." };
  if (plan.rounds === 1 || phase.seconds < 5) return { tone: "run", text: "Start running." };
  if (round === plan.rounds) return { tone: "run", text: "Start running. Final round. Let’s finish strong." };
  return { tone: "run", text: `Start running. Round ${round} of ${plan.rounds}.` };
}

/** Compare consecutive foreground observations. Never queue cues to play later. */
export function runCue(previous: CueFrame | null, { id, at, state }: CueFrame): RunCue | null {
  if (!previous || previous.id !== id) {
    return state.playing && state.preparing && state.phaseMs > 4000
      ? startCue
      : null;
  }
  const before = previous.state;
  const gap = at - previous.at;
  if (!before.playing || gap < 0 || gap > 1500) return null;
  if (state.done) {
    // The clock must have reached zero naturally, including on the final phase.
    return before.ms <= gap && state.skipped === before.skipped
      ? { tone: "finish", text: "Workout complete. Well done, Rashi." }
      : null;
  }
  if (!state.playing || state.preparing) return null;
  const intoPhase = state.phase.seconds * 1000 - state.phaseMs;
  if (before.index !== state.index) return intoPhase < 1500 ? announcePhase(state) : null;

  // Editing the current interval shouldn't simulate a milestone crossing.
  if (before.phase.seconds !== state.phase.seconds || before.totalMs !== state.totalMs) return null;
  const left = state.secondsLeft;
  if (before.secondsLeft > 3 && left === 3 && state.phase.seconds >= 10) {
    return { tone: "count", text: "Three, two, one." };
  }
  if (before.secondsLeft > 30 && left === 30 && state.phase.seconds >= 40) {
    return { tone: "notice", text: "30 seconds remaining." };
  }
  // Keep space on both sides of announcements, especially on short intervals.
  // Match the actual clock even when the runner added time or repeated a phase.
  if (state.elapsedMs + state.ms >= 60000 && before.elapsedMs < before.ms && state.elapsedMs >= state.ms &&
      intoPhase >= 7000 && left >= 10 && (state.phase.seconds < 40 || Math.abs(left - 30) >= 7)) {
    return { tone: "notice", text: "Halfway through your workout." };
  }
  return null;
}
