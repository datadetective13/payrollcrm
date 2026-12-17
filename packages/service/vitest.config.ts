import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

export default defineConfig({
  test: {
    // Integration tests run against the separate test database, never dev.
    env: { DATABASE_URL: process.env["TEST_DATABASE_URL"] ?? "" },
    fileParallelism: false,
  },
});
