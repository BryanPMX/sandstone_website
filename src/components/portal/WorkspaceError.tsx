"use client";

import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";

type WorkspaceErrorProps = {
  reset: () => void;
  home: string;
};

export default function WorkspaceError({
  reset,
  home,
}: WorkspaceErrorProps) {
  return (
    <section
      role="alert"
      className="mx-auto max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-10"
    >
      <AlertCircle
        aria-hidden="true"
        className="h-10 w-10 text-[#8b7355]"
      />

      <h2 className="mt-5 text-2xl font-semibold text-[#253471]">
        This workspace could not be loaded
      </h2>

      <p className="mt-3 text-sm leading-6 text-gray-600">
        Something interrupted the request. You can try loading
        this page again or return to your workspace dashboard.
      </p>

      <p className="mt-3 text-sm leading-6 text-gray-600">
        If you were submitting changes, check the relevant
        record before submitting them again.
      </p>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#253471] px-5 py-3 text-sm font-semibold text-white"
        >
          <RefreshCw aria-hidden="true" size={17} />
          Try again
        </button>

        <Link
          href={home}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border px-5 py-3 text-sm font-semibold text-[#253471]"
        >
          Return to dashboard
        </Link>
      </div>
    </section>
  );
}