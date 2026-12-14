import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./auth-checkbox.css";

const CIRCLO_APP_VERSION = "circlo-settings-routing-2026-12-14-v2";
try {
  const previousVersion = localStorage.getItem("circlo-app-version");
  localStorage.setItem("circlo-app-version", CIRCLO_APP_VERSION);
  if (previousVersion && previousVersion !== CIRCLO_APP_VERSION) window.location.reload();
} catch { /* Storage may be unavailable; normal navigation still works. */ }

if ("serviceWorker" in navigator) window.addEventListener("load", () => { void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => undefined); });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
