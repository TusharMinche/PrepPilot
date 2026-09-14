import * as React from "react";
import { Button, Heading, Section, Text } from "@react-email/components";
import { EmailShell } from "./shared";

type QuestionRow = {
  title: string;
  difficulty: "easy" | "medium" | "hard";
  rule: "flag" | "week" | "month";
  questionId: string;
};

const RULE_COPY: Record<QuestionRow["rule"], string> = {
  flag: "You flagged for revision",
  week: "Solved ~1 week ago",
  month: "Solved ~1 month ago",
};

const DIFFICULTY_COLOR: Record<QuestionRow["difficulty"], string> = {
  easy: "#10B981",
  medium: "#F59E0B",
  hard: "#EF4444",
};

/**
 * Daily revision reminder — one email listing today's queue.
 * Header count + rows of {title, difficulty pill, rule reason, deep link}.
 * Body stays under 10 rows even if the queue is capped higher, since
 * inbox real-estate is precious.
 */
export function DailyRevisionEmail({
  name,
  items,
  appUrl,
}: {
  name: string;
  items: QuestionRow[];
  appUrl: string;
}) {
  const count = items.length;
  const preview = `${count} question${count === 1 ? "" : "s"} to revise today`;

  return (
    <EmailShell preview={preview}>
      <Heading as="h1" className="m-0 text-[24px] font-bold text-[#0A0A0B]">
        {count === 1
          ? "1 question to revise today"
          : `${count} questions to revise today`}
      </Heading>
      <Text className="mt-2 text-[14px] text-[#52525B]">
        Morning, {name}. Oldest signal first — knock these out so nothing
        slips away.
      </Text>

      {items.slice(0, 10).map((q) => (
        <Section
          key={q.questionId}
          className="mt-3 rounded-[10px] border border-[#E5E5EA] bg-[#FAFAFA] p-3"
        >
          <table cellPadding={0} cellSpacing={0} style={{ width: "100%" }}>
            <tr>
              <td style={{ verticalAlign: "top" }}>
                <Text className="m-0 text-[14px] font-semibold text-[#0A0A0B]">
                  {q.title}
                </Text>
                <Text className="m-0 mt-1 text-[12px] text-[#8E8E93]">
                  {RULE_COPY[q.rule]}
                </Text>
              </td>
              <td style={{ verticalAlign: "top", textAlign: "right" }}>
                <span
                  style={{
                    display: "inline-block",
                    fontFamily: "monospace",
                    fontSize: 10,
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                    color: DIFFICULTY_COLOR[q.difficulty],
                    border: `1px solid ${DIFFICULTY_COLOR[q.difficulty]}66`,
                    borderRadius: 999,
                    padding: "2px 8px",
                    background: `${DIFFICULTY_COLOR[q.difficulty]}18`,
                  }}
                >
                  {q.difficulty.toUpperCase()}
                </span>
              </td>
            </tr>
          </table>
        </Section>
      ))}

      <Section className="mt-6 text-center">
        <Button
          href={`${appUrl}/dsa/revise`}
          className="rounded-[10px] bg-[#7C5CFF] px-5 py-3 text-[14px] font-semibold text-white no-underline"
        >
          Open revision queue
        </Button>
      </Section>
    </EmailShell>
  );
}
