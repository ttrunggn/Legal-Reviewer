"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav() {
  const path = usePathname();
  // The fund's page is for the fund: it leads nowhere else in the app.
  if (path.startsWith("/fund/")) return null;
  return (
    <nav>
      <Link href="/" className={path === "/new" ? "" : "active"}>
        Contracts
      </Link>
      <Link href="/new" className={path === "/new" ? "active" : ""}>
        Add a contract
      </Link>
    </nav>
  );
}
