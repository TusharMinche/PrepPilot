import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Next.js writes .env.local for local dev; load it first, then fall back
// to .env for CI / production overrides.
config({ path: ".env.local" });
config({ path: ".env" });

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
  casing: "snake_case",
  verbose: true,
  strict: true,
});
