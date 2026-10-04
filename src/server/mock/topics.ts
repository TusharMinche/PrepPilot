/**
 * Canonical DSA topic vocabulary for mock feedback ↔ the labels actually
 * stored in `questions.tags`.
 *
 * `questions.tags` holds human labels from two upstream sources that don't
 * agree with each other:
 *   - Striver A2Z: "Arrays", "Binary Tree", "Dynamic Programming", …
 *   - NeetCode / Blind 75: "Arrays & Hashing", "1-D Dynamic Programming", …
 * (first seed to insert a slug wins its tags — see seed.ts upsertQuestion).
 *
 * The AI is told to answer in the canonical slugs below; `labelsFor()` expands
 * a slug into every stored label so `tags && $labels::text[]` actually hits.
 * Generic labels ("Data Structures", "Introduction to DSA") are deliberately
 * unmapped — they'd match nearly everything.
 */
export const TOPIC_LABELS = {
  array: ["Arrays", "Arrays & Hashing"],
  string: ["String"],
  "hash-map": ["Hashing", "Arrays & Hashing"],
  "two-pointer": ["Two Pointer", "Two Pointers"],
  "sliding-window": ["Sliding Window"],
  "binary-search": ["Binary Search"],
  sorting: ["Sorting"],
  stack: ["Stack"],
  queue: ["Queue"],
  "linked-list": ["Linked List"],
  recursion: ["Recursion"],
  backtracking: ["Backtracking"],
  tree: ["Binary Tree", "Trees", "Binary Search Tree"],
  bst: ["Binary Search Tree"],
  trie: ["Trie", "Tries"],
  heap: ["Heap", "Heap / Priority Queue"],
  graph: ["Graph", "Graphs", "Advanced Graphs"],
  dp: ["Dynamic Programming", "1-D Dynamic Programming", "2-D Dynamic Programming"],
  greedy: ["Greedy"],
  intervals: ["Intervals"],
  "bit-manipulation": ["Bit Manipulation"],
  math: ["Maths", "Math & Geometry"],
} as const satisfies Record<string, readonly string[]>;

export type TopicSlug = keyof typeof TOPIC_LABELS;

export const TOPIC_SLUGS = Object.keys(TOPIC_LABELS) as TopicSlug[];

export function isTopicSlug(s: string): s is TopicSlug {
  return s in TOPIC_LABELS;
}

/** Every stored tag label covered by the given canonical slugs, deduped. */
export function labelsFor(slugs: readonly string[]): string[] {
  const out = new Set<string>();
  for (const s of slugs) {
    if (isTopicSlug(s)) for (const l of TOPIC_LABELS[s]) out.add(l);
  }
  return [...out];
}

/** Reverse lookup: which canonical slugs does a stored tag label belong to? */
export function slugsForLabel(label: string): TopicSlug[] {
  return TOPIC_SLUGS.filter((s) =>
    (TOPIC_LABELS[s] as readonly string[]).includes(label),
  );
}
