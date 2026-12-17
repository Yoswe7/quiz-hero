import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Providers from "./providers";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "QuizHero — Cavite State University – Imus Campus",
  description:
    "Faculty-first, AI-assisted assessment and study workbench for Cavite State University – Imus Campus.",
  applicationName: "QuizHero",
  authors: [{ name: "Cavite State University – Imus Campus" }],
  keywords: ["CvSU", "QuizHero", "Assessment", "Cavite State University", "Education"],
  icons: {
    icon: "/QuizHero.ico",
    shortcut: "/QuizHero.ico",
    apple: "/QuizHero.ico",
  },
};

export const viewport: Viewport = {
  themeColor: "#0D2818",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} antialiased`}
    >
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
