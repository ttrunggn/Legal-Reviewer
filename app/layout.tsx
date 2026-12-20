import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Nav } from "./components/nav";
import { ActorBox } from "./components/actor";

export const metadata: Metadata = {
  title: "The Legal Reviewer",
  description: "Pre-digitization review of fund subscription documents, with a checklist back to the fund and an audit trail.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <div className="inner">
            <Link href="/" className="brand">
              The Legal Reviewer
            </Link>
            <Nav />
            <ActorBox />
          </div>
        </header>
        <main>{children}</main>
        <footer className="foot">
          Flags and suggests only. It never edits the fund&apos;s documents or gives a legal conclusion; people decide every item and
          approve every checklist sent to the fund. Governance built on the Regulation-to-Eval method by Ethan.
        </footer>
      </body>
    </html>
  );
}
