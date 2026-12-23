"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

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
  const nav = useRef<HTMLElement>(null);
  // On a phone the menu scrolls sideways: keep the current page's name in view.
  useEffect(() => {
    const el = nav.current;
    const on = el?.querySelector(".active");
    if (el && on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - 10;
  }, [path]);
  return (
    <nav ref={nav}>
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} className={(href === "/" ? path === "/" : path.startsWith(href)) ? "active" : ""}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
