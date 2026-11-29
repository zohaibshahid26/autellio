import type { Metadata } from "next";
import { Barlow, Barlow_Semi_Condensed, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font: no runtime requests to Google (DESIGN §4).
const barlow = Barlow({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

const barlowSemiCondensed = Barlow_Semi_Condensed({
  variable: "--font-barlow-sc",
  subsets: ["latin"],
  weight: ["600"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400"],
  display: "swap",
});

const DESCRIPTION =
  "Type any car. Three AI agents investigate its public NHTSA complaints and recalls to find out whether the recall fix held, with evidence for every claim.";

export const metadata: Metadata = {
  metadataBase: new URL("https://autellio.vercel.app"),
  openGraph: { title: "Autellio.ai: Did the recall fix hold? AI agents find out.", description: DESCRIPTION, siteName: "Autellio.ai", type: "website" },
  twitter: { card: "summary_large_image", title: "Autellio.ai: Did the recall fix hold? AI agents find out.", description: DESCRIPTION },
  title: "Autellio.ai — AI agents that find out if a car's recall fix held",
  description:
    "Autellio.ai: pick any car, and three AI agents investigate its public NHTSA complaints and recalls to show where a recall missed, whether the fix held, and which signals are real, with evidence for every claim.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${barlow.variable} ${barlowSemiCondensed.variable} ${plexMono.variable}`}>
      <body className="flex min-h-screen flex-col">{children}</body>
    </html>
  );
}
