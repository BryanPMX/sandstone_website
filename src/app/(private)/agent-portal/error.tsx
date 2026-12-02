"use client";

import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";

export default function AgentPortalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section
      role="alert"
      className="rounded-2xl border bg-white p-6 sm:p-8"
    >
      <AlertCircle
        aria-hidden="true"
        className="h-8 w-8 text-[#8b7355]"
      />

      <h2 className="mt-4 text-xl font-bold text-[#253471]">
        Unable to load this workspace
      </h2>

      <p className="mt-2 max-w-xl text-sm text-gray-600">
        Something prevented this page from loading.
        Try again or return to your agent dashboard.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-2 rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Try again
        </button>

        <Link
          href="/agent-portal"
          className="rounded-lg border px-5 py-3 text-sm font-semibold text-[#253471]"
        >
          Agent dashboard
        </Link>
      </div>
    </section>
  );
}