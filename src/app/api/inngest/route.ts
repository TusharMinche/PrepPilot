import { serve } from "inngest/next";
import { inngest } from "@/server/inngest/client";
import { inngestFunctions } from "@/server/inngest/functions";

/**
 * Inngest ingestion + management endpoint.
 * Dev: `npx inngest-cli@latest dev` auto-discovers this URL.
 * Prod: register `<APP_URL>/api/inngest` in the Inngest dashboard.
 */
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: inngestFunctions,
});
