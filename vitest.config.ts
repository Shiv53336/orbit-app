import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The app's own "@/" paths (tsconfig.json), so a rule that lives beside its screen can be tested too
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } },
  test: { include: ["lib/**/*.test.ts", "functions/src/**/*.test.ts"], environment: "node" },
});
