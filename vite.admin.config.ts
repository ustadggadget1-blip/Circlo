import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
export default defineConfig({
  plugins: [react()],
  build: { sourcemap: false, outDir: "admin-dist", emptyOutDir: true, rollupOptions: { input: resolve(__dirname, "admin.html") } }
});
