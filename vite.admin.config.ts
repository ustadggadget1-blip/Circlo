import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copyFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "admin-root-index",
      writeBundle() {
        // Pages serves the project root from /index.html. Keep admin.html
        // as the source entry while publishing an index.html only in admin-dist.
        copyFileSync("admin-dist/admin.html", "admin-dist/index.html");
        writeFileSync("admin-dist/robots.txt", "User-agent: *\\nDisallow: /\\n");
      }
    }
  ],
  build: {
    sourcemap: false,
    outDir: "admin-dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL("./admin.html", import.meta.url))
      }
    }
  }
});
