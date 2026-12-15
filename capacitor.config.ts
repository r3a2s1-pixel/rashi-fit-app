import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.rashi.rashfit",
  appName: "RashFit",
  webDir: "out",
  backgroundColor: "#081321",
  loggingBehavior: "none",
  ios: {
    contentInset: "never",
    scrollEnabled: true,
    allowsLinkPreview: false,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
