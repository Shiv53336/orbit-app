import { defineConfig } from "vitest/config";

// The security rules, against the Firebase emulators: `npm run test:rules` (needs Java; CI runs it too).
export default defineConfig({
  test: { include: ["firebase/**/*.test.ts"], environment: "node", fileParallelism: false, testTimeout: 20_000, hookTimeout: 60_000 },
});
