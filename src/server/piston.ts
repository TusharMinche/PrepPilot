/**
 * Tiny Piston client — the code-execution backend for the practice terminal.
 *
 * Piston (https://piston.readthedocs.io) sandboxes each run in an isolated
 * environment. We talk to the free public instance by default (see
 * `PISTON_URL` in env.ts); self-host later for rate-limit headroom.
 *
 * Two entry points:
 *   listRuntimes() — every available language + version, cached 24h at module
 *                    scope so we don't re-fetch on every run.
 *   run(...)       — resolves the newest version for a language from that
 *                    cache, POSTs /execute, returns a normalized result.
 *
 * Native `fetch` only (Node 20+) — no node-fetch.
 */
import { env } from "@/env";

// ── Piston wire types ────────────────────────────────────────────

type Runtime = {
  language: string;
  version: string;
  aliases: string[];
};

type PistonStage = {
  stdout: string;
  stderr: string;
  code: number | null;
  signal: string | null;
  output: string;
};

type PistonExecuteResponse = {
  language: string;
  version: string;
  run: PistonStage;
  compile?: PistonStage;
};

/** Normalized shape the tRPC layer returns to the client. */
export type RunResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
  timeMs: number;
  language: string;
  version: string;
  ok: boolean;
};

/**
 * Extract a short human-readable hint from a non-2xx response so errors like
 * the public instance's "whitelist only as of 2/15/2026" message reach the
 * output pane instead of a bare status code.
 */
async function bodyHint(res: Response): Promise<string> {
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text) as { message?: string };
      if (json.message) return json.message;
    } catch {
      /* not JSON — fall through to raw text */
    }
    return text.slice(0, 200) || res.statusText;
  } catch {
    return res.statusText;
  }
}

// ── Runtime cache (module scope, 24h TTL) ────────────────────────

const RUNTIME_TTL_MS = 24 * 60 * 60 * 1000;
let runtimeCache: { at: number; runtimes: Runtime[] } | null = null;

/**
 * Fetch (and cache) the list of runtimes Piston offers. Cached for 24h — the
 * public instance's version set is stable, and this keeps us well under the
 * ~5 req/sec public limit.
 */
export async function listRuntimes(): Promise<Runtime[]> {
  if (runtimeCache && Date.now() - runtimeCache.at < RUNTIME_TTL_MS) {
    return runtimeCache.runtimes;
  }
  const res = await fetch(`${env.PISTON_URL}/runtimes`, {
    // Runtimes rarely change; let the platform cache too.
    headers: { accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Piston /runtimes returned ${res.status}: ${await bodyHint(res)}`);
  }
  const runtimes = (await res.json()) as Runtime[];
  runtimeCache = { at: Date.now(), runtimes };
  return runtimes;
}

/**
 * Resolve the newest available version for a language (matching the language
 * name or any of its aliases, case-insensitively). Returns null if Piston
 * doesn't offer it.
 */
async function resolveVersion(
  language: string,
): Promise<{ language: string; version: string } | null> {
  const runtimes = await listRuntimes();
  const wanted = language.toLowerCase();
  const matches = runtimes.filter(
    (r) =>
      r.language.toLowerCase() === wanted ||
      r.aliases.some((a) => a.toLowerCase() === wanted),
  );
  if (matches.length === 0) return null;
  // Sort versions descending (semver-ish, numeric-aware) and take the newest.
  matches.sort((a, b) =>
    b.version.localeCompare(a.version, undefined, { numeric: true }),
  );
  return { language: matches[0].language, version: matches[0].version };
}

// Piston expects a source filename with a plausible extension per language.
const FILE_EXT: Record<string, string> = {
  python: "py",
  cpp: "cpp",
  "c++": "cpp",
  java: "java",
  javascript: "js",
  typescript: "ts",
  go: "go",
};

function fileNameFor(language: string): string {
  const ext = FILE_EXT[language.toLowerCase()] ?? "txt";
  // Java's public class must be `Main` for the file to compile; using
  // `main.java` is fine for Piston's single-file harness.
  return `main.${ext}`;
}

/**
 * Execute code. Resolves the language version, POSTs /execute, and normalizes
 * the response. Compile-stage stderr (C++/Java/etc.) is surfaced first since a
 * program that never compiled has no run output worth showing.
 *
 * Callers get a `RunResult` on success. Piston-level failures (unknown
 * language, non-2xx) throw — the tRPC procedure catches and converts network
 * failures into a soft `{ ok: false }` result so the RPC never crashes.
 */
export async function run({
  language,
  code,
  stdin,
}: {
  language: string;
  code: string;
  stdin?: string;
}): Promise<RunResult> {
  const resolved = await resolveVersion(language);
  if (!resolved) {
    throw new Error(`Language "${language}" is not available on Piston`);
  }

  // Piston's basic response doesn't guarantee a timing field, so we report the
  // execute round-trip — close enough for a practice pad's "· 47ms" hint.
  const startedAt = performance.now();
  const res = await fetch(`${env.PISTON_URL}/execute`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      language: resolved.language,
      version: resolved.version,
      files: [{ name: fileNameFor(language), content: code }],
      stdin: stdin ?? "",
      run_timeout: 5000,
      compile_timeout: 10000,
      run_memory_limit: 128_000_000,
    }),
  });
  const timeMs = Math.round(performance.now() - startedAt);

  if (!res.ok) {
    throw new Error(`Piston /execute returned ${res.status}: ${await bodyHint(res)}`);
  }

  const data = (await res.json()) as PistonExecuteResponse;

  // A failed compile stage is the real error — show it above run output.
  const compileFailed = data.compile && data.compile.code !== 0;
  const stderr = compileFailed
    ? data.compile!.stderr || data.compile!.output
    : data.run.stderr;
  const exitCode = compileFailed
    ? (data.compile!.code ?? 1)
    : (data.run.code ?? 0);

  return {
    stdout: data.run.stdout ?? "",
    stderr: stderr ?? "",
    exitCode,
    timeMs,
    language: data.language,
    version: data.version,
    ok: exitCode === 0,
  };
}
