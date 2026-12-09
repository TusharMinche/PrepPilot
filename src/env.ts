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
  MOCK_MODEL: z.string().default("gemini-3.8-flash"),
  // Optional `reasoning_effort` hint for thinking models ("none" | "low" |
  // "medium" | "high"). Left unset by default so providers that reject the
  // param (most non-reasoning models) still work.
  MOCK_REASONING_EFFORT: z.string().optional(),

  // Live voice interviews (Gemini Live API). Uses the same AI_API_KEY —
  // it must be a Google AI Studio key.
  LIVE_MODEL: z.string().default("gemini-3.8-live"),
  LIVE_VOICE: z.string().default("Kore"),
  // Post-call feedback. Falls back to MOCK_MODEL when this one is busy.
  FEEDBACK_MODEL: z.string().default("gemini-3.8-flash"),
  INTERVIEW_MINUTES: z.coerce.number().int().min(5).max(60).default(15),
  // Coding rounds (DSA) run longer: approach + code + review.
  DSA_MINUTES: z.coerce.number().int().min(10).max(90).default(30),
  // Company research (Google Search grounding). Needs a model that supports
  // the googleSearch tool on the free tier.
  RESEARCH_MODEL: z.string().default("gemini-3.8-flash"),
  // Light model for easy JSON conversions, and the last fallback when the
  // bigger free-tier models are overloaded.
  LITE_MODEL: z.string().default("gemini-3.5-flash-lite"),
});

/**
 * `next build` imports server modules to collect page config, but CI and
 * Vercel preview builds don't have the real secrets. During the build (or
 * with SKIP_ENV_VALIDATION=1) missing required values get placeholders;
 * a running server always validates strictly.
 */
const skipValidation =
  !!process.env.SKIP_ENV_VALIDATION || process.env.NEXT_PHASE === "phase-production-build";

const buildPlaceholders = {
  DATABASE_URL: "postgres://build:build@localhost:5432/build",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_build-placeholder",
  CLERK_SECRET_KEY: "sk_test_build-placeholder",
};

const parsed = schema.safeParse(skipValidation ? { ...buildPlaceholders, ...process.env } : process.env);

if (!parsed.success) {
  console.error(
    "❌ Invalid environment variables:\n",
    JSON.stringify(parsed.error.flatten().fieldErrors, null, 2),
  );
  throw new Error("Invalid environment. See .env.example.");
}

export const env = parsed.data;
