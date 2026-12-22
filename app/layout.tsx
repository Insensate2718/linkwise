import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { GITHUB_URL } from "@/lib/site";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const mono = JetBrains_Mono({ variable: "--font-mono-face", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "LinkWise: CubeSat link budget calculator",
  description:
    "Compute CubeSat RF link budgets, plot margin across a ground-station pass, and get fixes backed by the calculator.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f7fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0e13" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable} antialiased`}>
      <body className="min-h-screen flex flex-col">
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
            <Link href="/" className="group flex items-baseline gap-3">
              <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Logo />
                <span>
                  Link<span className="text-accent">Wise</span>
                </span>
              </span>
              <span className="hidden text-sm text-muted sm:inline">
                Link budgets that explain themselves
              </span>
            </Link>
            <nav className="flex items-center gap-5 text-sm">
              <Link href="/about" className="text-muted hover:text-fg">
                About &amp; method
              </Link>
              <a href={GITHUB_URL} className="text-muted hover:text-fg" rel="noopener noreferrer">
                GitHub
              </a>
            </nav>
          </div>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="border-t border-line py-4 text-center text-xs text-muted">
          Free-space model with lumped losses. Check critical links against your radio&apos;s datasheet.
        </footer>
      </body>
    </html>
  );
}

function Logo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="text-accent">
      <path
        d="M4 20 C 8 12, 16 12, 20 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="20" cy="4" r="2.4" fill="currentColor" />
      <circle cx="4" cy="20" r="2.4" fill="currentColor" />
    </svg>
  );
}
