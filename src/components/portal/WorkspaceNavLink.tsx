"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

type WorkspaceNavLinkProps = {
  href: string;
  className?: string;
  children: ReactNode;
};

const workspaceRoots = new Set([
  "/portal",
  "/agent-portal",
  "/owner-portal",
]);

export default function WorkspaceNavLink({
  href,
  className = "",
  children,
}: WorkspaceNavLinkProps) {
  const pathname = usePathname();

  const active =
    pathname === href ||
    (
      !workspaceRoots.has(href) &&
      pathname.startsWith(`${href}/`)
    );

  return (
    <Link
      href={href}
      aria-current={
        pathname === href
          ? "page"
          : active
            ? "location"
            : undefined
      }
      className={[
        className,
        active
          ? "bg-white/15 font-semibold ring-1 ring-inset ring-white/20"
          : "",
      ].filter(Boolean).join(" ")}
    >
      {children}
    </Link>
  );
}