import type { CapacitorConfig } from "@capacitor/cli";

/** Site prod Netlify — uniquement si CAPACITOR_SERVER_URL=https://… explicite. */
const NETLIFY_URL = "https://easydunya.netlify.app";

/**
 * CAPACITOR_SERVER_URL :
 * - non défini / "embedded" / "local" → dist/ embarqué (recommandé store : pas de remote load)
 * - URL https://… → charge le site distant (dev / hotfix)
 * - "remote" → Netlify prod
 */
const raw = process.env.CAPACITOR_SERVER_URL?.trim() ?? "";
const useRemote =
  raw === "remote" || /^https?:\/\//i.test(raw);
const useEmbedded = !useRemote;
const remoteUrl = useRemote
  ? raw === "remote"
    ? NETLIFY_URL
    : raw.replace(/\/$/, "")
  : "";

const config: CapacitorConfig = {
  appId: "app.easydunya",
  appName: "Easy Dunya",
  webDir: "dist",
  ...(useEmbedded
    ? {
        server: {
          androidScheme: "https",
        },
      }
    : {
        server: {
          url: remoteUrl,
          cleartext: false,
          errorPath: "/offline.html",
          allowNavigation: ["easydunya.netlify.app"],
        },
      }),
  plugins: {
    PushNotifications: {
      presentationOptions: ["badge", "sound"],
    },
    SystemBars: {
      insetsHandling: "css",
      style: "DEFAULT",
    },
    StatusBar: {
      overlaysWebView: false,
      backgroundColor: "#ffffff",
      style: "DARK",
    },
  },
};

export default config;
