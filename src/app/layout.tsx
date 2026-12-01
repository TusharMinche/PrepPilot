import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/toaster";
import { TRPCReactProvider } from "@/trpc/react";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });
// Landing headline only.
const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PrepPilot — mock interviews you speak through",
  description:
    "Voice mock interviews on your resume, a company's real rounds or a live coding problem, with a scored report on every answer.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider
      appearance={{
        // Match the graphite ramp and the amber accent.
        variables: {
          colorPrimary: "#f0a64a",
          colorPrimaryForeground: "#1a1206",
          colorBackground: "#19191b",
          colorForeground: "#ededed",
          colorMutedForeground: "#a1a1a6",
          colorInput: "#232325",
          colorInputForeground: "#ededed",
          colorNeutral: "#ededed",
          borderRadius: "10px",
          fontFamily: "var(--font-geist), ui-sans-serif, system-ui, sans-serif",
        },
      }}
    >
      <html
        lang="en"
        suppressHydrationWarning
        className={`${geist.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full antialiased`}
      >
        <body className="min-h-full">
          <ThemeProvider>
            <TRPCReactProvider>{children}</TRPCReactProvider>
            <Toaster />
          </ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
