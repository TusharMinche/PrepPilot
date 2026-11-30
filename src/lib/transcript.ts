import type { TranscriptEntry } from "@/db/schema";

/** Merge consecutive same-speaker turns (speech transcription splits on pauses). */
export function mergeTurns(transcript: TranscriptEntry[]): TranscriptEntry[] {
  const out: TranscriptEntry[] = [];
  for (const t of transcript) {
    const last = out[out.length - 1];
    if (last && last.role === t.role) last.text = `${last.text} ${t.text}`;
    else out.push({ ...t });
  }
  return out;
}
