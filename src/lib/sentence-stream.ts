/**
 * Streamed text → speakable sentence chunks, for TTS of interviewer replies.
 *
 * The SSE stream hands us arbitrary deltas ("Can you walk", " me through
 * it? What"). We buffer them and release each *complete* sentence as soon as
 * its boundary arrives, so speech starts mid-reply instead of after `done`.
 *
 * Boundary rules:
 *   - `.`, `?` or `!` (optionally followed by a closing quote/paren) and then
 *     whitespace — requiring the whitespace keeps "1.5", "e.g" and "O(n)."
 *     at the very end of a delta from splitting early; the next delta (or
 *     `flush()`) settles it
 *   - a newline
 *   - never inside an open backtick span (inline code can contain dots)
 *
 * Pure — no DOM, no speech APIs — so it's trivially testable.
 */

const BOUNDARY = /[.?!]+["')\]]?\s+|\n+/g;

export type SentenceStream = {
  /** Add a delta; returns any sentences completed by it. */
  push(delta: string): string[];
  /** End of stream; returns whatever is left as a final chunk. */
  flush(): string[];
};

export function createSentenceStream(): SentenceStream {
  let buffer = "";

  function drain(final: boolean): string[] {
    const out: string[] = [];
    let start = 0;
    BOUNDARY.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = BOUNDARY.exec(buffer)) !== null) {
      const end = m.index + m[0].length;
      const candidate = buffer.slice(start, end);
      // Odd backtick count → we're inside inline code; keep accumulating.
      if ((buffer.slice(0, m.index).match(/`/g)?.length ?? 0) % 2 === 1) continue;
      const s = candidate.trim();
      if (s) out.push(s);
      start = end;
    }
    buffer = buffer.slice(start);
    if (final) {
      const rest = buffer.trim();
      if (rest) out.push(rest);
      buffer = "";
    }
    return out;
  }

  return {
    push(delta) {
      buffer += delta;
      return drain(false);
    },
    flush() {
      return drain(true);
    },
  };
}

const CODE_NOTICE = "The interviewer shared a code snippet — see the chat.";

/**
 * Make a chunk pleasant to hear:
 *   - fenced code blocks → a one-line notice (reading code aloud is painful)
 *   - short inline code (`O(n)`, `left`) → read as plain words; longer or
 *     code-looking inline spans → "this snippet"
 *   - Big-O notation spoken naturally: "O(n^2)" → "O of n squared"
 * Returns "" for chunks with nothing worth saying.
 */
export function speakable(text: string): string {
  let t = text.replace(/```[\s\S]*?(```|$)/g, ` ${CODE_NOTICE} `);
  t = t.replace(/`([^`]*)`/g, (_, code: string) =>
    code.length <= 24 && !/[{};=]|=>/.test(code) ? code : "this snippet",
  );
  t = t
    .replace(/O\(\s*([^)]*?)\s*\)/g, (_, inner: string) => `O of ${inner}`)
    .replace(/\^2\b/g, " squared")
    .replace(/\^3\b/g, " cubed")
    .replace(/\blog\s*n\b/gi, "log n")
    .replace(/\*\*|__|[*_#>]/g, "") // stray markdown emphasis/headings
    .replace(/\s+/g, " ")
    .trim();
  return /[A-Za-z0-9]/.test(t) ? t : "";
}
