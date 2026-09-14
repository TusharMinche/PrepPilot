import * as React from "react";
import { Button, Heading, Section, Text } from "@react-email/components";
import { EmailShell } from "./shared";

type WeeklyStats = {
  solvedThisWeek: number;
  deltaAbs: number;
  currentStreak: number;
  bestStreak: number;
  totalSolved: number;
  totalEnrolled: number;
  revisionDueToday: number;
};

/**
 * Sunday weekly summary. Big number = solves this week. Below: streak,
 * cumulative progress, revision debt heading into next week.
 *
 * Deliberately narrative-lite (no AI blurb) — the numbers do the talking.
 * The AI-generated recap can come later if it's worth the cost.
 */
export function WeeklyReportEmail({
  name,
  stats,
  appUrl,
}: {
  name: string;
  stats: WeeklyStats;
  appUrl: string;
}) {
  const preview = `You solved ${stats.solvedThisWeek} question${
    stats.solvedThisWeek === 1 ? "" : "s"
  } this week.`;

  const deltaCopy =
    stats.deltaAbs === 0
      ? "Same as last week."
      : stats.deltaAbs > 0
        ? `Up ${stats.deltaAbs} from last week.`
        : `Down ${Math.abs(stats.deltaAbs)} from last week.`;

  return (
    <EmailShell preview={preview}>
      <Heading as="h1" className="m-0 text-[24px] font-bold text-[#0A0A0B]">
        Your week in review
      </Heading>
      <Text className="mt-2 text-[14px] text-[#52525B]">
        Nice work, {name}. Here&apos;s where you landed.
      </Text>

      {/* Solved */}
      <Section className="mt-6 rounded-[14px] border border-[#E5E5EA] bg-[#FAFAFA] p-5">
        <Text className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8E93]">
          Solved this week
        </Text>
        <Text className="m-0 mt-1 text-[36px] font-bold leading-none text-[#0A0A0B]">
          {stats.solvedThisWeek}
        </Text>
        <Text className="m-0 mt-1 text-[12px] text-[#8E8E93]">{deltaCopy}</Text>
      </Section>

      {/* Streak + total row */}
      <table
        cellPadding={0}
        cellSpacing={0}
        style={{ width: "100%", marginTop: 12 }}
      >
        <tr>
          <td style={{ verticalAlign: "top", paddingRight: 6, width: "50%" }}>
            <Section className="rounded-[14px] border border-[#E5E5EA] bg-[#FAFAFA] p-4">
              <Text className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8E93]">
                Streak
              </Text>
              <Text className="m-0 mt-1 text-[24px] font-bold text-[#0A0A0B]">
                {stats.currentStreak}{" "}
                <span style={{ fontSize: 12, color: "#8E8E93" }}>
                  {stats.currentStreak === 1 ? "day" : "days"}
                </span>
              </Text>
              <Text className="m-0 mt-1 text-[12px] text-[#8E8E93]">
                Best: {stats.bestStreak}
              </Text>
            </Section>
          </td>
          <td style={{ verticalAlign: "top", paddingLeft: 6, width: "50%" }}>
            <Section className="rounded-[14px] border border-[#E5E5EA] bg-[#FAFAFA] p-4">
              <Text className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8E93]">
                Total solved
              </Text>
              <Text className="m-0 mt-1 text-[24px] font-bold text-[#0A0A0B]">
                {stats.totalSolved}
              </Text>
              <Text className="m-0 mt-1 text-[12px] text-[#8E8E93]">
                of {stats.totalEnrolled} across your sheets
              </Text>
            </Section>
          </td>
        </tr>
      </table>

      {/* Revision-due callout */}
      <Section className="mt-4 rounded-[10px] border border-[#F59E0B66] bg-[#F59E0B14] p-3">
        <Text className="m-0 text-[13px] text-[#0A0A0B]">
          <strong>{stats.revisionDueToday}</strong> question
          {stats.revisionDueToday === 1 ? "" : "s"} on your revision queue
          heading into next week.
        </Text>
      </Section>

      <Section className="mt-6 text-center">
        <Button
          href={`${appUrl}/dashboard`}
          className="rounded-[10px] bg-[#7C5CFF] px-5 py-3 text-[14px] font-semibold text-white no-underline"
        >
          Open dashboard
        </Button>
      </Section>
    </EmailShell>
  );
}
