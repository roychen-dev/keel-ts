import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    allowOnly: false,
    include: ["tests/**/*.{test,spec}.ts"],
    reporters: ["default"],
    restoreMocks: true,
    clearMocks: true,
    unstubEnvs: true
  }
});
