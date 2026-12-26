import type { Metadata, Viewport } from "next";
import Link from "next/link";
// The fonts are served by the app itself, so opening a page contacts no other site.
import "@fontsource-variable/schibsted-grotesk";
import "@fontsource-variable/source-serif-4/opsz.css";
import "./globals.css";
import { Nav } from "./components/nav";
import { ActorBox } from "./components/actor";
import { AskName } from "./components/ask-name";

export const metadata: Metadata = {
  title: "The Legal Reviewer",
  description: "Find the mistakes in a fund's contract before you build its online form.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/" className="brand">
            The Legal Reviewer
          </Link>
          <Nav />
          <ActorBox />
        </header>
        <main>{children}</main>
        <AskName />
      </body>
    </html>
  );
}
