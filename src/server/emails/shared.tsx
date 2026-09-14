import * as React from "react";
import {
  Body,
  Container,
  Head,
  Hr,
  Html,
  Preview,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";

/*
 * Shared shell for every transactional email PrepPilot sends.
 *
 * React Email + Tailwind — inlined at render time, so it works in Gmail /
 * Outlook / Apple Mail without a build step. Colors mirror the app's
 * design tokens (violet primary, muted grays) but hex-literal because
 * email clients don't parse CSS variables.
 */
export function EmailShell({
  preview,
  children,
}: {
  preview: string;
  children: React.ReactNode;
}) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Tailwind>
        <Body className="m-0 bg-[#F5F5F7] p-0 font-sans text-[#0A0A0B]">
          <Container className="mx-auto my-8 max-w-[560px] rounded-[14px] border border-[#E5E5EA] bg-white p-8">
            <Section>
              <Text className="m-0 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-[#7C5CFF]">
                PrepPilot
              </Text>
            </Section>
            <Hr className="my-6 border-[#E5E5EA]" />
            {children}
            <Hr className="my-6 border-[#E5E5EA]" />
            <Text className="m-0 text-[11px] text-[#8E8E93]">
              Sent by PrepPilot. Manage notification preferences in
              Settings → Notifications.
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}
