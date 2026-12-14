"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/seeds", label: "Seeds" },
  { href: "/admin/seeds/new", label: "New seed" },
  { href: "/admin/draw", label: "Draw" },
  { href: "/admin/history", label: "History" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/wishlists", label: "Wishlists" },
];

export const AdminNav = () => {
  const pathname = usePathname();
  return (
    <nav className="flex flex-wrap gap-2 print:hidden" aria-label="Admin">
      {LINKS.map((l) => {
        const active = l.exact
          ? pathname === l.href
          : l.href === "/admin/seeds/new"
            ? pathname === l.href
            : (pathname === l.href || pathname.startsWith(l.href + "/")) &&
              !pathname.startsWith("/admin/seeds/new");
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={
              "rounded-full border px-4 py-1.5 text-sm transition " +
              (active
                ? "border-[#e82f30] bg-[#e82f30]/20 text-white"
                : "border-white/15 text-[#b9a89a] hover:border-white/30 hover:text-white")
            }
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
};
