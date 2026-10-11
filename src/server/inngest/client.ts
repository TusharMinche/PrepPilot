import { Inngest } from "inngest";

/**
 * Inngest client.
 *
 * `isDev: true` in local development so sends route to the Inngest Dev Server
 * (default http://localhost:8288) instead of Inngest Cloud, which would 401
 * without INNGEST_EVENT_KEY. Set INNGEST_DEV=0 to force cloud mode against a
 * real event key locally.
 *
 * In production the client uses INNGEST_EVENT_KEY to send to Inngest Cloud.
 */
const isDev =
  process.env.INNGEST_DEV === "1" ||
  (process.env.INNGEST_DEV !== "0" && process.env.NODE_ENV !== "production");

export const inngest = new Inngest({
  id: "preppilot",
  eventKey: process.env.INNGEST_EVENT_KEY,
  isDev,
});

/** Payload shape for the per-user email fanout event. */
export type UserEmailData = {
  userId: string;
  type: "daily_revision" | "weekly_report" | "test";
};

/** Payload shape for the per-user LeetCode sync fanout event. */
export type LeetcodeSyncData = {
  userId: string;
};
