"use client";

/**
 * useLiveInterview — runs one realtime voice interview in the browser.
 *
 *   start() ── tRPC interview.start ──► { token, model, startedAt, recap }
 *           ── GoogleGenAI(token).live.connect ──► Gemini Live (audio both ways)
 *
 *   mic → MicCapture → sendRealtimeInput(audio)
 *   serverContent.modelTurn audio  → PcmPlayer
 *   input/output transcription     → transcript turns → interview.appendTranscript
 *   toolCall end_interview         → let the goodbye finish → end()
 *   goAway / dropped socket        → reconnect with the session-resumption handle
 *
 * The interviewer's instructions live in the token (locked server-side);
 * the browser only adds the resumption handle.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from "@google/genai";
import { MicCapture, PcmPlayer } from "@/lib/live-audio";
import { api } from "@/trpc/react";

export type CallStatus = "idle" | "starting" | "live" | "reconnecting" | "ending" | "ended" | "error";
export type Turn = { role: "interviewer" | "candidate"; text: string; at: string };
type EndReason = "user_ended" | "interviewer_ended" | "time_up" | "error";

const END_TOOL = "end_interview";
const WRAP_UP_WARNING_SEC = 120;
const HARD_STOP_GRACE_SEC = 60;

export function useLiveInterview(opts: { id: string; initialTranscript: Turn[] }) {
  const { id } = opts;
  const startMut = api.interview.start.useMutation();
  const appendMut = api.interview.appendTranscript.useMutation();
  const endMut = api.interview.end.useMutation();

  const [status, setStatus] = useState<CallStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>(opts.initialTranscript);
  const [live, setLive] = useState<{ role: Turn["role"]; text: string } | null>(null);
  const [muted, setMuted] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  // Long-lived resources live in refs so callbacks never see stale copies.
  const sessionRef = useRef<Session | null>(null);
  const micRef = useRef<MicCapture | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const tokenRef = useRef<{ token: string; model: string } | null>(null);
  const handleRef = useRef<string | null>(null);
  const statusRef = useRef<CallStatus>("idle");
  const deadlineRef = useRef<number>(0);
  const warnedRef = useRef({ wrap: false, up: false });
  const buf = useRef({ candidate: "", interviewer: "" });
  const pending = useRef<Turn[]>([]);
  const sending = useRef(false);
  const endingRef = useRef(false);
  // Set once `reconnect` exists; message/close handlers call through this.
  const reconnectRef = useRef<() => Promise<void>>(async () => {});

  const setStat = useCallback((s: CallStatus) => {
    statusRef.current = s;
    setStatus(s);
  }, []);

  // ── Transcript ────────────────────────────────────────────────

  const sendPending = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (pending.current.length) {
        const batch = pending.current.splice(0, 20);
        try {
          await appendMut.mutateAsync({ id, entries: batch });
        } catch {
          pending.current.unshift(...batch); // retried on the next flush
          break;
        }
      }
    } finally {
      sending.current = false;
    }
  }, [appendMut, id]);

  const flush = useCallback(
    (role: Turn["role"]) => {
      const text = buf.current[role].replace(/\s+/g, " ").trim();
      buf.current[role] = "";
      setLive((l) => (l?.role === role ? null : l));
      if (!text) return;
      const turn = { role, text, at: new Date().toISOString() };
      setTurns((t) => [...t, turn]);
      pending.current.push(turn);
      void sendPending();
    },
    [sendPending],
  );

  // ── Teardown / end ───────────────────────────────────────────

  const teardown = useCallback(() => {
    const s = sessionRef.current;
    sessionRef.current = null;
    try {
      s?.close();
    } catch {}
    micRef.current?.stop();
    micRef.current = null;
    playerRef.current?.close();
    playerRef.current = null;
  }, []);

  const end = useCallback(
    async (reason: EndReason) => {
      if (endingRef.current) return;
      endingRef.current = true;
      setStat("ending");
      flush("candidate");
      flush("interviewer");
      teardown();
      // Give the transcript queue a moment to drain before closing out.
      for (let i = 0; i < 20 && (pending.current.length || sending.current); i++) {
        await sendPending();
        await new Promise((r) => setTimeout(r, 150));
      }
      try {
        await endMut.mutateAsync({ id, reason });
      } catch {}
      setStat("ended");
    },
    [endMut, flush, id, sendPending, setStat, teardown],
  );

  // ── Gemini messages ──────────────────────────────────────────

  const onMessage = useCallback(
    (msg: LiveServerMessage) => {
      const sc = msg.serverContent;
      if (sc) {
        if (sc.interrupted) {
          playerRef.current?.stop();
          flush("interviewer");
        }
        for (const part of sc.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) playerRef.current?.play(part.inlineData.data);
        }
        const heard = sc.inputTranscription?.text;
        if (heard) {
          buf.current.candidate += heard;
          setLive({ role: "candidate", text: buf.current.candidate });
        }
        const said = sc.outputTranscription?.text;
        if (said) {
          // The interviewer started answering, so the candidate's turn is over.
          if (buf.current.candidate) flush("candidate");
          buf.current.interviewer += said;
          setLive({ role: "interviewer", text: buf.current.interviewer });
        }
        if (sc.turnComplete) flush("interviewer");
      }

      for (const call of msg.toolCall?.functionCalls ?? []) {
        sessionRef.current?.sendToolResponse({
          functionResponses: [{ id: call.id, name: call.name, response: { result: "ok" } }],
        });
        if (call.name === END_TOOL) {
          // Let the goodbye finish playing before hanging up.
          const wait = () =>
            playerRef.current?.speaking ? setTimeout(wait, 250) : void end("interviewer_ended");
          setTimeout(wait, 500);
        }
      }

      const update = msg.sessionResumptionUpdate;
      if (update?.resumable && update.newHandle) handleRef.current = update.newHandle;

      if (msg.goAway) void reconnectRef.current();
    },
    [end, flush],
  );

  // ── Connect / reconnect ──────────────────────────────────────

  const connect = useCallback(
    async (note: string | null) => {
      const creds = tokenRef.current!;
      const ai = new GoogleGenAI({ apiKey: creds.token, httpOptions: { apiVersion: "v1beta" } });
      const session = await ai.live.connect({
        model: creds.model,
        config: {
          responseModalities: [Modality.AUDIO],
          sessionResumption: handleRef.current ? { handle: handleRef.current } : {},
        },
        callbacks: {
          onmessage: onMessage,
          onerror: () => {},
          onclose: () => {
            // Unexpected drop mid-call → try to resume.
            if (statusRef.current === "live" && sessionRef.current === session) void reconnectRef.current();
          },
        },
      });
      sessionRef.current = session;
      if (note) {
        session.sendClientContent({ turns: [{ role: "user", parts: [{ text: note }] }], turnComplete: true });
      }
    },
    [onMessage],
  );

  const reconnectingRef = useRef(false);
  const reconnect = useCallback(async () => {
    if (reconnectingRef.current || endingRef.current) return;
    reconnectingRef.current = true;
    setStat("reconnecting");
    const old = sessionRef.current;
    sessionRef.current = null;
    try {
      old?.close();
    } catch {}
    try {
      if (!handleRef.current) throw new Error("no resumption handle");
      await connect(null);
      setStat("live");
    } catch {
      setError("The call dropped. Rejoin to continue where you left off.");
      teardown();
      setStat("error");
    } finally {
      reconnectingRef.current = false;
    }
  }, [connect, setStat, teardown]);
  useEffect(() => {
    reconnectRef.current = reconnect;
  }, [reconnect]);

  const start = useCallback(async () => {
    setError(null);
    setStat("starting");
    endingRef.current = false;
    warnedRef.current = { wrap: false, up: false };
    handleRef.current = null;
    try {
      // Audio needs a user gesture: create both contexts inside the click.
      playerRef.current = new PcmPlayer();
      await playerRef.current.resume();
      micRef.current = new MicCapture();
      await micRef.current.start((data, mimeType) => {
        if (statusRef.current === "live") sessionRef.current?.sendRealtimeInput({ audio: { data, mimeType } });
      });
      micRef.current.muted = muted;

      const res = await startMut.mutateAsync({ id });
      tokenRef.current = { token: res.token, model: res.model };
      deadlineRef.current = new Date(res.startedAt).getTime() + res.minutes * 60_000;

      const note = res.resumed
        ? `[System note: the call dropped and the candidate rejoined. Recent conversation:\n${res.recap}\nContinue the interview from where it left off. Do not greet again.]`
        : "[System note: the candidate has joined the call. Begin the interview.]";
      await connect(note);
      setStat("live");
    } catch (err) {
      teardown();
      const name = (err as { name?: string })?.name;
      setError(
        name === "NotAllowedError"
          ? "Microphone access was blocked. Allow it in your browser and try again."
          : err instanceof Error && err.message
            ? err.message
            : "Couldn't start the call.",
      );
      setStat("error");
    }
  }, [connect, id, muted, setStat, startMut, teardown]);

  // ── Timer: wrap-up nudge, time-up, hard stop ─────────────────

  useEffect(() => {
    if (status !== "live" && status !== "reconnecting") return;
    const tick = () => {
      const left = Math.round((deadlineRef.current - Date.now()) / 1000);
      setRemainingSec(Math.max(0, left));
      const s = sessionRef.current;
      if (left <= WRAP_UP_WARNING_SEC && !warnedRef.current.wrap && s) {
        warnedRef.current.wrap = true;
        // turnComplete:false — seen on the next turn, doesn't interrupt.
        s.sendClientContent({
          turns: [{ role: "user", parts: [{ text: "[System note: about 2 minutes left. Start wrapping up.]" }] }],
          turnComplete: false,
        });
      }
      if (left <= 0 && !warnedRef.current.up && s && !playerRef.current?.speaking) {
        warnedRef.current.up = true;
        s.sendClientContent({
          turns: [
            {
              role: "user",
              parts: [{ text: "[System note: time is up. Thank the candidate in one sentence, then call end_interview.]" }],
            },
          ],
          turnComplete: true,
        });
      }
      if (left <= -HARD_STOP_GRACE_SEC) void end("time_up");
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [end, status]);

  // Leaving the page mid-call: close everything (the interview stays
  // in progress and can be rejoined).
  useEffect(() => teardown, [teardown]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      if (micRef.current) micRef.current.muted = next;
      if (next) sessionRef.current?.sendRealtimeInput({ audioStreamEnd: true });
      return next;
    });
  }, []);

  /** Set the mic on/off directly (push-to-talk in the coding room). */
  const setMute = useCallback((next: boolean) => {
    setMuted(next);
    if (micRef.current) micRef.current.muted = next;
    if (next) sessionRef.current?.sendRealtimeInput({ audioStreamEnd: true });
  }, []);

  /**
   * Send the interviewer a text note the candidate doesn't hear (e.g. their
   * code). turnComplete:true asks for a reply; false just adds context.
   */
  const sendNote = useCallback((text: string, turnComplete: boolean) => {
    const s = sessionRef.current;
    if (!s) return false;
    s.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete });
    return true;
  }, []);

  const levels = useCallback(
    () => ({ ai: playerRef.current?.level() ?? 0, mic: micRef.current?.level() ?? 0 }),
    [],
  );

  return { status, error, turns, live, muted, remainingSec, start, end, toggleMute, setMute, sendNote, levels };
}
