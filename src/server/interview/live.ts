/**
 * Gemini Live session setup. The server mints a short-lived, single-use
 * token with the interviewer's instructions and tools locked in, so the
 * browser can talk to Gemini directly (low latency) without ever seeing
 * the real API key or being able to change the prompt.
 */
import { GoogleGenAI, Modality, Type, type LiveConnectConfig } from "@google/genai";
import { env } from "@/env";
import { AiError } from "../ai";

export const END_INTERVIEW_TOOL = "end_interview";

export function liveConfig(instructions: string): LiveConnectConfig {
  return {
    responseModalities: [Modality.AUDIO],
    systemInstruction: instructions,
    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: env.LIVE_VOICE } } },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    // Audio-only sessions cap at ~15 min and connections at ~10 min.
    // Compression lifts the first; the client handles the second by
    // reconnecting with a `sessionResumption` handle (left unlocked here
    // so the client can pass one).
    contextWindowCompression: { slidingWindow: {} },
    tools: [
      {
        functionDeclarations: [
          {
            name: END_INTERVIEW_TOOL,
            description:
              "End the interview. Call this only after you have thanked the candidate and said goodbye.",
            parameters: {
              type: Type.OBJECT,
              properties: {
                reason: {
                  type: Type.STRING,
                  description: "Why the interview ended, e.g. 'plan covered' or 'time up'.",
                },
              },
            },
          },
        ],
      },
    ],
  };
}

export async function createLiveToken(instructions: string, minutes: number) {
  if (!env.AI_API_KEY) throw new AiError("AI_API_KEY is not set.");
  const ai = new GoogleGenAI({ apiKey: env.AI_API_KEY, httpOptions: { apiVersion: "v1beta" } });
  const token = await ai.authTokens.create({
    config: {
      // Resuming a session doesn't count as a use, so one use covers
      // reconnects for the whole interview.
      uses: 1,
      newSessionExpireTime: new Date(Date.now() + 2 * 60_000).toISOString(),
      expireTime: new Date(Date.now() + (minutes + 10) * 60_000).toISOString(),
      liveConnectConstraints: { model: env.LIVE_MODEL, config: liveConfig(instructions) },
      // Lock every field set above (instructions, tools, voice, …).
      lockAdditionalFields: [],
    },
  });
  if (!token.name) throw new AiError("Gemini did not return a live token.");
  return { token: token.name, model: env.LIVE_MODEL };
}
