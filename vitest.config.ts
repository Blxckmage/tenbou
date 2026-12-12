import { defineConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default defineConfig({
  ...viteConfig({ mode: "test" }),
  test: {
    globals: true,
    environment: "jsdom",
    exclude: ["node_modules", "dist", "tests/e2e", "tests/live"],
  },
});
