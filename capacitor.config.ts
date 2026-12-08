import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Native shell for the Android (and later iOS) app.
 * The web app is the static export in ./out (npm run build:android).
 */
const config: CapacitorConfig = {
  appId: "com.minionlabs.orbit",
  appName: "Orbit",
  webDir: "out",
  backgroundColor: "#f7f5f0",
  android: {
    // WebView debugging only in debug builds (chrome://inspect)
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SystemBars: {
      // Edge-to-edge with the app's own env(safe-area-inset-*) padding (viewport-fit=cover)
      insetsHandling: "native",
      initialViewportFitValueHint: "cover",
      // Dark icons on Orbit's light background
      style: "LIGHT",
    },
    FirebaseAuthentication: {
      skipNativeAuth: true,
      providers: ["google.com"],
    },
  },
};

export default config;
