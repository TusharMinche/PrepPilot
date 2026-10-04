import { z } from "zod";

/**
 * Runtime environment validation. Fails fast at boot if a required var is missing.
 * Import `env` from here, never `process.env` directly.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Database
  DATABASE_URL: z.string().url(),

  // Clerk
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
  CLERK_SECRET_KEY: z.string().min(1),
  NEXT_PUBLIC_CLERK_SIGN_IN_URL: z.string().default("/sign-in"),
  NEXT_PUBLIC_CLERK_SIGN_UP_URL: z.string().default("/sign-up"),

  // AI (optional at boot; enforced where used)
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),

  // Mock interviewer — any OpenAI-compatible chat endpoint. Defaults to
  // Google Gemini's free tier (key from https://aistudio.google.com/apikey).
  // Swap to Groq / OpenRouter / Ollama by changing the base URL + model.
  // Without AI_API_KEY the mock lobby shows a setup blocker instead of 500ing.
  AI_API_KEY: z.string().optional(),
  AI_BASE_URL: z
    .string()
    .url()
    .default("https://generativelanguage.googleapis.com/v1beta/openai"),
  MOCK_MODEL: z.string().default("gemini-2.5-flash"),
  // Optional `reasoning_effort` hint for thinking models ("none" | "low" |
  // "medium" | "high"). Left unset by default so providers that reject the
  // param (most non-reasoning models) still work.
  MOCK_REASONING_EFFORT: z.string().optional(),
  MOCK_MAX_PER_DAY: z.coerce.number().int().positive().default(10),
  MOCK_HARD_TIMEOUT_MIN: z.coerce.number().int().positive().default(60),

  // Code execution (Piston). Optional — falls back to the free public
  // instance. Point at a self-hosted Piston later for rate-limit headroom.
  PISTON_URL: z.string().url().default("https://emkc.org/api/v2/piston"),

  // Notifications — Resend (email) + Inngest (cron / queue). All optional
  // at boot; the workers no-op when their keys aren't set so local dev
  // doesn't require external accounts.
  RESEND_API_KEY: z.string().optional(),
  NOTIFICATION_FROM_EMAIL: z
    .string()
    .email()
    .default("PrepPilot <onboarding@resend.dev>"),
  INNGEST_EVENT_KEY: z.string().optional(),
  INNGEST_SIGNING_KEY: z.string().optional(),

  // App URL — used when building links inside emails. Falls back to
  // localhost so dev links work out of the box.
  APP_URL: z.string().url().default("http://localhost:3000"),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error(
    "❌ Invalid environment variables:\n",
    JSON.stringify(parsed.error.flatten().fieldErrors, null, 2),
  );
  throw new Error("Invalid environment. See .env.example.");
}

export const env = parsed.data;
