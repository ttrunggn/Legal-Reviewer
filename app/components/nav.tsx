"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/", "Overview"],
  ["/new", "New review"],
  ["/evaluation", "Detection quality"],
  ["/learning", "Learning from funds"],
  ["/checks", "Checks"],
  ["/governance", "Governance"],
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav>
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} className={(href === "/" ? path === "/" : path.startsWith(href)) ? "active" : ""}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
