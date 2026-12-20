const { defineConfig } = require("@playwright/test");

// PORT lets two checkouts run their browser tests side by side.
const port = Number(process.env.PORT || 4173);

module.exports = defineConfig({
  testDir: "tests",
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    command: "node tests/server.js",
    url: `http://127.0.0.1:${port}/prototype/`,
    env: { PORT: String(port) },
    reuseExistingServer: !process.env.CI
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } }
  ]
});
