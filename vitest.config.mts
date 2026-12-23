import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Explicit alias rather than tsconfig path resolution: tsconfig includes .next/ types that
  // `next dev` rewrites, and reading it mid-write intermittently broke test startup.
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["lib/**/__tests__/**/*.test.ts", "mcp/**/__tests__/**/*.test.ts", "agent/**/__tests__/**/*.test.ts"],
  },
});
