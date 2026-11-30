import path from "node:path";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const root = path.resolve(import.meta.dirname);
const testEnv = loadEnv("test", root, ["VITE_", "H13_"]);
for (const [name, value] of Object.entries(testEnv)) {
  if (process.env[name] === undefined) process.env[name] = value;
}

export default defineConfig({
  root,
  test: {
    environment: "node",
    include: ["tests/h13/**/*.integration.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
