"use client";

import Link from "next/link";

export default function OwnerError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section
      role="alert"
      className="rounded-xl border bg-white p-8"
    >
      <h1 className="text-2xl font-semibold text-[#253471]">
        Unable to load this workspace
      </h1>

      <p className="mt-3 text-sm text-gray-600">
        The requested administrative information is temporarily unavailable.
        Retry the request or return to the dashboard.
      </p>

      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-[#253471] px-5 py-3 text-sm text-white"
        >
          Try again
        </button>

        <Link
          href="/owner-portal"
          className="rounded-lg border px-5 py-3 text-sm text-[#253471]"
        >
          Owner dashboard
        </Link>
      </div>
    </section>
  );
}