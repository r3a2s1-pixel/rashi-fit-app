import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { flushStorage } from "./storage";

export const onDevice = process.env.NEXT_PUBLIC_RASHFIT_IOS === "1" && Capacitor.getPlatform() === "ios";
const device = registerPlugin<{
  keepAwake(options: { enabled: boolean }): Promise<void>;
  exportBackup(options: { json: string }): Promise<void>;
}>("RashFitDevice");

export const saveNativeBackup = (json: string) => device.exportBackup({ json });
export const keepAwake = (enabled: boolean) => device.keepAwake({ enabled });

// Resigning active (e.g. a phone call) can precede WebKit's visibility event.
let interrupted = false;
export const inactive = () => interrupted || document.hidden;
export const activate = "rashfit:active";
export const deactivate = "rashfit:inactive";

export function observeApplication() {
  if (!onDevice) return () => {};
  let mounted = true;
  const listener = App.addListener("appStateChange", ({ isActive }) => {
    if (!mounted) return;
    interrupted = !isActive;
    if (interrupted) void flushStorage();
    window.dispatchEvent(new Event(isActive ? activate : deactivate));
  });
  return () => {
    mounted = false;
    interrupted = false;
    void listener.then(handle => handle.remove());
  };
}
