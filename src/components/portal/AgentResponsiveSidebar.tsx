"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu, ChevronDown } from "lucide-react";

export default function AgentResponsiveSidebar({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();

  return (
    <>
      <aside className="hidden bg-[#1d2858] p-5 text-white lg:block lg:min-h-screen lg:w-64 lg:shrink-0">
        {children}
      </aside>

      <details
        key={pathname}
        className="group bg-[#1d2858] text-white lg:hidden"
        onClick={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest("a[href]")
          ) {
            event.currentTarget.removeAttribute("open");
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}
      >
        <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 px-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white [&::-webkit-details-marker]:hidden">
          <div>
            <p className="text-sm font-semibold tracking-[0.18em]">
              SANDSTONE
            </p>
            <p className="mt-1 text-[10px] tracking-widest text-[#d0ae8c]">
              REAL ESTATE GROUP
            </p>
          </div>

          <span className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm">
            <Menu className="h-5 w-5" aria-hidden="true" />
            Menu
            <ChevronDown
              className="h-4 w-4 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </span>
        </summary>

        <div className="max-h-[65dvh] overflow-y-auto overscroll-contain border-t border-white/15 px-3 pb-4">
          {children}
        </div>
      </details>
    </>
  );
}