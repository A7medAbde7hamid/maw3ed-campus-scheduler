import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests run on plain Node against the library modules (no DOM, no network,
// no database). Anything that needs a running app belongs in the Playwright
// suite, which points at a local server and never at production data.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    reporters: "default",
  },
});
