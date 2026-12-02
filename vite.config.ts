import { defineConfig } from "vite";

// Relative base so the build runs from any folder: a play link, itch.io or a local file server.
export default defineConfig({
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 2500 },
  test: { include: ["test/**/*.test.ts"], environment: "node", testTimeout: 60000 },
});
