import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { CIRCLO_BUILD_VERSION } from "./buildVersion";
import "./styles.css";
import "./auth-checkbox.css";

const APP_VERSION = CIRCLO_BUILD_VERSION;
console.info(`Circlo build version: ${APP_VERSION}`);

async function checkForNewBuild() {
  try {
    const response = await fetch("/version.json", { cache: "no-store" });
    if (!response.ok) return;
    const latest = (await response.json() as { version?: string }).version;
    if (!latest) return;
    if (latest === APP_VERSION) {
      sessionStorage.removeItem("circlo-build-reload-target");
      return;
    }
    if (sessionStorage.getItem("circlo-build-reload-target") !== latest) {
      sessionStorage.setItem("circlo-build-reload-target", latest);
      window.location.reload();
    }
  } catch {
    // Keep the current app usable when the version endpoint is temporarily unavailable.
  }
}


if ("serviceWorker" in navigator) window.addEventListener("load", () => {
  void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then(registration => registration.update()).catch(() => undefined);
  void checkForNewBuild();
  window.setInterval(checkForNewBuild, 60_000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void checkForNewBuild(); });
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
