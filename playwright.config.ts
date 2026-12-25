import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "plugin-test",
  workers: 1,
  reporter: "line",
  use: { channel: "chrome", baseURL: "http://127.0.0.1:4817" },
  webServer: { command: "node fixtures/serve.ts", url: "http://127.0.0.1:4817/0/bug" },
})
