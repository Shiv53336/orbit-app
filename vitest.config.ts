import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["lib/**/*.test.ts", "functions/src/**/*.test.ts"], environment: "node" },
});
