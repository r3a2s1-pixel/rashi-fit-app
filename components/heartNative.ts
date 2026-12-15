import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { onDevice } from "./native";
import { heartWindow } from "./heartWindow";
import type { TimerSession } from "./intervalTimer";

export type MonitorState = {
  state: "idle" | "scanning" | "ready" | "connecting" | "connected" | "reconnecting" |
         "denied" | "off" | "unsupported" | "error";
  devices: { id: string; name: string }[];
  name?: string;
  bpm?: number;
  at?: number;
  error?: string;
};

export const monitor = registerPlugin<{
  scan(): Promise<void>;
  connect(options: { id: string }): Promise<void>;
  disconnect(): Promise<void>;
  status(): Promise<MonitorState>;
  addListener(event: "state", update: (status: MonitorState) => void): Promise<PluginListenerHandle>;
  window(options: ReturnType<typeof heartWindow>): Promise<void>;
  history(options: {id: string}): Promise<{samples: [number,number][]}>;
  discard(options: {id: string}): Promise<void>;
}>("RashFitHeart");

export function syncHeart(run: TimerSession, now: number, notify: (message: string) => void) {
  if (!onDevice) return;
  void monitor.window(heartWindow(run, now)).catch(() => {
    void monitor.disconnect().catch(() => {});
    notify("Heart rate recording unavailable. Your timer still works.");
  });
}

export function finishHeart(id: string, keep: boolean, notify: (message: string) => void) {
  if (!onDevice) return;
  const job = keep ? monitor.window({id, startMs: 0, endMs: -1, offsetMs: 0}) : monitor.discard({id});
  void job.catch(() => {
    void monitor.disconnect().catch(() => {});
    notify(keep ? "Couldn’t finish saving heart rate" : "Couldn’t remove the heart rate record");
  });
}
