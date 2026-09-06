/**
 * Shared HTML sanitizer for imported problem statements.
 *
 * Descriptions come from three untrusted-ish sources — hand-authored HTML,
 * scraped article bodies, and LeetCode's GraphQL `content` — and all three are
 * rendered with `dangerouslySetInnerHTML` in the practice pane. So everything
 * funnels through here first: a strict allowlist that keeps structural markup
 * and strips scripts, styles, event handlers and inline styles.
 *
 * Kept in `src/scripts/**` (server-only). If a runtime path ever needs to
 * sanitize on the fly, it can import this too — it has no CLI-only deps.
 */
import sanitizeHtml from "sanitize-html";

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ul",
    "ol",
    "li",
    "code",
    "pre",
    "strong",
    "em",
    "sup",
    "sub",
    "br",
    "a",
    "img",
    "table",
    "thead",
    "tbody",
    "tr",
    "td",
    "th",
    "blockquote",
    "hr",
    "div",
    "span",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title"],
    // class survives on any element so source-specific styling hooks (e.g.
    // LeetCode's `example-block`) still land, but nothing else.
    "*": ["class"],
  },
  // Only http(s) links/images — no javascript:, data:, etc.
  allowedSchemes: ["http", "https"],
  allowedSchemesByTag: { img: ["http", "https"] },
  // Drop the contents of anything we strip (scripts/styles), rather than
  // leaking raw JS/CSS text into the output.
  nonTextTags: ["script", "style", "textarea", "noscript"],
  transformTags: {
    // Force every link to open safely in a new tab.
    a: sanitizeHtml.simpleTransform("a", {
      target: "_blank",
      rel: "noopener",
    }),
  },
};

/** Sanitize a raw HTML fragment down to the allowlisted subset. */
export function sanitizeDescription(html: string): string {
  return sanitizeHtml(html, OPTIONS).trim();
}
