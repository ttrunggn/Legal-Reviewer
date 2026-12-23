import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { Nav } from "./components/nav";
import { ActorBox } from "./components/actor";

export const metadata: Metadata = {
  title: "The Legal Reviewer",
  description: "Pre-digitization review of fund subscription documents, with a checklist back to the fund and an audit trail.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

const FONTS =
  "https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,700&display=swap";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body>
        <header className="top">
          <Link href="/" className="brand">
            The Legal Reviewer
          </Link>
          <Nav />
          <ActorBox />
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
