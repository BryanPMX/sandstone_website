"use client";

import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";

export default function PortalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section
      role="alert"
      className="rounded-2xl border border-[#e5dfd7] bg-white px-6 py-14 text-center"
    >
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#f8f6f3] text-[#8b7355]">
        <AlertCircle size={30} aria-hidden="true" />
      </div>

      <h2 className="mt-5 text-xl font-semibold text-[#253471]">
        Something went wrong
      </h2>

      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-gray-500">
        We could not load this part of your client portal.
        Please try again.
      </p>

      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-2 rounded-xl bg-[#253471] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1d2858]"
        >
          <RefreshCw size={16} aria-hidden="true" />
          Try again
        </button>

        <Link
          href="/portal"
          className="rounded-xl border border-[#e5dfd7] px-5 py-3 text-sm font-semibold text-[#253471]"
        >
          Return to overview
        </Link>
      </div>
    </section>
  );
}