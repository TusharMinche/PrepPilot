/**
 * LeetCode public GraphQL client.
 *
 * The LC endpoint (`https://leetcode.com/graphql`) accepts unauthenticated
 * queries for public profile data — exactly what we need for sync. No key,
 * no OAuth. The one thing LC watches is request rate — ~1 req/second from a
 * single IP, else 429. The Inngest sync job (per-user, 15min cadence) stays
 * well under this across tens of users.
 *
 * Server-only — this module imports server env + native fetch + never ships
 * to the client bundle.
 */

const LC_ENDPOINT = "https://leetcode.com/graphql";
// LC blocks a bare "node-fetch" / default UA with HTML or 403. Mimic a
// generic browser so the GraphQL endpoint responds normally.
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

/** Thrown for provider-level failures the caller may want to differentiate. */
export class LcError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "RATE_LIMITED" | "NETWORK" | "UNKNOWN",
    readonly status?: number,
  ) {
    super(message);
    this.name = "LcError";
  }
}

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(LC_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": UA,
        Referer: "https://leetcode.com/",
      },
      body: JSON.stringify({ query, variables }),
    });
  } catch (err) {
    throw new LcError(
      `LC fetch failed: ${err instanceof Error ? err.message : "unknown"}`,
      "NETWORK",
    );
  }
  if (res.status === 429) throw new LcError("LeetCode rate-limited", "RATE_LIMITED", 429);
  if (!res.ok) throw new LcError(`LC HTTP ${res.status}`, "UNKNOWN", res.status);
  const json = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (json.errors?.length) {
    throw new LcError(json.errors.map((e) => e.message).join("; "), "UNKNOWN");
  }
  if (!json.data) throw new LcError("LC returned no data", "UNKNOWN");
  return json.data;
}

/**
 * Verify a username exists on LeetCode. Returns the public profile metadata
 * when the user resolves, or throws `LcError("NOT_FOUND")` otherwise.
 */
export async function verifyUsername(username: string): Promise<{
  realName: string | null;
  ranking: number | null;
  solved: number | null;
}> {
  const data = await gql<{
    matchedUser: {
      username: string;
      profile: { realName: string | null; ranking: number | null };
      submitStats: { acSubmissionNum: Array<{ difficulty: string; count: number }> };
    } | null;
  }>(
    `query matchedUser($username: String!) {
       matchedUser(username: $username) {
         username
         profile { realName ranking }
         submitStats { acSubmissionNum { difficulty count } }
       }
     }`,
    { username },
  );
  if (!data.matchedUser) {
    throw new LcError(`LeetCode user "${username}" not found`, "NOT_FOUND");
  }
  const allSolved = data.matchedUser.submitStats.acSubmissionNum.find(
    (s) => s.difficulty === "All",
  );
  return {
    realName: data.matchedUser.profile.realName,
    ranking: data.matchedUser.profile.ranking,
    solved: allSolved?.count ?? null,
  };
}

/**
 * Recent accepted submissions for a user, newest first. LC caps `limit` at
 * ~20 for this query. Timestamps come back as unix seconds (string).
 */
export async function getRecentAccepted(
  username: string,
  limit = 20,
): Promise<Array<{ titleSlug: string; title: string; timestamp: Date }>> {
  const data = await gql<{
    recentAcSubmissionList: Array<{
      titleSlug: string;
      title: string;
      timestamp: string;
    }> | null;
  }>(
    `query recentAcSubmissions($username: String!, $limit: Int!) {
       recentAcSubmissionList(username: $username, limit: $limit) {
         titleSlug title timestamp
       }
     }`,
    { username, limit },
  );
  const rows = data.recentAcSubmissionList ?? [];
  return rows.map((r) => ({
    titleSlug: r.titleSlug,
    title: r.title,
    // LC returns timestamp as a seconds-since-epoch string.
    timestamp: new Date(Number(r.timestamp) * 1000),
  }));
}
