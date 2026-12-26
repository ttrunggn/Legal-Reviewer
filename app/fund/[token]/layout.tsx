import type { Metadata } from "next";

// The address holds the fund's secret, so search engines and other sites must not learn it.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function FundLayout({ children }: { children: React.ReactNode }) {
  return children;
}
