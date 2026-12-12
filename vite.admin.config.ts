import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
export default defineConfig({
  plugins: [react()],
  build: { sourcemap: false, outDir: "admin-dist", emptyOutDir: true, rollupOptions: { input: fileURLToPath(new URL("./admin.html", import.meta.url)) } }
});
