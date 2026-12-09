import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // Tests in src/server share one test database, so files run one at a time.
    fileParallelism: false,
    exclude: ["node_modules/**", "e2e/**", ".next/**"],
  },
});
